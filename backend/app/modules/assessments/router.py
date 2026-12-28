from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import Assessment, AssessmentAttempt, Question, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.assessments.service import (
    build_attempt_result,
    generate_assessment_for_subject,
    grade_attempt_deterministic,
)
from app.modules.orchestrator.service import run_workflow

router = APIRouter(tags=["assessments"])


class GenerateAssessmentRequest(BaseModel):
    subject_id: str
    assessment_type: str = Field(default="practice", pattern="^(diagnostic|practice|mini_test)$")
    topic_ids: list[str] | None = None
    question_count: int = Field(default=5, ge=1, le=25)


class SubmitAttemptRequest(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)


def _serialize_assessment_for_taking(db: Session, a: Assessment) -> dict:
    """NEVER expose correct_option or explanation before submission."""
    qs = db.scalars(select(Question).where(Question.assessment_id == a.id).order_by(Question.order_index.asc())).all()
    return {
        "id": a.id,
        "subject_id": a.subject_id,
        "title": a.title,
        "assessment_type": a.assessment_type,
        "question_count": a.question_count,
        "created_at": a.created_at.isoformat() if a.created_at else None,
        "questions": [
            {
                "id": q.id,
                "topic_id": q.topic_id,
                "order_index": q.order_index,
                "difficulty": q.difficulty,
                "question_text": q.question_text,
                "options": q.options,
            }
            for q in qs
        ],
    }


@router.post("/assessments/generate", status_code=201)
def generate_assessment(
    body: GenerateAssessmentRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a = generate_assessment_for_subject(
        db=db,
        user_id=user.id,
        subject_id=body.subject_id,
        assessment_type=body.assessment_type,
        topic_ids=body.topic_ids,
        question_count=body.question_count,
    )
    return ok(_serialize_assessment_for_taking(db, a), request.state.request_id)


@router.get("/subjects/{subject_id}/assessments")
def list_subject_assessments(
    subject_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Assessment)
        .where(Assessment.user_id == user.id, Assessment.subject_id == subject_id)
        .order_by(Assessment.created_at.desc())
    ).all()
    attempts = db.scalars(
        select(AssessmentAttempt)
        .where(AssessmentAttempt.user_id == user.id, AssessmentAttempt.subject_id == subject_id)
        .order_by(AssessmentAttempt.started_at.desc())
    ).all()
    latest_by_a = {}
    for att in attempts:
        if att.assessment_id not in latest_by_a:
            latest_by_a[att.assessment_id] = att

    data = []
    for a in rows:
        att = latest_by_a.get(a.id)
        data.append({
            "id": a.id,
            "title": a.title,
            "assessment_type": a.assessment_type,
            "question_count": a.question_count,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "latest_attempt": {
                "id": att.id,
                "status": att.status,
                "score_pct": att.score_pct,
                "scaled_score": att.scaled_score,
                "submitted_at": att.submitted_at.isoformat() if att.submitted_at else None,
            }
            if att
            else None,
        })
    return ok(data, request.state.request_id)


@router.get("/assessments/{assessment_id}")
def get_assessment(
    assessment_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(Assessment).where(Assessment.id == assessment_id, Assessment.user_id == user.id))
    if not a:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy bài kiểm tra.", status_code=404)
    return ok(_serialize_assessment_for_taking(db, a), request.state.request_id)


@router.post("/assessments/{assessment_id}/attempts", status_code=201)
def start_attempt(
    assessment_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a = db.scalar(select(Assessment).where(Assessment.id == assessment_id, Assessment.user_id == user.id))
    if not a:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy bài kiểm tra.", status_code=404)
    attempt = AssessmentAttempt(
        assessment_id=a.id,
        user_id=user.id,
        subject_id=a.subject_id,
        status="in_progress",
        total_questions=a.question_count,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return ok(
        {
            "attempt_id": attempt.id,
            "assessment": _serialize_assessment_for_taking(db, a),
        },
        request.state.request_id,
    )


@router.post("/attempts/{attempt_id}/submit")
def submit_attempt(
    attempt_id: str,
    body: SubmitAttemptRequest,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = grade_attempt_deterministic(
        db=db,
        user_id=user.id,
        attempt_id=attempt_id,
        answers=body.answers,
        idempotency_key=idempotency_key,
    )

    # Event-triggered orchestration: if significant mastery change, propose an updated study plan
    attempt = db.get(AssessmentAttempt, result["attempt_id"])
    changes = result.get("mastery_changes") or []
    if attempt and any(c.get("significant_change") for c in changes):
        wf = run_workflow(
            db=db,
            user_id=user.id,
            subject_id=attempt.subject_id,
            workflow_type="post_assessment_adapt",
            trigger_source="event",
            idempotency_key=f"post_assessment_adapt:{attempt.id}",
            input_payload={"attempt_id": attempt.id},
        )
        result["triggered_workflow_id"] = wf["id"]
    return ok(result, request.state.request_id)


@router.get("/attempts/{attempt_id}/result")
def get_attempt_result(
    attempt_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(build_attempt_result(db, user.id, attempt_id), request.state.request_id)
