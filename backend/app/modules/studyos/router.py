from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import (
    Assessment,
    ConceptEdge,
    ConceptNode,
    CourseGrade,
    ExamDnaProfile,
    Flashcard,
    LearningJournal,
    LearningMaterial,
    StudyPlan,
    StudyTask,
    User,
)
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.studyos.gpa import (
    compute_gpa_dashboard,
    seed_sample_ftu2_grades,
    serialize_grade,
    validate_weights,
)
from app.modules.studyos.service import (
    _require_subject,
    _serialize_flashcard,
    analyze_exam_dna,
    apply_hitl_proposal,
    build_knowledge_graph,
    extract_text_from_exam_file,
    generate_flashcards_for_subject,
    get_or_generate_lesson,
    list_exam_dna,
    list_flashcards,
    record_journal,
    review_flashcard,
    serialize_graph,
    stream_agent_orb,
    submit_lesson_quiz,
)

router = APIRouter(prefix="/studyos", tags=["studyos"])


class GraphBuildRequest(BaseModel):
    rebuild: bool = False


class QuizSubmitRequest(BaseModel):
    answers: dict[str, str]


class ExamDnaRequest(BaseModel):
    source_name: str = Field(default="Đề thi & Tài liệu môn học", max_length=255)
    exam_text: str = Field(default="", max_length=20000)


class FlashcardCreateRequest(BaseModel):
    front: str = Field(min_length=2, max_length=1000)
    back: str = Field(min_length=2, max_length=2000)
    concept_id: str | None = None


class FlashcardGenerateRequest(BaseModel):
    count: int = Field(default=5, ge=1, le=12)


class FlashcardReviewRequest(BaseModel):
    rating: int = Field(ge=1, le=4)


class JournalCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    summary: str = Field(min_length=2, max_length=2000)


class AgentOrbRequest(BaseModel):
    subject_id: str
    message: str = Field(min_length=1, max_length=4000)
    model_name: str | None = None


class ProposalApplyRequest(BaseModel):
    action: str
    payload: dict


# ---------- KNOWLEDGE GRAPH & 3-IN-1 LESSONS ----------


