import time
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import (
    AgentWorkflow,
    AgentWorkflowStep,
    LearnerProfile,
    LearningMaterial,
    Subject,
    Topic,
)
from app.core.responses import AppError
from app.modules.analytics.service import get_subject_analytics
from app.modules.assessments.service import generate_assessment_for_subject
from app.modules.planner.service import propose_study_plan, serialize_plan

# Strict Tool Allowlist — No direct SQL, no goal modification, no active plan overwrite
TOOL_ALLOWLIST = {
    "get_learner_context",
    "get_ready_materials",
    "get_mastery_map",
    "generate_assessment",
    "propose_study_plan",
}


def _record_step(
    db: Session,
    wf: AgentWorkflow,
    phase: str,
    tool_name: str | None,
    tool_input: dict[str, Any] | None,
    tool_output: dict[str, Any] | None,
    status: str,
    latency_ms: int = 0,
    error_message: str | None = None,
) -> None:
    wf.current_step += 1
    if wf.current_step > wf.max_steps:
        wf.status = "failed"
        wf.error_code = "ERR_WORKFLOW_MAX_STEPS"
        wf.error_message = "Workflow vượt giới hạn số bước tối đa."
        db.commit()
        raise AppError("ERR_WORKFLOW_MAX_STEPS", wf.error_message, status_code=500)

    db.add(
        AgentWorkflowStep(
            workflow_id=wf.id,
            step_number=wf.current_step,
            phase=phase,
            tool_name=tool_name,
            tool_input=tool_input,
            tool_output=tool_output,
            status=status,
            latency_ms=latency_ms,
            error_message=error_message,
        )
    )
    db.flush()


def _execute_allowed_tool(
    db: Session,
    user_id: str,
    subject_id: str,
    wf: AgentWorkflow,
    tool_name: str,
    params: dict[str, Any],
) -> dict[str, Any]:
    if tool_name not in TOOL_ALLOWLIST:
        raise AppError("ERR_TOOL_FORBIDDEN", f"Tool '{tool_name}' không nằm trong danh sách được phép.", status_code=403)

    t0 = time.perf_counter()
    try:
        if tool_name == "get_learner_context":
            profile = db.get(LearnerProfile, user_id)
            subj = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user_id))
            out = {
                "has_profile": profile is not None,
                "has_availability": bool(profile and profile.weekly_availability),
                "target_score": subj.target_score if subj else None,
                "exam_date": subj.exam_date.isoformat() if (subj and subj.exam_date) else None,
            }
        elif tool_name == "get_ready_materials":
            mats = db.scalars(
                select(LearningMaterial).where(
                    LearningMaterial.user_id == user_id,
                    LearningMaterial.subject_id == subject_id,
                    LearningMaterial.processing_status == "ready",
                )
            ).all()
            topics = db.scalars(select(Topic).where(Topic.user_id == user_id, Topic.subject_id == subject_id)).all()
            out = {"ready_count": len(mats), "topic_count": len(topics)}
        elif tool_name == "get_mastery_map":
            analytics = get_subject_analytics(db, user_id, subject_id)
            out = {
                "attempts_count": analytics["kpis"]["attempts_count"],
                "needs_focus_count": analytics["kpis"]["needs_focus_count"],
                "topics": analytics["topic_mastery"],
            }
        elif tool_name == "generate_assessment":
            a = generate_assessment_for_subject(
                db=db,
                user_id=user_id,
                subject_id=subject_id,
                assessment_type=params.get("assessment_type", "diagnostic"),
                topic_ids=params.get("topic_ids"),
                question_count=int(params.get("question_count", 5)),
                workflow_id=wf.id,
            )
            out = {"assessment_id": a.id, "question_count": a.question_count, "title": a.title}
        elif tool_name == "propose_study_plan":
            plan = propose_study_plan(
                db=db,
                user_id=user_id,
                subject_id=subject_id,
                trigger_reason=params.get("trigger_reason", "orchestrated"),
                workflow_id=wf.id,
            )
            serialized = serialize_plan(db, plan) or {}
            out = {
                "plan_id": plan.id,
                "status": plan.status,
                "task_count": len(serialized.get("tasks", [])),
                "rationale_summary": plan.rationale_summary,
            }
        else:
            raise AppError("ERR_TOOL_FORBIDDEN", "Tool không hợp lệ.", status_code=403)

        latency = int((time.perf_counter() - t0) * 1000)
        _record_step(db, wf, "act", tool_name, params, out, "succeeded", latency_ms=latency)
        return out
    except Exception as exc:
        latency = int((time.perf_counter() - t0) * 1000)
        _record_step(db, wf, "act", tool_name, params, None, "failed", latency_ms=latency, error_message=str(exc))
        raise


def serialize_workflow(db: Session, wf: AgentWorkflow) -> dict[str, Any]:
    steps = db.scalars(
        select(AgentWorkflowStep).where(AgentWorkflowStep.workflow_id == wf.id).order_by(AgentWorkflowStep.step_number.asc())
    ).all()
    return {
        "id": wf.id,
        "subject_id": wf.subject_id,
        "workflow_type": wf.workflow_type,
        "trigger_source": wf.trigger_source,
        "status": wf.status,
        "current_step": wf.current_step,
        "max_steps": wf.max_steps,
        "output_summary": wf.output_summary,
        "pending_confirmation": wf.pending_confirmation,
        "error_code": wf.error_code,
        "error_message": wf.error_message,
        "created_at": wf.created_at.isoformat() if wf.created_at else None,
        "completed_at": wf.completed_at.isoformat() if wf.completed_at else None,
        "steps": [
            {
                "step_number": st.step_number,
                "phase": st.phase,
                "tool_name": st.tool_name,
                "status": st.status,
                "latency_ms": st.latency_ms,
                "tool_output": st.tool_output,
            }
            for st in steps
        ],
    }


