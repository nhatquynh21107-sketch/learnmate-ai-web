from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import (
    AssessmentAttempt,
    LearnerMastery,
    LearningActivity,
    LearningMaterial,
    StudyPlan,
    StudyTask,
    Subject,
    Topic,
)


def compute_mastery_classification(
    total_questions: int,
    attempt_count: int,
    ewma_score: float | None,
) -> tuple[str, str]:
    """Deterministic Adaptive Mastery rules from SPEC.md (never conclude mastered from 1 attempt)."""
    if total_questions < 3 or ewma_score is None:
        return "insufficient_data", "none"

    if total_questions >= 12 and attempt_count >= 3:
        confidence = "high"
    elif (total_questions >= 6 and attempt_count >= 2) or (total_questions >= 10 and attempt_count == 1):
        confidence = "medium"
    else:
        confidence = "low"

    if ewma_score < 50.0:
        status = "needs_focus"
    elif ewma_score < 75.0:
        status = "developing"
    elif ewma_score < 90.0:
        status = "proficient"
    else:
        # Guardrail: cannot mark mastered if confidence is low (single small attempt)
        status = "mastered" if confidence in ("medium", "high") else "proficient"

    return status, confidence


def update_mastery_from_breakdown(
    db: Session,
    user_id: str,
    subject_id: str,
    topic_breakdown: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Recency-weighted EWMA update per topic; returns list of changed topics."""
    changes: list[dict[str, Any]] = []
    alpha_base = 0.45

    for item in topic_breakdown:
        topic_id = item.get("topic_id")
        n_k = int(item.get("total", 0))
        c_k = int(item.get("correct", 0))
        if not topic_id or n_k <= 0:
            continue

        row = db.scalar(
            select(LearnerMastery).where(LearnerMastery.user_id == user_id, LearnerMastery.topic_id == topic_id)
        )
        if not row:
            row = LearnerMastery(user_id=user_id, subject_id=subject_id, topic_id=topic_id)
            db.add(row)
            db.flush()

        old_status = row.mastery_status
        old_score = row.mastery_score or 0.0

        obs_pct = (c_k / n_k) * 100.0
        if row.attempt_count == 0 or row.mastery_score is None:
            new_score = round(obs_pct, 1)
        else:
            alpha_k = min(0.60, alpha_base * min(1.5, n_k / 3.0))
            new_score = round((1.0 - alpha_k) * row.mastery_score + alpha_k * obs_pct, 1)

        row.total_questions += n_k
        row.correct_questions += c_k
        row.attempt_count += 1
        row.mastery_score = new_score
        row.last_assessed_at = datetime.now(timezone.utc)

        status, confidence = compute_mastery_classification(row.total_questions, row.attempt_count, new_score)
        row.mastery_status = status
        row.confidence_level = confidence

        changes.append({
            "topic_id": topic_id,
            "old_status": old_status,
            "new_status": status,
            "confidence_level": confidence,
            "mastery_score": new_score if status != "insufficient_data" else None,
            "score_delta": round(new_score - old_score, 1),
            "significant_change": (old_status != status) or (abs(new_score - old_score) >= 15.0),
        })

    db.flush()
    return changes


def get_subject_analytics(db: Session, user_id: str, subject_id: str) -> dict[str, Any]:
    subject = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user_id))
    topics = db.scalars(
        select(Topic).where(Topic.subject_id == subject_id, Topic.user_id == user_id).order_by(Topic.order_index.asc())
    ).all()
    mastery_rows = {
        m.topic_id: m
        for m in db.scalars(
            select(LearnerMastery).where(LearnerMastery.user_id == user_id, LearnerMastery.subject_id == subject_id)
        ).all()
    }
    attempts = db.scalars(
        select(AssessmentAttempt)
        .where(
            AssessmentAttempt.user_id == user_id,
            AssessmentAttempt.subject_id == subject_id,
            AssessmentAttempt.status == "submitted",
        )
        .order_by(AssessmentAttempt.submitted_at.asc())
    ).all()
    materials = db.scalars(
        select(LearningMaterial).where(LearningMaterial.user_id == user_id, LearningMaterial.subject_id == subject_id)
    ).all()
    active_plan = db.scalar(
        select(StudyPlan)
        .where(StudyPlan.user_id == user_id, StudyPlan.subject_id == subject_id, StudyPlan.status == "active")
        .order_by(StudyPlan.created_at.desc())
    )
    draft_plan = db.scalar(
        select(StudyPlan)
        .where(StudyPlan.user_id == user_id, StudyPlan.subject_id == subject_id, StudyPlan.status == "draft_proposed")
        .order_by(StudyPlan.created_at.desc())
    )

    tasks: list[StudyTask] = []
    if active_plan:
        tasks = db.scalars(
            select(StudyTask).where(StudyTask.plan_id == active_plan.id).order_by(StudyTask.scheduled_start.asc())
        ).all()

    activities = db.scalars(
        select(LearningActivity)
        .where(LearningActivity.user_id == user_id, LearningActivity.subject_id == subject_id)
        .order_by(LearningActivity.occurred_at.desc())
        .limit(12)
    ).all()

    topic_mastery = []
    scored_values = []
    for t in topics:
        m = mastery_rows.get(t.id)
        score = m.mastery_score if (m and m.mastery_status != "insufficient_data") else None
        if score is not None:
            scored_values.append(score)
        topic_mastery.append({
            "topic_id": t.id,
            "title": t.title,
            "mastery_score": score,
            "mastery_status": m.mastery_status if m else "insufficient_data",
            "confidence_level": m.confidence_level if m else "none",
            "total_questions": m.total_questions if m else 0,
            "attempt_count": m.attempt_count if m else 0,
        })

    avg_pct = round(sum(a.score_pct or 0.0 for a in attempts) / len(attempts), 1) if attempts else None
    scale = subject.score_scale if subject else 10.0
    avg_scaled = round((avg_pct / 100.0) * scale, 1) if avg_pct is not None else None
    overall_mastery = round(sum(scored_values) / len(scored_values), 1) if scored_values else 0.0

    completed_tasks = sum(1 for tk in tasks if tk.status == "completed")
    adherence_pct = round((completed_tasks / len(tasks)) * 100.0, 1) if tasks else 0.0

    days_until_exam = None
    if subject and subject.exam_date:
        days_until_exam = max(0, (subject.exam_date - date.today()).days)

    return {
        "subject": {
            "id": subject.id,
            "code": subject.code,
            "name": subject.name,
            "target_score": subject.target_score,
            "score_scale": subject.score_scale,
            "exam_date": subject.exam_date.isoformat() if subject.exam_date else None,
            "days_until_exam": days_until_exam,
        }
        if subject
        else None,
        "kpis": {
            "materials_count": len(materials),
            "ready_materials_count": sum(1 for m in materials if m.processing_status == "ready"),
            "attempts_count": len(attempts),
            "average_score_pct": avg_pct,
            "average_scaled_score": avg_scaled,
            "overall_mastery_pct": overall_mastery,
            "task_adherence_pct": adherence_pct,
            "completed_tasks": completed_tasks,
            "total_tasks": len(tasks),
            "needs_focus_count": sum(1 for tm in topic_mastery if tm["mastery_status"] == "needs_focus"),
        },
        "score_trend": [
            {
                "attempt_id": a.id,
                "score_pct": a.score_pct,
                "scaled_score": a.scaled_score,
                "submitted_at": a.submitted_at.isoformat() if a.submitted_at else None,
            }
            for a in attempts[-10:]
        ],
        "topic_mastery": topic_mastery,
        "upcoming_tasks": [
            {
                "id": tk.id,
                "title": tk.title,
                "task_type": tk.task_type,
                "scheduled_start": tk.scheduled_start.isoformat(),
                "scheduled_end": tk.scheduled_end.isoformat(),
                "duration_minutes": tk.duration_minutes,
                "status": tk.status,
                "priority_reason": tk.priority_reason,
            }
            for tk in tasks[:6]
        ],
        "pending_plan_proposal": {
            "id": draft_plan.id,
            "trigger_reason": draft_plan.trigger_reason,
            "rationale_summary": draft_plan.rationale_summary,
            "created_at": draft_plan.created_at.isoformat(),
        }
        if draft_plan
        else None,
        "recent_activities": [
            {
                "id": act.id,
                "activity_type": act.activity_type,
                "payload": act.payload,
                "occurred_at": act.occurred_at.isoformat(),
            }
            for act in activities
        ],
    }
