from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import (
    DocumentChunk,
    LearnerMastery,
    LearnerProfile,
    LearningActivity,
    StudyPlan,
    StudyPlanRevision,
    StudyTask,
    Subject,
    Topic,
)
from app.core.responses import AppError

DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def _parse_hhmm(hhmm: str) -> time:
    h, m = hhmm.split(":")
    return time(int(h), int(m))


def _default_availability() -> dict[str, list[dict[str, str]]]:
    return {
        "mon": [{"start": "19:30", "end": "21:30"}],
        "tue": [{"start": "19:30", "end": "21:30"}],
        "wed": [{"start": "19:30", "end": "21:30"}],
        "thu": [{"start": "19:30", "end": "21:30"}],
        "fri": [{"start": "19:30", "end": "21:30"}],
        "sat": [{"start": "09:00", "end": "11:30"}],
        "sun": [{"start": "09:00", "end": "11:30"}],
    }


def compute_topic_priority(
    mastery_status: str,
    mastery_score: float | None,
    target_pct: float,
    weight_norm: float,
    days_until_exam: int,
    has_recent_missed: bool = False,
) -> float:
    if mastery_status == "insufficient_data" or mastery_score is None:
        gap = 0.65
    else:
        gap = max(0.10, (target_pct - mastery_score) / 100.0)

    if days_until_exam <= 3:
        urgency = 1.5
    elif days_until_exam <= 7:
        urgency = 1.25
    elif days_until_exam <= 14:
        urgency = 1.0
    else:
        urgency = 0.85

    missed_penalty = 0.30 if has_recent_missed else 0.0
    score = 100.0 * (0.65 * gap + 0.20 * weight_norm + 0.15 * missed_penalty) * urgency
    return round(score, 2)