@router.get("/subjects/{subject_id}/graph")
def get_graph(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    data = serialize_graph(db, current_user.id, subject_id)
    return ok(data, request.state.request_id)


@router.post("/subjects/{subject_id}/graph/build")
def trigger_build_graph(
    subject_id: str,
    payload: GraphBuildRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = build_knowledge_graph(db, current_user.id, subject_id, rebuild=payload.rebuild)
    return ok(data, request.state.request_id)


@router.get("/concepts/{concept_id}/lesson")
def get_concept_lesson(
    concept_id: str,
    request: Request,
    force: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = get_or_generate_lesson(db, current_user.id, concept_id, force=force)
    return ok(data, request.state.request_id)


@router.post("/concepts/{concept_id}/lesson/quiz")
def grade_concept_quiz(
    concept_id: str,
    payload: QuizSubmitRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = submit_lesson_quiz(db, current_user.id, concept_id, payload.answers)
    return ok(data, request.state.request_id)


# ---------- EXAM DNA ----------


@router.get("/subjects/{subject_id}/exam-dna")
def get_exam_dna_list(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(list_exam_dna(db, current_user.id, subject_id), request.state.request_id)


@router.post("/subjects/{subject_id}/exam-dna/analyze")
def run_exam_dna(
    subject_id: str,
    payload: ExamDnaRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = analyze_exam_dna(db, current_user.id, subject_id, payload.source_name, payload.exam_text)
    return ok(data, request.state.request_id)


@router.post("/subjects/{subject_id}/exam-dna/analyze-file")
async def run_exam_dna_from_file(
    subject_id: str,
    request: Request,
    file: UploadFile = File(...),
    source_name: str = Form(""),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    content = await file.read()
    fname = file.filename or "exam_file.pdf"
    extracted_text = extract_text_from_exam_file(fname, content)
    label = source_name.strip() or fname.rsplit(".", 1)[0]
    data = analyze_exam_dna(db, current_user.id, subject_id, label, extracted_text)
    return ok(data, request.state.request_id)


# ---------- FLASHCARDS FSRS-6 ----------


@router.get("/subjects/{subject_id}/flashcards")
def get_subject_flashcards(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(list_flashcards(db, current_user.id, subject_id), request.state.request_id)


@router.post("/subjects/{subject_id}/flashcards")
def create_flashcard(
    subject_id: str,
    payload: FlashcardCreateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    card = Flashcard(
        user_id=current_user.id,
        subject_id=subject_id,
        concept_id=payload.concept_id,
        front=payload.front.strip(),
        back=payload.back.strip(),
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return ok(_serialize_flashcard(card), request.state.request_id)


@router.post("/subjects/{subject_id}/flashcards/generate")
def generate_subject_flashcards(
    subject_id: str,
    payload: FlashcardGenerateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cards = generate_flashcards_for_subject(db, current_user.id, subject_id, count=payload.count)
    return ok({"cards": cards, "created_count": len(cards)}, request.state.request_id)


@router.post("/flashcards/{card_id}/review")
def submit_flashcard_review(
    card_id: str,
    payload: FlashcardReviewRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(review_flashcard(db, current_user.id, card_id, payload.rating), request.state.request_id)


# ---------- AUTO-JOURNAL ----------


@router.get("/subjects/{subject_id}/journals")
def list_journals(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    rows = db.scalars(
        select(LearningJournal)
        .where(LearningJournal.subject_id == subject_id, LearningJournal.user_id == current_user.id)
        .order_by(desc(LearningJournal.created_at))
        .limit(40)
    ).all()
    return ok(
        [
            {
                "id": j.id,
                "entry_type": j.entry_type,
                "title": j.title,
                "summary": j.summary,
                "score_delta": j.score_delta,
                "created_at": j.created_at.isoformat(),
            }
            for j in rows
        ],
        request.state.request_id,
    )


@router.post("/subjects/{subject_id}/journals")
def create_manual_journal(
    subject_id: str,
    payload: JournalCreateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    entry = record_journal(
        db=db,
        user_id=current_user.id,
        subject_id=subject_id,
        entry_type="manual",
        title=payload.title.strip(),
        summary=payload.summary.strip(),
    )
    return ok(
        {
            "id": entry.id,
            "entry_type": entry.entry_type,
            "title": entry.title,
            "summary": entry.summary,
            "score_delta": entry.score_delta,
            "created_at": entry.created_at.isoformat(),
        },
        request.state.request_id,
    )


# ---------- AGENT ORB SSE + HITL PROPOSALS ----------


@router.post("/agent-orb/chat")
def agent_orb_chat(
    payload: AgentOrbRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return StreamingResponse(
        stream_agent_orb(
            db=db,
            user=current_user,
            subject_id=payload.subject_id,
            message=payload.message.strip(),
            preferred_model=payload.model_name,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/proposals/apply")
def apply_proposal(
    payload: ProposalApplyRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(apply_hitl_proposal(db, current_user.id, payload.action, payload.payload), request.state.request_id)


# ---------- FTU2 GPA TRACKER ----------


class CourseGradeCreate(BaseModel):
    semester: str = Field(min_length=2, max_length=40)
    course_code: str = Field(min_length=2, max_length=40)
    course_name: str = Field(min_length=2, max_length=255)
    credits: int = Field(ge=1, le=12)
    counts_toward_gpa: bool = True
    w_attendance: float = Field(default=0.1, ge=0.0, le=1.0)
    w_midterm: float = Field(default=0.3, ge=0.0, le=1.0)
    w_final: float = Field(default=0.6, ge=0.0, le=1.0)
    score_attendance: float | None = Field(default=None, ge=0.0, le=10.0)
    score_midterm: float | None = Field(default=None, ge=0.0, le=10.0)
    score_final: float | None = Field(default=None, ge=0.0, le=10.0)
    special_grade: str | None = Field(default=None, pattern=r"^(P|I|X|R)$")


@router.get("/gpa/summary")
def get_gpa_summary(
    request: Request,
    target_score: float = 8.5,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(compute_gpa_dashboard(db, current_user.id, target_score_10=target_score), request.state.request_id)


@router.post("/gpa/grades", status_code=201)
def create_course_grade(
    payload: CourseGradeCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    validate_weights(payload.w_attendance, payload.w_midterm, payload.w_final)
    rec = CourseGrade(
        user_id=current_user.id,
        semester=payload.semester.strip(),
        course_code=payload.course_code.strip().upper(),
        course_name=payload.course_name.strip(),
        credits=payload.credits,
        counts_toward_gpa=payload.counts_toward_gpa,
        w_attendance=payload.w_attendance,
        w_midterm=payload.w_midterm,
        w_final=payload.w_final,
        score_attendance=payload.score_attendance,
        score_midterm=payload.score_midterm,
        score_final=payload.score_final,
        special_grade=payload.special_grade,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return ok(serialize_grade(rec), request.state.request_id)


@router.put("/gpa/grades/{grade_id}")
def update_course_grade(
    grade_id: str,
    payload: CourseGradeCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = db.scalar(select(CourseGrade).where(CourseGrade.id == grade_id, CourseGrade.user_id == current_user.id))
    if not rec:
        raise AppError("ERR_GRADE_NOT_FOUND", "Không tìm thấy bản ghi điểm cần sửa.", status_code=404)
    validate_weights(payload.w_attendance, payload.w_midterm, payload.w_final)
    rec.semester = payload.semester.strip()
    rec.course_code = payload.course_code.strip().upper()
    rec.course_name = payload.course_name.strip()
    rec.credits = payload.credits
    rec.counts_toward_gpa = payload.counts_toward_gpa
    rec.w_attendance = payload.w_attendance
    rec.w_midterm = payload.w_midterm
    rec.w_final = payload.w_final
    rec.score_attendance = payload.score_attendance
    rec.score_midterm = payload.score_midterm
    rec.score_final = payload.score_final
    rec.special_grade = payload.special_grade
    db.commit()
    db.refresh(rec)
    return ok(serialize_grade(rec), request.state.request_id)


@router.delete("/gpa/grades/{grade_id}")
def delete_course_grade(
    grade_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = db.scalar(select(CourseGrade).where(CourseGrade.id == grade_id, CourseGrade.user_id == current_user.id))
    if not rec:
        raise AppError("ERR_GRADE_NOT_FOUND", "Không tìm thấy bản ghi điểm này.", status_code=404)
    db.delete(rec)
    db.commit()
    return ok({"deleted_id": grade_id}, request.state.request_id)


@router.post("/gpa/seed")
def seed_gpa_demo(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    created = seed_sample_ftu2_grades(db, current_user.id)
    return ok({"created_count": created}, request.state.request_id)


# ---------- MANUAL STUDY PLANNER (GOOGLE CALENDAR STYLE CRUD) ----------


class ManualTaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    task_type: str = Field(default="review", max_length=32)
    scheduled_start: str  # ISO string e.g. 2026-12-30T19:00:00
    duration_minutes: int = Field(default=60, ge=15, le=360)
    priority_reason: str | None = Field(default=None, max_length=500)


class ManualTaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=255)
    task_type: str | None = Field(default=None, max_length=32)
    scheduled_start: str | None = None
    duration_minutes: int | None = Field(default=None, ge=15, le=360)
    priority_reason: str | None = Field(default=None, max_length=500)


def _parse_iso_dt(raw: str) -> datetime:
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError as exc:
        raise AppError("ERR_INVALID_DATE", "Định dạng ngày giờ không hợp lệ.", status_code=422) from exc


def _serialize_task(t: StudyTask) -> dict:
    return {
        "id": t.id,
        "title": t.title,
        "task_type": t.task_type,
        "scheduled_start": t.scheduled_start.isoformat(),
        "scheduled_end": t.scheduled_end.isoformat(),
        "duration_minutes": t.duration_minutes,
        "status": t.status,
        "priority_reason": t.priority_reason,
    }


@router.post("/subjects/{subject_id}/planner/tasks", status_code=201)
def create_manual_study_task(
    subject_id: str,
    payload: ManualTaskCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    plan = db.scalar(
        select(StudyPlan)
        .where(StudyPlan.user_id == current_user.id, StudyPlan.subject_id == subject_id, StudyPlan.status == "active")
        .order_by(desc(StudyPlan.version_number))
    )
    if not plan:
        plan = StudyPlan(
            user_id=current_user.id,
            subject_id=subject_id,
            version_number=1,
            status="active",
            trigger_reason="manual_calendar",
            rationale_summary="Lịch học cá nhân do bạn tự thiết lập.",
            confirmed_at=datetime.now(timezone.utc),
        )
        db.add(plan)
        db.flush()

    start_dt = _parse_iso_dt(payload.scheduled_start)
    end_dt = start_dt + timedelta(minutes=payload.duration_minutes)
    task = StudyTask(
        plan_id=plan.id,
        user_id=current_user.id,
        subject_id=subject_id,
        title=payload.title.strip(),
        task_type=payload.task_type.strip() or "review",
        scheduled_start=start_dt,
        scheduled_end=end_dt,
        duration_minutes=payload.duration_minutes,
        priority_reason=(payload.priority_reason or "").strip() or None,
        status="pending",
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return ok(_serialize_task(task), request.state.request_id)


@router.put("/planner/tasks/{task_id}")
def update_manual_study_task(
    task_id: str,
    payload: ManualTaskUpdate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.scalar(select(StudyTask).where(StudyTask.id == task_id, StudyTask.user_id == current_user.id))
    if not task:
        raise AppError("ERR_TASK_NOT_FOUND", "Không tìm thấy buổi học cần sửa.", status_code=404)
    if payload.title is not None:
        task.title = payload.title.strip()
    if payload.task_type is not None:
        task.task_type = payload.task_type.strip()
    if payload.duration_minutes is not None:
        task.duration_minutes = payload.duration_minutes
    if payload.scheduled_start is not None:
        task.scheduled_start = _parse_iso_dt(payload.scheduled_start)
    task.scheduled_end = task.scheduled_start + timedelta(minutes=task.duration_minutes)
    if payload.priority_reason is not None:
        task.priority_reason = payload.priority_reason.strip() or None
    db.commit()
    db.refresh(task)
    return ok(_serialize_task(task), request.state.request_id)


@router.delete("/planner/tasks/{task_id}")
def delete_manual_study_task(
    task_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.scalar(select(StudyTask).where(StudyTask.id == task_id, StudyTask.user_id == current_user.id))
    if not task:
        raise AppError("ERR_TASK_NOT_FOUND", "Không tìm thấy buổi học cần xóa.", status_code=404)
    db.delete(task)
    db.commit()
    return ok({"deleted_id": task_id}, request.state.request_id)


# ---------- NOTEBOOKLM STUDIO HISTORY ----------


@router.get("/subjects/{subject_id}/studio-history")
def get_studio_history(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    materials_count = db.scalar(
        select(func.count(LearningMaterial.id)).where(
            LearningMaterial.subject_id == subject_id, LearningMaterial.user_id == current_user.id
        )
    ) or 0
    cards = db.scalars(
        select(Flashcard).where(Flashcard.subject_id == subject_id, Flashcard.user_id == current_user.id)
    ).all()
    assessments = db.scalars(
        select(Assessment)
        .where(Assessment.subject_id == subject_id, Assessment.user_id == current_user.id)
        .order_by(desc(Assessment.created_at))
        .limit(8)
    ).all()
    dnas = db.scalars(
        select(ExamDnaProfile)
        .where(ExamDnaProfile.subject_id == subject_id, ExamDnaProfile.user_id == current_user.id)
        .order_by(desc(ExamDnaProfile.created_at))
        .limit(5)
    ).all()
    nodes_count = db.scalar(
        select(func.count(ConceptNode.id)).where(
            ConceptNode.subject_id == subject_id, ConceptNode.user_id == current_user.id
        )
    ) or 0
    edges_count = db.scalar(
        select(func.count(ConceptEdge.id)).where(
            ConceptEdge.subject_id == subject_id, ConceptEdge.user_id == current_user.id
        )
    ) or 0

    return ok(
        {
            "materials_count": materials_count,
            "flashcards": {
                "total": len(cards),
                "latest_at": cards[0].created_at.isoformat() if cards else None,
            },
            "graph": {"nodes_count": nodes_count, "edges_count": edges_count},
            "assessments": [
                {
                    "id": a.id,
                    "title": a.title,
                    "question_count": a.question_count,
                    "assessment_type": a.assessment_type,
                    "created_at": a.created_at.isoformat(),
                }
                for a in assessments
            ],
            "exam_dnas": [
                {
                    "id": d.id,
                    "source_name": d.source_name,
                    "topics_count": len(d.topic_weights or []),
                    "created_at": d.created_at.isoformat(),
                }
                for d in dnas
            ],
        },
        request.state.request_id,
    )


# ---------- GITHUB-STYLE STUDY ACTIVITY HEATMAP ----------


@router.get("/analytics/heatmap")
def get_study_heatmap(
    request: Request,
    weeks: int = 16,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    weeks = max(4, min(26, weeks))
    today = date.today()
    total_days = weeks * 7
    start_date = today - timedelta(days=total_days - 1)
    counts: dict[str, int] = defaultdict(int)

    def _bump(dt: datetime | None, weight: int = 1):
        if not dt:
            return
        d = dt.date()
        if d >= start_date:
            counts[d.isoformat()] += weight

    for j in db.scalars(select(LearningJournal).where(LearningJournal.user_id == current_user.id)).all():
        _bump(j.created_at, 2)
    for m in db.scalars(select(LearningMaterial).where(LearningMaterial.user_id == current_user.id)).all():
        _bump(m.created_at, 2)
    for a in db.scalars(select(Assessment).where(Assessment.user_id == current_user.id)).all():
        _bump(a.created_at, 3)
    for f in db.scalars(select(Flashcard).where(Flashcard.user_id == current_user.id)).all():
        _bump(f.last_reviewed_at or f.created_at, 1)
    for t in db.scalars(select(StudyTask).where(StudyTask.user_id == current_user.id, StudyTask.status == "completed")).all():
        _bump(t.completed_at or t.updated_at, 2)

    days = []
    for i in range(total_days):
        d = start_date + timedelta(days=i)
        ds = d.isoformat()
        c = counts.get(ds, 0)
        level = 0 if c == 0 else (1 if c <= 2 else (2 if c <= 5 else (3 if c <= 9 else 4)))
        days.append({"date": ds, "count": c, "level": level})

    # Compute current streak ending today or yesterday
    streak = 0
    cursor = today
    while counts.get(cursor.isoformat(), 0) > 0:
        streak += 1
        cursor -= timedelta(days=1)

    return ok(
        {
            "weeks": weeks,
            "streak_days": streak,
            "total_active_days": sum(1 for d in days if d["count"] > 0),
            "total_actions": sum(d["count"] for d in days),
            "days": days,
        },
        request.state.request_id,
    )
