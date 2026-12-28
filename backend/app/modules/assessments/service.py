from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import (
    Assessment,
    AssessmentAttempt,
    AttemptAnswer,
    DocumentChunk,
    LearningActivity,
    LearningMaterial,
    Question,
    Subject,
    Topic,
)
from app.core.responses import AppError
from app.infrastructure.llm import llm_gateway
from app.modules.analytics.service import update_mastery_from_breakdown


def validate_mcq(item: dict[str, Any], valid_chunk_ids: set[str]) -> tuple[bool, str]:
    """Deterministic QuestionValidator per SPEC.md & GUARDRAILS.md."""
    q_text = str(item.get("question_text") or "").strip()
    if not (15 <= len(q_text) <= 1000):
        return False, "question_text length out of range"

    options = item.get("options")
    if not isinstance(options, dict) or set(options.keys()) != {"A", "B", "C", "D"}:
        return False, "options must have exact keys A, B, C, D"

    normalized_opts = []
    for k in ("A", "B", "C", "D"):
        val = str(options.get(k) or "").strip()
        if not val:
            return False, f"option {k} is empty"
        normalized_opts.append(" ".join(val.lower().split()))
    if len(set(normalized_opts)) < 4:
        return False, "duplicate options detected"

    correct = str(item.get("correct_option") or "").strip().upper()
    if correct not in {"A", "B", "C", "D"}:
        return False, "invalid correct_option"

    explanation = str(item.get("explanation") or "").strip()
    if len(explanation) < 20:
        return False, "explanation too short"

    src_chunk = item.get("source_chunk_id")
    if src_chunk not in valid_chunk_ids:
        return False, "source_chunk_id not grounded in user's subject chunks"

    return True, "ok"


def generate_assessment_for_subject(
    db: Session,
    user_id: str,
    subject_id: str,
    assessment_type: str = "practice",
    topic_ids: list[str] | None = None,
    question_count: int = 5,
    workflow_id: str | None = None,
) -> Assessment:
    subject = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user_id))
    if not subject:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)

    stmt = select(DocumentChunk).where(DocumentChunk.user_id == user_id, DocumentChunk.subject_id == subject_id)
    if topic_ids:
        stmt = stmt.where(DocumentChunk.topic_id.in_(topic_ids))
    chunks = db.scalars(stmt.order_by(DocumentChunk.chunk_index.asc())).all()
    if not chunks:
        raise AppError(
            "ERR_ASSESSMENT_INSUFFICIENT_SOURCE",
            "Môn học này chưa có tài liệu sẵn sàng để tạo câu hỏi. Vui lòng tải tài liệu PDF trước.",
            status_code=422,
        )

    chunk_dicts = [
        {
            "id": c.id,
            "topic_id": c.topic_id,
            "page_start": c.page_start,
            "section_title": c.section_title,
            "content": c.content,
        }
        for c in chunks
    ]
    valid_chunk_ids = {c.id for c in chunks}
    chunk_lookup = {c.id: c for c in chunks}

    raw_mcqs = llm_gateway.generate_mcqs(chunk_dicts, count=question_count)
    validated: list[dict[str, Any]] = []
    for item in raw_mcqs:
        ok_flag, _ = validate_mcq(item, valid_chunk_ids)
        if ok_flag:
            validated.append(item)

    # Top-up deterministically from chunks if LLM dropped invalid items
    if len(validated) < question_count:
        needed = question_count - len(validated)
        for i in range(needed):
            c = chunks[i % len(chunks)]
            excerpt = " ".join(c.content.split())[:150]
            candidate = {
                "topic_id": c.topic_id,
                "source_chunk_id": c.id,
                "source_page": c.page_start,
                "difficulty": "medium",
                "question_text": f"Theo tài liệu phần '{c.section_title or 'Nội dung chính'}' (trang {c.page_start}), phát biểu nào đúng nhất? (#{len(validated) + 1})",
                "options": {
                    "A": excerpt,
                    "B": "Tài liệu không trình bày nội dung nào về vấn đề này.",
                    "C": f"Tài liệu bác bỏ hoàn toàn khái niệm nêu tại trang {c.page_start}.",
                    "D": "Cả ba nhận định trên đều sai theo tài liệu.",
                },
                "correct_option": "A",
                "explanation": f"Tài liệu gốc tại trang {c.page_start} ghi rõ: {excerpt}",
            }
            if validate_mcq(candidate, valid_chunk_ids)[0]:
                validated.append(candidate)

    type_labels = {
        "diagnostic": "Bài kiểm tra đầu vào",
        "practice": "Bài luyện tập theo chủ đề",
        "mini_test": "Kiểm tra nhanh",
    }
    assessment = Assessment(
        user_id=user_id,
        subject_id=subject_id,
        title=f"{type_labels.get(assessment_type, 'Luyện tập')} — {subject.name}",
        assessment_type=assessment_type,
        target_topic_ids=topic_ids or list({c.topic_id for c in chunks if c.topic_id}),
        source_material_ids=list({c.material_id for c in chunks}),
        question_count=len(validated[:question_count]),
        workflow_id=workflow_id,
    )
    db.add(assessment)
    db.flush()

    for idx, q in enumerate(validated[:question_count], start=1):
        src_chunk = chunk_lookup[q["source_chunk_id"]]
        db.add(
            Question(
                assessment_id=assessment.id,
                user_id=user_id,
                topic_id=q.get("topic_id") or src_chunk.topic_id,
                source_chunk_id=src_chunk.id,
                source_page=int(q.get("source_page") or src_chunk.page_start),
                order_index=idx,
                difficulty=q.get("difficulty") if q.get("difficulty") in ("easy", "medium", "hard") else "medium",
                question_text=q["question_text"].strip(),
                options={k: str(q["options"][k]).strip() for k in ("A", "B", "C", "D")},
                correct_option=str(q["correct_option"]).strip().upper(),
                explanation=q["explanation"].strip(),
            )
        )

    db.commit()
    db.refresh(assessment)
    return assessment