def propose_study_plan(
    db: Session,
    user_id: str,
    subject_id: str,
    trigger_reason: str = "user_requested",
    workflow_id: str | None = None,
) -> StudyPlan:
    subject = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user_id))
    if not subject:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)

    profile = db.get(LearnerProfile, user_id)
    availability = (profile.weekly_availability if profile and profile.weekly_availability else None) or _default_availability()
    daily_cap = profile.daily_study_minutes if profile else 120

    topics = db.scalars(
        select(Topic).where(Topic.subject_id == subject_id, Topic.user_id == user_id).order_by(Topic.order_index.asc())
    ).all()
    if not topics:
        raise AppError(
            "ERR_PLAN_MISSING_INPUTS",
            "Cần có ít nhất 1 chủ đề hoặc tài liệu đã xử lý để lập kế hoạch ôn tập.",
            status_code=422,
        )

    mastery_map = {
        m.topic_id: m
        for m in db.scalars(
            select(LearnerMastery).where(LearnerMastery.user_id == user_id, LearnerMastery.subject_id == subject_id)
        ).all()
    }
    chunk_counts: dict[str, int] = {}
    for c in db.scalars(select(DocumentChunk).where(DocumentChunk.user_id == user_id, DocumentChunk.subject_id == subject_id)).all():
        if c.topic_id:
            chunk_counts[c.topic_id] = chunk_counts.get(c.topic_id, 0) + 1
    total_chunks = max(1, sum(chunk_counts.values()))

    today = date.today()
    exam_date = subject.exam_date if (subject.exam_date and subject.exam_date > today) else (today + timedelta(days=7))
    days_until_exam = max(1, (exam_date - today).days)
    target_pct = ((subject.target_score or 8.5) / max(1.0, subject.score_scale)) * 100.0

    # Check missed tasks in active plan
    missed_topic_ids = set(
        db.scalars(
            select(StudyTask.topic_id).where(
                StudyTask.user_id == user_id,
                StudyTask.subject_id == subject_id,
                StudyTask.status == "missed",
            )
        ).all()
    )

    # Build prioritized task blueprints
    prioritized_topics: list[tuple[float, Topic, str, float | None]] = []
    for t in topics:
        m = mastery_map.get(t.id)
        m_status = m.mastery_status if m else "insufficient_data"
        m_score = m.mastery_score if m else None
        share = chunk_counts.get(t.id, 1) / total_chunks
        weight_norm = min(1.3, max(0.8, 0.8 + share * 1.5))
        prio = compute_topic_priority(
            mastery_status=m_status,
            mastery_score=m_score,
            target_pct=target_pct,
            weight_norm=weight_norm,
            days_until_exam=days_until_exam,
            has_recent_missed=(t.id in missed_topic_ids),
        )
        prioritized_topics.append((prio, t, m_status, m_score))

    prioritized_topics.sort(key=lambda x: x[0], reverse=True)

    task_blueprints: list[dict[str, Any]] = []
    for prio, t, m_status, m_score in prioritized_topics:
        if m_status == "needs_focus":
            task_blueprints.append({
                "topic_id": t.id,
                "title": f"Ôn kỹ {t.title} cùng Gia sư AI",
                "task_type": "tutor_review",
                "duration": 45,
                "priority_score": prio,
                "priority_reason": f"Ưu tiên cao vì kết quả hiện tại ở mức cần tập trung ({m_score or 0:.0f}%).",
            })
            task_blueprints.append({
                "topic_id": t.id,
                "title": f"Kiểm tra nhanh củng cố: {t.title}",
                "task_type": "take_quiz",
                "duration": 30,
                "priority_score": prio - 2,
                "priority_reason": "Đánh giá lại mức độ cải thiện ngay sau khi ôn.",
            })
        elif m_status == "insufficient_data":
            task_blueprints.append({
                "topic_id": t.id,
                "title": f"Đọc tóm tắt và kiểm tra đầu vào: {t.title}",
                "task_type": "take_quiz",
                "duration": 30,
                "priority_score": prio,
                "priority_reason": "Chưa có đủ dữ liệu đánh giá chủ đề này nên cần kiểm tra sớm.",
            })
        elif m_status == "developing":
            task_blueprints.append({
                "topic_id": t.id,
                "title": f"Luyện tập nâng điểm: {t.title}",
                "task_type": "take_quiz",
                "duration": 30,
                "priority_score": prio,
                "priority_reason": f"Đang tiến bộ ({m_score or 0:.0f}%), cần thêm một lượt luyện để đạt mức khá vững.",
            })
        else:
            task_blueprints.append({
                "topic_id": t.id,
                "title": f"Ôn nhanh giữ nhịp: {t.title}",
                "task_type": "read_summary",
                "duration": 30,
                "priority_score": prio,
                "priority_reason": "Đã nắm khá vững, chỉ cần xem lại trước ngày thi.",
            })

    # Deterministic slot packing within weekly_availability & daily_cap before exam_date
    now_utc = datetime.now(timezone.utc)
    scheduled_items: list[dict[str, Any]] = []
    bp_idx = 0
    for day_offset in range(days_until_exam):
        d = today + timedelta(days=day_offset)
        day_key = DAY_KEYS[d.weekday()]
        windows = availability.get(day_key) or []
        used_today = 0

        for w in windows:
            if bp_idx >= len(task_blueprints) or used_today >= daily_cap:
                break
            start_t = _parse_hhmm(w["start"])
            end_t = _parse_hhmm(w["end"])
            cursor = datetime.combine(d, start_t, tzinfo=timezone.utc)
            window_end = datetime.combine(d, end_t, tzinfo=timezone.utc)
            if cursor < now_utc + timedelta(minutes=15) and day_offset == 0:
                cursor = now_utc + timedelta(hours=1)
                cursor = cursor.replace(minute=0, second=0, microsecond=0)

            while bp_idx < len(task_blueprints) and used_today < daily_cap:
                bp = task_blueprints[bp_idx]
                dur = bp["duration"]
                if used_today + dur > daily_cap or cursor + timedelta(minutes=dur) > window_end:
                    break
                scheduled_items.append({
                    **bp,
                    "scheduled_start": cursor,
                    "scheduled_end": cursor + timedelta(minutes=dur),
                })
                cursor += timedelta(minutes=dur + 10)
                used_today += dur
                bp_idx += 1

    capacity_warning = bp_idx < len(task_blueprints)
    warning_msg = (
        f"Quỹ giờ rảnh trước ngày thi còn thiếu để xếp {len(task_blueprints) - bp_idx} buổi ôn bổ sung. "
        "Bạn có thể tăng thời lượng học mỗi ngày trong phần Hồ sơ."
        if capacity_warning
        else None
    )

    latest_ver = db.scalars(
        select(StudyPlan.version_number)
        .where(StudyPlan.user_id == user_id, StudyPlan.subject_id == subject_id)
        .order_by(StudyPlan.version_number.desc())
    ).first()
    next_ver = (latest_ver or 0) + 1

    # Supersede previous unconfirmed drafts so only 1 latest draft_proposed is pending
    old_drafts = db.scalars(
        select(StudyPlan).where(
            StudyPlan.user_id == user_id,
            StudyPlan.subject_id == subject_id,
            StudyPlan.status == "draft_proposed",
        )
    ).all()
    for od in old_drafts:
        od.status = "superseded"

    top_focus = prioritized_topics[0][1].title
    rationale = (
        f"Lịch ôn {days_until_exam} ngày ưu tiên trước '{top_focus}' theo mục tiêu {subject.target_score or 8.5}/{subject.score_scale:g} "
        f"và bám sát khung giờ rảnh (tối đa {daily_cap} phút/ngày)."
    )

    plan = StudyPlan(
        user_id=user_id,
        subject_id=subject_id,
        version_number=next_ver,
        status="draft_proposed",
        trigger_reason=trigger_reason,
        rationale_summary=rationale,
        capacity_warning=capacity_warning,
        warning_message=warning_msg,
        workflow_id=workflow_id,
    )
    db.add(plan)
    db.flush()

    for item in scheduled_items:
        db.add(
            StudyTask(
                plan_id=plan.id,
                user_id=user_id,
                subject_id=subject_id,
                topic_id=item["topic_id"],
                title=item["title"],
                task_type=item["task_type"],
                scheduled_start=item["scheduled_start"],
                scheduled_end=item["scheduled_end"],
                duration_minutes=item["duration"],
                priority_score=item["priority_score"],
                priority_reason=item["priority_reason"],
                status="pending",
            )
        )

    db.commit()
    db.refresh(plan)
    return plan