def run_workflow(
    db: Session,
    user_id: str,
    subject_id: str,
    workflow_type: str = "user_goal_orchestrate",
    trigger_source: str = "user",
    idempotency_key: str | None = None,
    input_payload: dict[str, Any] | None = None,
    max_steps: int = 8,
) -> dict[str, Any]:
    # Idempotency check
    if idempotency_key:
        existing = db.scalar(
            select(AgentWorkflow).where(
                AgentWorkflow.user_id == user_id,
                AgentWorkflow.idempotency_key == idempotency_key,
            )
        )
        if existing:
            return serialize_workflow(db, existing)

    subj = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user_id))
    if not subj:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)

    wf = AgentWorkflow(
        user_id=user_id,
        subject_id=subject_id,
        workflow_type=workflow_type,
        trigger_source=trigger_source,
        idempotency_key=idempotency_key,
        status="running",
        max_steps=min(15, max(1, max_steps)),
        input_payload=input_payload or {},
        started_at=datetime.now(timezone.utc),
    )
    db.add(wf)
    db.commit()

    try:
        # 1. PERCEIVE
        ctx = _execute_allowed_tool(db, user_id, subject_id, wf, "get_learner_context", {})
        mats = _execute_allowed_tool(db, user_id, subject_id, wf, "get_ready_materials", {})
        mastery = _execute_allowed_tool(db, user_id, subject_id, wf, "get_mastery_map", {})

        # 2. REASON + PLAN
        if mats["ready_count"] == 0:
            _record_step(
                db,
                wf,
                "reason",
                None,
                None,
                {"decision": "missing_materials", "message": "Chưa có tài liệu sẵn sàng."},
                "succeeded",
            )
            wf.status = "completed"
            wf.output_summary = {
                "next_action": "upload_materials",
                "message": "Bạn cần tải lên ít nhất 1 tài liệu PDF trước khi tạo bài kiểm tra và lịch ôn tập.",
            }
            wf.completed_at = datetime.now(timezone.utc)
            db.commit()
            return serialize_workflow(db, wf)

        # 3. ACT + OBSERVE + ADAPT
        if workflow_type == "user_goal_orchestrate" and mastery["attempts_count"] == 0:
            asm = _execute_allowed_tool(
                db,
                user_id,
                subject_id,
                wf,
                "generate_assessment",
                {"assessment_type": "diagnostic", "question_count": 5},
            )
            # Observe verification
            if not asm.get("assessment_id") or asm.get("question_count", 0) <= 0:
                raise AppError("ERR_WORKFLOW_VERIFY_FAILED", "Không xác minh được bài kiểm tra đã tạo.", status_code=500)
            _record_step(db, wf, "observe", "generate_assessment", None, {"verified": True}, "succeeded")

            wf.status = "completed"
            wf.output_summary = {
                "next_action": "take_diagnostic",
                "assessment_id": asm["assessment_id"],
                "message": "Đã tạo bài kiểm tra đầu vào dựa trên tài liệu của bạn.",
            }
            wf.completed_at = datetime.now(timezone.utc)
        else:
            trigger_tag = "assessment_updated" if workflow_type == "post_assessment_adapt" else "user_requested"
            proposal = _execute_allowed_tool(
                db,
                user_id,
                subject_id,
                wf,
                "propose_study_plan",
                {"trigger_reason": trigger_tag},
            )
            if not proposal.get("plan_id"):
                raise AppError("ERR_WORKFLOW_VERIFY_FAILED", "Không xác minh được bản đề xuất kế hoạch.", status_code=500)
            _record_step(db, wf, "adapt", "propose_study_plan", None, {"awaiting_user_confirmation": True}, "succeeded")

            # Human-in-the-loop confirmation gate: never overwrite confirmed plan automatically
            wf.status = "waiting_confirmation"
            wf.pending_confirmation = {
                "action_type": "confirm_study_plan",
                "plan_id": proposal["plan_id"],
                "rationale_summary": proposal.get("rationale_summary"),
                "task_count": proposal.get("task_count", 0),
            }
            wf.output_summary = {
                "next_action": "confirm_plan",
                "plan_id": proposal["plan_id"],
                "message": "Đã tạo gợi ý điều chỉnh lịch học. Vui lòng xem và xác nhận để áp dụng.",
            }

        db.commit()
        return serialize_workflow(db, wf)
    except AppError as exc:
        wf.status = "failed"
        wf.error_code = exc.code
        wf.error_message = exc.message
        db.commit()
        raise
    except Exception as exc:
        wf.status = "failed"
        wf.error_code = "ERR_WORKFLOW_FAILED"
        wf.error_message = str(exc)
        db.commit()
        raise AppError("ERR_WORKFLOW_FAILED", "Không thể hoàn tất quy trình điều phối.", status_code=500, retryable=True)
