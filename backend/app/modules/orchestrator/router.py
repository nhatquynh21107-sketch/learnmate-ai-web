from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import AgentWorkflow, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.orchestrator.service import run_workflow, serialize_workflow

router = APIRouter(tags=["orchestrator"])


class RunWorkflowRequest(BaseModel):
    subject_id: str
    workflow_type: str = Field(
        default="user_goal_orchestrate",
        pattern="^(user_goal_orchestrate|post_assessment_adapt|missed_task_replan|post_upload_setup)$",
    )
    input_payload: dict = Field(default_factory=dict)


@router.post("/workflows/run")
def trigger_workflow(
    body: RunWorkflowRequest,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = run_workflow(
        db=db,
        user_id=user.id,
        subject_id=body.subject_id,
        workflow_type=body.workflow_type,
        trigger_source="user",
        idempotency_key=idempotency_key,
        input_payload=body.input_payload,
    )
    return ok(data, request.state.request_id)


@router.get("/workflows")
def list_workflows(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(AgentWorkflow)
        .where(AgentWorkflow.user_id == user.id)
        .order_by(AgentWorkflow.created_at.desc())
        .limit(20)
    ).all()
    return ok([serialize_workflow(db, wf) for wf in rows], request.state.request_id)


@router.get("/workflows/{workflow_id}")
def get_workflow(
    workflow_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    wf = db.scalar(select(AgentWorkflow).where(AgentWorkflow.id == workflow_id, AgentWorkflow.user_id == user.id))
    if not wf:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy phiên xử lý.", status_code=404)
    return ok(serialize_workflow(db, wf), request.state.request_id)