def serialize_plan(db: Session, plan: StudyPlan | None) -> dict[str, Any] | None:
    if not plan:
        return None
    tasks = db.scalars(
        select(StudyTask).where(StudyTask.plan_id == plan.id).order_by(StudyTask.scheduled_start.asc())
    ).all()
    return {
        "id": plan.id,
        "subject_id": plan.subject_id,
        "version_number": plan.version_number,
        "status": plan.status,
        "trigger_reason": plan.trigger_reason,
        "rationale_summary": plan.rationale_summary,
        "capacity_warning": plan.capacity_warning,
        "warning_message": plan.warning_message,
        "confirmed_at": plan.confirmed_at.isoformat() if plan.confirmed_at else None,
        "created_at": plan.created_at.isoformat() if plan.created_at else None,
        "tasks": [
            {
                "id": tk.id,
                "topic_id": tk.topic_id,
                "title": tk.title,
                "task_type": tk.task_type,
                "scheduled_start": tk.scheduled_start.isoformat(),
                "scheduled_end": tk.scheduled_end.isoformat(),
                "duration_minutes": tk.duration_minutes,
                "priority_score": tk.priority_score,
                "priority_reason": tk.priority_reason,
                "status": tk.status,
            }
            for tk in tasks
        ],
    }


def build_ics_calendar(plan_data: dict[str, Any], subject_name: str) -> str:
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//LearnMate AI//Study Planner//VI",
        "CALSCALE:GREGORIAN",
    ]
    for tk in plan_data.get("tasks", []):
        dt_start = datetime.fromisoformat(tk["scheduled_start"]).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        dt_end = datetime.fromisoformat(tk["scheduled_end"]).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        summary = f"[{subject_name}] {tk['title']}".replace("\n", " ")
        desc = (tk.get("priority_reason") or "Buổi ôn tập từ LearnMate AI").replace("\n", " ")
        lines.extend([
            "BEGIN:VEVENT",
            f"UID:{tk['id']}@learnmate.ai",
            f"DTSTART:{dt_start}",
            f"DTEND:{dt_end}",
            f"SUMMARY:{summary}",
            f"DESCRIPTION:{desc}",
            "END:VEVENT",
        ])
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"