def grade_attempt_deterministic(
    db: Session,
    user_id: str,
    attempt_id: str,
    answers: dict[str, str],
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    if idempotency_key:
        existing = db.scalar(
            select(AssessmentAttempt).where(
                AssessmentAttempt.user_id == user_id,
                AssessmentAttempt.idempotency_key == idempotency_key,
                AssessmentAttempt.status == "submitted",
            )
        )
        if existing:
            return build_attempt_result(db, user_id, existing.id)

    attempt = db.scalar(
        select(AssessmentAttempt).where(AssessmentAttempt.id == attempt_id, AssessmentAttempt.user_id == user_id)
    )
    if not attempt:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy lượt làm bài.", status_code=404)
    if attempt.status == "submitted":
        raise AppError("ERR_ASSESSMENT_ALREADY_SUBMITTED", "Bài kiểm tra này đã được nộp trước đó.", status_code=409)

    questions = db.scalars(
        select(Question).where(Question.assessment_id == attempt.assessment_id).order_by(Question.order_index.asc())
    ).all()
    subject = db.get(Subject, attempt.subject_id)
    topics_map = {
        t.id: t.title
        for t in db.scalars(select(Topic).where(Topic.subject_id == attempt.subject_id)).all()
    }

    correct_total = 0
    topic_stats: dict[str, dict[str, Any]] = {}

    for q in questions:
        selected = (answers.get(q.id) or "").strip().upper() or None
        if selected not in {"A", "B", "C", "D", None}:
            selected = None
        is_correct = selected == q.correct_option
        if is_correct:
            correct_total += 1

        db.add(
            AttemptAnswer(
                attempt_id=attempt.id,
                question_id=q.id,
                selected_option=selected,
                is_correct=is_correct,
            )
        )
        if q.topic_id:
            st = topic_stats.setdefault(
                q.topic_id,
                {"topic_id": q.topic_id, "topic_title": topics_map.get(q.topic_id, "Chủ đề"), "correct": 0, "total": 0},
            )
            st["total"] += 1
            if is_correct:
                st["correct"] += 1

    total_q = max(1, len(questions))
    score_pct = round((correct_total / total_q) * 100.0, 2)
    scale = subject.score_scale if subject else 10.0
    scaled_score = round((score_pct / 100.0) * scale, 2)

    breakdown = []
    for st in topic_stats.values():
        st["accuracy_pct"] = round((st["correct"] / max(1, st["total"])) * 100.0, 2)
        breakdown.append(st)

    now = datetime.now(timezone.utc)
    attempt.status = "submitted"
    attempt.idempotency_key = idempotency_key
    attempt.correct_count = correct_total
    attempt.score_pct = score_pct
    attempt.scaled_score = scaled_score
    attempt.topic_breakdown = breakdown
    attempt.submitted_at = now
    started = attempt.started_at
    if started and started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    attempt.duration_seconds = int((now - started).total_seconds()) if started else 0

    mastery_changes = update_mastery_from_breakdown(db, user_id, attempt.subject_id, breakdown)
    db.add(
        LearningActivity(
            user_id=user_id,
            subject_id=attempt.subject_id,
            activity_type="assessment_submitted",
            reference_id=attempt.id,
            payload={"score_pct": score_pct, "scaled_score": scaled_score, "correct": correct_total, "total": total_q},
        )
    )
    db.commit()

    result = build_attempt_result(db, user_id, attempt.id)
    result["mastery_changes"] = mastery_changes
    return result


def build_attempt_result(db: Session, user_id: str, attempt_id: str) -> dict[str, Any]:
    attempt = db.scalar(
        select(AssessmentAttempt).where(AssessmentAttempt.id == attempt_id, AssessmentAttempt.user_id == user_id)
    )
    if not attempt:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy kết quả bài làm.", status_code=404)

    questions = db.scalars(
        select(Question).where(Question.assessment_id == attempt.assessment_id).order_by(Question.order_index.asc())
    ).all()
    ans_map = {
        a.question_id: a
        for a in db.scalars(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id)).all()
    }
    chunk_ids = [q.source_chunk_id for q in questions if q.source_chunk_id]
    chunks_map = {
        c.id: c
        for c in db.scalars(select(DocumentChunk).where(DocumentChunk.id.in_(chunk_ids))).all()
    } if chunk_ids else {}
    mat_ids = list({c.material_id for c in chunks_map.values()})
    mats_map = {
        m.id: m.file_name
        for m in db.scalars(select(LearningMaterial).where(LearningMaterial.id.in_(mat_ids))).all()
    } if mat_ids else {}

    q_results = []
    for q in questions:
        ans = ans_map.get(q.id)
        chunk = chunks_map.get(q.source_chunk_id) if q.source_chunk_id else None
        q_results.append({
            "question_id": q.id,
            "order_index": q.order_index,
            "question_text": q.question_text,
            "options": q.options,
            "selected_option": ans.selected_option if ans else None,
            "correct_option": q.correct_option,
            "is_correct": ans.is_correct if ans else False,
            "explanation": q.explanation,
            "citation": {
                "material_id": chunk.material_id if chunk else None,
                "file_name": mats_map.get(chunk.material_id, "Tài liệu môn học") if chunk else "Tài liệu môn học",
                "chunk_id": q.source_chunk_id,
                "page_number": q.source_page,
            },
        })

    return {
        "attempt_id": attempt.id,
        "assessment_id": attempt.assessment_id,
        "status": attempt.status,
        "total_questions": attempt.total_questions,
        "correct_count": attempt.correct_count,
        "score_pct": attempt.score_pct,
        "scaled_score": attempt.scaled_score,
        "topic_breakdown": attempt.topic_breakdown,
        "duration_seconds": attempt.duration_seconds,
        "submitted_at": attempt.submitted_at.isoformat() if attempt.submitted_at else None,
        "question_results": q_results,
    }
