from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import (
    LearningActivity,
    StudyPlan,
    StudyPlanRevision,
    StudyTask,
    Subject,
    User,
)
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.planner.service import build_ics_calendar, propose_study_plan, serialize_plan

router = APIRouter(tags=["planner"])


class TaskStatusUpdate(BaseModel):
    status: str = Field(pattern="^(pending|in_progress|completed|missed|skipped)$")


@router.post("/subjects/{subject_id}/plans/generate", status_code=201)
def generate_plan_endpoint(
    subject_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = propose_study_plan(db, user.id, subject_id, trigger_reason="user_requested")
    return ok(serialize_plan(db, plan), request.state.request_id)


@router.get("/subjects/{subject_id}/plans/current")
def get_current_plans(
    subject_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user.id))
    if not subj:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)

    active = db.scalar(
        select(StudyPlan)
        .where(StudyPlan.user_id == user.id, StudyPlan.subject_id == subject_id, StudyPlan.status == "active")
        .order_by(StudyPlan.created_at.desc())
    )
    draft = db.scalar(
        select(StudyPlan)
        .where(StudyPlan.user_id == user.id, StudyPlan.subject_id == subject_id, StudyPlan.status == "draft_proposed")
        .order_by(StudyPlan.created_at.desc())
    )
    return ok(
        {"active_plan": serialize_plan(db, active), "draft_proposal": serialize_plan(db, draft)},
        request.state.request_id,
    )


@router.post("/plans/{plan_id}/confirm")
def confirm_plan(
    plan_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = db.scalar(select(StudyPlan).where(StudyPlan.id == plan_id, StudyPlan.user_id == user.id))
    if not plan:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy kế hoạch học tập.", status_code=404)
    if plan.status != "draft_proposed":
        raise AppError("ERR_PLAN_CONFIRMATION_CONFLICT", "Kế hoạch này đã được xử lý trước đó.", status_code=409)

    previous_active = db.scalar(
        select(StudyPlan).where(
            StudyPlan.user_id == user.id,
            StudyPlan.subject_id == plan.subject_id,
            StudyPlan.status == "active",
        )
    )
    if previous_active:
        previous_active.status = "superseded"

    plan.status = "active"
    plan.confirmed_at = datetime.now(timezone.utc)

    db.add(
        StudyPlanRevision(
            user_id=user.id,
            subject_id=plan.subject_id,
            previous_plan_id=previous_active.id if previous_active else None,
            new_plan_id=plan.id,
            action="confirmed",
            diff_summary={"trigger_reason": plan.trigger_reason},
        )
    )
    db.add(
        LearningActivity(
            user_id=user.id,
            subject_id=plan.subject_id,
            activity_type="plan_confirmed",
            reference_id=plan.id,
            payload={"version_number": plan.version_number},
        )
    )
    db.commit()
    db.refresh(plan)
    return ok(serialize_plan(db, plan), request.state.request_id)


@router.post("/plans/{plan_id}/reject")
def reject_plan(
    plan_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = db.scalar(select(StudyPlan).where(StudyPlan.id == plan_id, StudyPlan.user_id == user.id))
    if not plan:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy kế hoạch học tập.", status_code=404)
    if plan.status != "draft_proposed":
        raise AppError("ERR_PLAN_CONFIRMATION_CONFLICT", "Kế hoạch này đã được xử lý trước đó.", status_code=409)

    plan.status = "rejected"
    db.add(
        StudyPlanRevision(
            user_id=user.id,
            subject_id=plan.subject_id,
            previous_plan_id=None,
            new_plan_id=plan.id,
            action="rejected",
            diff_summary={"trigger_reason": plan.trigger_reason},
        )
    )
    db.commit()
    return ok({"id": plan.id, "status": plan.status}, request.state.request_id)


@router.patch("/tasks/{task_id}/status")
def update_task_status(
    task_id: str,
    body: TaskStatusUpdate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.scalar(select(StudyTask).where(StudyTask.id == task_id, StudyTask.user_id == user.id))
    if not task:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy buổi học.", status_code=404)

    task.status = body.status
    if body.status == "completed":
        task.completed_at = datetime.now(timezone.utc)

    db.add(
        LearningActivity(
            user_id=user.id,
            subject_id=task.subject_id,
            topic_id=task.topic_id,
            activity_type=f"task_{body.status}",
            reference_id=task.id,
            payload={"title": task.title},
        )
    )
    db.commit()

    # If a high-priority task is missed, propose a replan draft without overwriting active plan
    triggered_proposal_id = None
    if body.status == "missed" and task.priority_score >= 50:
        proposal = propose_study_plan(db, user.id, task.subject_id, trigger_reason="task_missed")
        triggered_proposal_id = proposal.id

    return ok(
        {
            "id": task.id,
            "status": task.status,
            "triggered_proposal_id": triggered_proposal_id,
        },
        request.state.request_id,
    )


@router.get("/plans/{plan_id}/export.ics")
def export_plan_ics(
    plan_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = db.scalar(select(StudyPlan).where(StudyPlan.id == plan_id, StudyPlan.user_id == user.id))
    if not plan:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy kế hoạch học tập.", status_code=404)
    subject = db.get(Subject, plan.subject_id)
    ics_text = build_ics_calendar(serialize_plan(db, plan) or {}, subject.name if subject else "LearnMate AI")
    return PlainTextResponse(
        content=ics_text,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="learnmate-plan-{plan.id[:8]}.ics"'},
    )
