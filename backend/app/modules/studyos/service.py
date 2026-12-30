from __future__ import annotations

import io
import json
import math
import time
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timezone
from typing import Any, Generator

import pymupdf
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.models import (
    ConceptEdge,
    ConceptLesson,
    ConceptNode,
    DocumentChunk,
    ExamDnaProfile,
    Flashcard,
    LearningJournal,
    LearningMaterial,
    MaterialSummary,
    Subject,
    Topic,
    User,
)
from app.core.responses import AppError
from app.infrastructure.llm import lexical_overlap_score, llm_gateway
from app.modules.studyos.fsrs import preview_intervals, schedule_fsrs6


def _require_subject(db: Session, user_id: str, subject_id: str) -> Subject:
    subj = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user_id))
    if not subj:
        raise AppError(code="ERR_SUBJECT_NOT_FOUND", message="Không tìm thấy môn học này.", status_code=404)
    return subj


def _collect_subject_context(db: Session, user_id: str, subject_id: str, limit_chunks: int = 12) -> tuple[str, list[Topic], list[DocumentChunk]]:
    topics = db.scalars(
        select(Topic).where(Topic.subject_id == subject_id, Topic.user_id == user_id).order_by(Topic.order_index)
    ).all()
    chunks = db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.subject_id == subject_id, DocumentChunk.user_id == user_id)
        .order_by(DocumentChunk.chunk_index)
        .limit(limit_chunks)
    ).all()
    summaries = db.scalars(
        select(MaterialSummary)
        .join(LearningMaterial, LearningMaterial.id == MaterialSummary.material_id)
        .where(LearningMaterial.subject_id == subject_id, MaterialSummary.user_id == user_id)
        .limit(4)
    ).all()

    parts: list[str] = []
    for s in summaries:
        parts.append(f"[Tóm tắt tài liệu]: {s.overview[:600]}")
    for c in chunks:
        parts.append(f"[Trang {c.page_start}]: {c.content[:500]}")
    return "\n".join(parts), list(topics), list(chunks)


def record_journal(
    db: Session,
    user_id: str,
    subject_id: str,
    entry_type: str,
    title: str,
    summary: str,
    score_delta: float | None = None,
    meta: dict[str, Any] | None = None,
) -> LearningJournal:
    entry = LearningJournal(
        user_id=user_id,
        subject_id=subject_id,
        entry_type=entry_type,
        title=title,
        summary=summary,
        score_delta=score_delta,
        meta_json=meta or {},
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


# ---------- 1. KNOWLEDGE GRAPH ----------


def serialize_graph(db: Session, user_id: str, subject_id: str) -> dict[str, Any]:
    nodes = db.scalars(
        select(ConceptNode)
        .where(ConceptNode.subject_id == subject_id, ConceptNode.user_id == user_id)
        .order_by(ConceptNode.created_at)
    ).all()
    edges = db.scalars(
        select(ConceptEdge).where(ConceptEdge.subject_id == subject_id, ConceptEdge.user_id == user_id)
    ).all()
    lessons = db.scalars(
        select(ConceptLesson.concept_id).where(ConceptLesson.subject_id == subject_id, ConceptLesson.user_id == user_id)
    ).all()
    lesson_set = set(lessons)

    return {
        "nodes": [
            {
                "id": n.id,
                "title": n.title,
                "summary": n.summary,
                "importance": n.importance,
                "mastery_ema": round(n.mastery_ema, 3),
                "mastery_pct": round(n.mastery_ema * 100, 1),
                "x_pos": n.x_pos,
                "y_pos": n.y_pos,
                "has_lesson": n.id in lesson_set,
            }
            for n in nodes
        ],
        "edges": [
            {
                "id": e.id,
                "source": e.source_node_id,
                "target": e.target_node_id,
                "relation_type": e.relation_type,
            }
            for e in edges
        ],
    }


def build_knowledge_graph(db: Session, user_id: str, subject_id: str, rebuild: bool = False) -> dict[str, Any]:
    subj = _require_subject(db, user_id, subject_id)
    existing = db.scalars(
        select(ConceptNode).where(ConceptNode.subject_id == subject_id, ConceptNode.user_id == user_id)
    ).all()
    if existing and not rebuild:
        return serialize_graph(db, user_id, subject_id)

    if existing and rebuild:
        for e in db.scalars(select(ConceptEdge).where(ConceptEdge.subject_id == subject_id)).all():
            db.delete(e)
        for n in existing:
            db.delete(n)
        db.flush()

    context_text, topics, _chunks = _collect_subject_context(db, user_id, subject_id)

    # Deterministic fallback concepts built from subject topics or curriculum skeleton
    if topics:
        fallback_nodes = [
            {
                "title": t.title,
                "summary": t.description or f"Chủ đề cốt lõi thuộc môn {subj.name}.",
                "importance": "exam_hot" if idx < 2 else "core",
            }
            for idx, t in enumerate(topics[:8])
        ]
    else:
        fallback_nodes = [
            {"title": f"Nền tảng {subj.name}", "summary": "Các khái niệm mở đầu và khung tư duy của môn học.", "importance": "core"},
            {"title": "Mô hình & Nguyên lý cốt lõi", "summary": "Cấu trúc lý thuyết trọng tâm thường xuyên xuất hiện trong bài thi.", "importance": "exam_hot"},
            {"title": "Phương pháp phân tích & Giải bài", "summary": "Quy trình áp dụng công thức và lập luận vào bài tập thực hành.", "importance": "exam_hot"},
            {"title": "Bài tập vận dụng nâng cao", "summary": "Các dạng câu hỏi tổng hợp nhiều chương và bẫy thường gặp.", "importance": "supporting"},
            {"title": "Tổng ôn & Hệ thống hóa", "summary": "Kết nối kiến thức liên chương trước kỳ thi.", "importance": "core"},
        ]

    fallback_edges = [
        {"from_index": i, "to_index": i + 1, "relation_type": "prerequisite"}
        for i in range(len(fallback_nodes) - 1)
    ]
    if len(fallback_nodes) >= 4:
        fallback_edges.append({"from_index": 0, "to_index": 2, "relation_type": "related"})

    fallback_payload = {"nodes": fallback_nodes, "edges": fallback_edges}

    ai_result = llm_gateway.generate_json(
        system_prompt=(
            "Bạn là kiến trúc sư đồ thị tri thức (Knowledge Graph) cho sinh viên đại học. "
            "Hãy trích xuất 5 đến 8 khái niệm quan trọng nhất của môn học cùng các mối quan hệ tiên quyết/liên kết. "
            'Trả về JSON: {"nodes":[{"title":"...","summary":"...","importance":"core|exam_hot|supporting"}], '
            '"edges":[{"from_index":0,"to_index":1,"relation_type":"prerequisite|related|extends"}]}.'
        ),
        user_prompt=f"Môn học: {subj.name}\nNgữ liệu tài liệu:\n{context_text[:3500] or 'Chưa có tài liệu, hãy tạo khung khái niệm chuẩn của môn học này.'}",
        fallback=fallback_payload,
    )

    raw_nodes = ai_result.get("nodes") if isinstance(ai_result, dict) else None
    raw_edges = ai_result.get("edges") if isinstance(ai_result, dict) else None
    if not isinstance(raw_nodes, list) or len(raw_nodes) < 2:
        raw_nodes = fallback_nodes
        raw_edges = fallback_edges

    created_nodes: list[ConceptNode] = []
    total = min(len(raw_nodes), 10)
    for idx, item in enumerate(raw_nodes[:total]):
        angle = (2 * math.pi * idx) / max(total, 1) - math.pi / 2
        radius_x = 34.0 if total > 4 else 28.0
        radius_y = 32.0 if total > 4 else 26.0
        x = round(50.0 + radius_x * math.cos(angle), 1)
        y = round(50.0 + radius_y * math.sin(angle), 1)
        node = ConceptNode(
            user_id=user_id,
            subject_id=subject_id,
            title=str(item.get("title", f"Khái niệm {idx + 1}"))[:190],
            summary=str(item.get("summary", ""))[:600],
            importance=str(item.get("importance", "core")) if item.get("importance") in ("core", "exam_hot", "supporting") else "core",
            mastery_ema=0.35,
            x_pos=x,
            y_pos=y,
        )
        db.add(node)
        created_nodes.append(node)

    db.flush()

    if isinstance(raw_edges, list):
        for edge in raw_edges:
            fi = edge.get("from_index")
            ti = edge.get("to_index")
            if isinstance(fi, int) and isinstance(ti, int) and 0 <= fi < len(created_nodes) and 0 <= ti < len(created_nodes) and fi != ti:
                rel = edge.get("relation_type")
                if rel not in ("prerequisite", "related", "extends"):
                    rel = "prerequisite"
                db.add(
                    ConceptEdge(
                        user_id=user_id,
                        subject_id=subject_id,
                        source_node_id=created_nodes[fi].id,
                        target_node_id=created_nodes[ti].id,
                        relation_type=rel,
                    )
                )

    db.commit()
    return serialize_graph(db, user_id, subject_id)


# ---------- 2. 3-IN-1 CACHED LESSON + MERMAID + 4Q QUIZ ----------


def _sanitize_mermaid(raw: str, concept_title: str) -> str:
    cleaned = (raw or "").strip()
    if cleaned.startswith("```"):
        cleaned = "\n".join(line for line in cleaned.splitlines() if not line.strip().startswith("```")).strip()
    if not cleaned or not any(cleaned.startswith(prefix) for prefix in ("flowchart", "graph", "mindmap", "sequenceDiagram")):
        safe_title = concept_title.replace('"', "'")[:40]
        return (
            "flowchart TD\n"
            f'    A["{safe_title}"] --> B["Khái niệm & Bản chất"]\n'
            '    A --> C["Công thức / Quy trình"]\n'
            '    B --> D["Ứng dụng giải bài thi"]\n'
            '    C --> D'
        )
    return cleaned


def get_or_generate_lesson(db: Session, user_id: str, concept_id: str, force: bool = False) -> dict[str, Any]:
    node = db.scalar(select(ConceptNode).where(ConceptNode.id == concept_id, ConceptNode.user_id == user_id))
    if not node:
        raise AppError(code="ERR_CONCEPT_NOT_FOUND", message="Không tìm thấy khái niệm này.", status_code=404)

    existing = db.scalar(select(ConceptLesson).where(ConceptLesson.concept_id == concept_id))
    if existing and not force:
        return _serialize_lesson(existing, node)

    subj = _require_subject(db, user_id, node.subject_id)
    context_text, _topics, _chunks = _collect_subject_context(db, user_id, node.subject_id, limit_chunks=8)

    fallback_lesson = {
        "summary_md": (
            f"### Tổng quan về {node.title}\n"
            f"{node.summary or 'Đây là khái niệm trọng tâm trong môn ' + subj.name + '.'}\n\n"
            "### Cách học hiệu quả\n"
            "- Nắm rõ định nghĩa cốt lõi và điều kiện áp dụng.\n"
            "- Phân biệt khái niệm này với các khái niệm liên quan trong cùng chương.\n"
            "- Luyện giải ít nhất 2 bài tập mẫu để ghi nhớ quy trình làm bài."
        ),
        "key_points": [
            f"Định nghĩa chuẩn và vai trò của {node.title} trong {subj.name}.",
            "Điều kiện áp dụng và các giả thiết quan trọng cần kiểm tra trước khi giải bài.",
            "Các lỗi sai phổ biến sinh viên hay gặp trong đề thi trắc nghiệm/tự luận.",
        ],
        "mermaid_diagram": _sanitize_mermaid("", node.title),
        "quiz_questions": [
            {
                "id": "q1",
                "question": f"Mục tiêu cốt lõi khi nắm vững '{node.title}' trong môn {subj.name} là gì?",
                "options": {
                    "A": "Hiểu bản chất, điều kiện áp dụng và vận dụng đúng vào bài toán",
                    "B": "Học thuộc lòng máy móc mà không cần hiểu ngữ cảnh",
                    "C": "Bỏ qua các bước kiểm tra giả thiết đầu vào",
                    "D": "Chỉ dùng khi không còn phương pháp nào khác",
                },
                "correct_option": "A",
                "explanation": "Nắm rõ bản chất và điều kiện áp dụng giúp giải chính xác cả câu hỏi lý thuyết lẫn vận dụng.",
            },
            {
                "id": "q2",
                "question": f"Khi gặp bài tập liên quan đến '{node.title}', bước đầu tiên cần làm là gì?",
                "options": {
                    "A": "Đoán đáp án ngay theo cảm tính",
                    "B": "Xác định dữ kiện đề bài và kiểm tra điều kiện áp dụng",
                    "C": "Thay số ngẫu nhiên vào công thức",
                    "D": "Bỏ qua đơn vị và ràng buộc bài toán",
                },
                "correct_option": "B",
                "explanation": "Kiểm tra dữ kiện và điều kiện áp dụng giúp tránh bẫy đề thi.",
            },
            {
                "id": "q3",
                "question": f"Cách tốt nhất để củng cố trí nhớ dài hạn về '{node.title}' là gì?",
                "options": {
                    "A": "Đọc lướt một lần trước giờ thi",
                    "B": "Kết hợp sơ đồ tư duy, tự giải thích lại và ôn lặp lại ngắt quãng (FSRS)",
                    "C": "Chỉ chép lại nguyên văn slide",
                    "D": "Không làm bài tập thực hành",
                },
                "correct_option": "B",
                "explanation": "Active recall kết hợp spaced repetition (FSRS-6) tăng độ bền trí nhớ gấp nhiều lần.",
            },
            {
                "id": "q4",
                "question": f"Dấu hiệu cho thấy bạn đã thực sự làm chủ '{node.title}'?",
                "options": {
                    "A": "Nhìn thấy tên khái niệm cảm thấy quen mắt",
                    "B": "Có thể giải thích bằng lời của mình và giải đúng bài tập biến thể",
                    "C": "Đã tô highlight toàn bộ trang sách",
                    "D": "Đã đọc xong mục lục môn học",
                },
                "correct_option": "B",
                "explanation": "Giải thích lại được và xử lý bài biến thể là tiêu chuẩn mức độ Vận dụng/Phân tích.",
            },
        ],
    }

    ai_data = llm_gateway.generate_json(
        system_prompt=(
            "Bạn là giảng viên đại học thiết kế bài giảng 3-in-1 cho sinh viên Việt Nam. "
            "Trả về JSON với cấu trúc:\n"
            '{"summary_md":"markdown súc tích 3 đoạn","key_points":["ý 1","ý 2","ý 3"],'
            '"mermaid_diagram":"flowchart TD ... (hợp lệ cú pháp Mermaid, label đặt trong dấu ngoặc kép)",'
            '"quiz_questions":[{"id":"q1","question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correct_option":"A","explanation":"..."}]} (đúng 4 câu hỏi).'
        ),
        user_prompt=f"Môn: {subj.name}\nKhái niệm: {node.title}\nMô tả: {node.summary}\nTài liệu tham khảo:\n{context_text[:2800]}",
        fallback=fallback_lesson,
    )

    summary_md = str(ai_data.get("summary_md") or fallback_lesson["summary_md"])
    key_points = ai_data.get("key_points") if isinstance(ai_data.get("key_points"), list) else fallback_lesson["key_points"]
    mermaid = _sanitize_mermaid(str(ai_data.get("mermaid_diagram") or ""), node.title)
    quiz = ai_data.get("quiz_questions") if isinstance(ai_data.get("quiz_questions"), list) and len(ai_data["quiz_questions"]) >= 2 else fallback_lesson["quiz_questions"]

    if existing:
        existing.title = node.title
        existing.summary_md = summary_md
        existing.key_points = key_points
        existing.mermaid_diagram = mermaid
        existing.quiz_questions = quiz[:4]
        lesson = existing
    else:
        lesson = ConceptLesson(
            user_id=user_id,
            subject_id=node.subject_id,
            concept_id=node.id,
            title=node.title,
            summary_md=summary_md,
            key_points=key_points,
            mermaid_diagram=mermaid,
            quiz_questions=quiz[:4],
        )
        db.add(lesson)

    db.commit()
    db.refresh(lesson)
    return _serialize_lesson(lesson, node)


def _serialize_lesson(lesson: ConceptLesson, node: ConceptNode) -> dict[str, Any]:
    return {
        "id": lesson.id,
        "concept_id": lesson.concept_id,
        "title": lesson.title,
        "summary_md": lesson.summary_md,
        "key_points": lesson.key_points,
        "mermaid_diagram": lesson.mermaid_diagram,
        "quiz_questions": lesson.quiz_questions,
        "last_quiz_score_pct": lesson.last_quiz_score_pct,
        "mastery_pct": round(node.mastery_ema * 100, 1),
    }


def submit_lesson_quiz(db: Session, user_id: str, concept_id: str, answers: dict[str, str]) -> dict[str, Any]:
    node = db.scalar(select(ConceptNode).where(ConceptNode.id == concept_id, ConceptNode.user_id == user_id))
    lesson = db.scalar(select(ConceptLesson).where(ConceptLesson.concept_id == concept_id, ConceptLesson.user_id == user_id))
    if not node or not lesson:
        raise AppError(code="ERR_LESSON_NOT_FOUND", message="Chưa có bài giảng cho khái niệm này.", status_code=404)

    questions = lesson.quiz_questions or []
    correct_count = 0
    details = []
    for q in questions:
        qid = str(q.get("id", ""))
        chosen = str(answers.get(qid, "")).upper()
        expected = str(q.get("correct_option", "A")).upper()
        is_ok = chosen == expected
        if is_ok:
            correct_count += 1
        details.append(
            {
                "id": qid,
                "chosen": chosen,
                "correct_option": expected,
                "is_correct": is_ok,
                "explanation": q.get("explanation", ""),
            }
        )

    score_pct = round((correct_count / max(len(questions), 1)) * 100.0, 1)
    prev_mastery = node.mastery_ema
    # EMA update (alpha = 0.45)
    new_mastery = round(0.55 * prev_mastery + 0.45 * (score_pct / 100.0), 3)
    node.mastery_ema = new_mastery
    lesson.last_quiz_score_pct = score_pct
    db.commit()

    delta_pct = round((new_mastery - prev_mastery) * 100.0, 1)
    record_journal(
        db=db,
        user_id=user_id,
        subject_id=node.subject_id,
        entry_type="lesson_done",
        title=f"Hoàn thành Quiz bài giảng: {node.title}",
        summary=f"Đạt {correct_count}/{len(questions)} câu ({score_pct}%). Mức nắm vững cập nhật từ {round(prev_mastery*100,1)}% → {round(new_mastery*100,1)}%.",
        score_delta=delta_pct,
        meta={"concept_id": node.id, "score_pct": score_pct},
    )

    return {
        "score_pct": score_pct,
        "correct_count": correct_count,
        "total_questions": len(questions),
        "new_mastery_pct": round(new_mastery * 100, 1),
        "delta_pct": delta_pct,
        "details": details,
    }


# ---------- 3. EXAM DNA ANALYZER ----------


def extract_text_from_exam_file(file_name: str, content_bytes: bytes) -> str:
    """Extract clean text from an uploaded past exam file (PDF, DOCX, TXT, MD)."""
    if not content_bytes:
        raise AppError("ERR_VALIDATION_FAILED", "Tệp đề thi tải lên đang trống.", status_code=422)
    if len(content_bytes) > 20 * 1024 * 1024:
        raise AppError("ERR_DOC_TOO_LARGE", "Tệp vượt quá giới hạn 20 MB.", status_code=413)

    lower_name = (file_name or "").lower().strip()
    extracted = ""

    if lower_name.endswith(".pdf") or content_bytes.startswith(b"%PDF-"):
        try:
            doc = pymupdf.open(stream=content_bytes, filetype="pdf")
            pages = [(page.get_text("text") or "").strip() for page in doc]
            doc.close()
            extracted = "\n\n".join(p for p in pages if p)
        except Exception as exc:
            raise AppError("ERR_DOC_PARSE_FAILED", f"Không thể đọc tệp PDF này: {exc}", status_code=422)
    elif lower_name.endswith(".docx"):
        try:
            with zipfile.ZipFile(io.BytesIO(content_bytes)) as zf:
                xml_bytes = zf.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            paragraphs: list[str] = []
            for p in root.iter():
                if p.tag.endswith("}p") or p.tag == "p":
                    texts = [t.text for t in p.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text]
                    if texts:
                        paragraphs.append("".join(texts))
            extracted = "\n".join(paragraphs)
        except Exception as exc:
            raise AppError("ERR_DOC_PARSE_FAILED", f"Không thể đọc tệp Word (.docx) này: {exc}", status_code=422)
    elif lower_name.endswith((".txt", ".md", ".csv")):
        try:
            extracted = content_bytes.decode("utf-8")
        except UnicodeDecodeError:
            extracted = content_bytes.decode("latin-1", errors="ignore")
    else:
        raise AppError(
            "ERR_DOC_UNSUPPORTED_TYPE",
            "Định dạng chưa hỗ trợ. Vui lòng tải lên tệp PDF, DOCX hoặc TXT.",
            status_code=415,
        )

    cleaned = extracted.strip()
    if len(cleaned) < 20:
        raise AppError(
            "ERR_DOC_EMPTY_TEXT",
            "Không trích xuất được đủ văn bản từ tệp đề thi (có thể là ảnh scan). Hãy dùng tệp PDF/DOCX dạng văn bản hoặc dán nội dung trực tiếp.",
            status_code=422,
        )
    return cleaned


def analyze_exam_dna(
    db: Session,
    user_id: str,
    subject_id: str,
    source_name: str,
    exam_text: str,
) -> dict[str, Any]:
    subj = _require_subject(db, user_id, subject_id)
    context_text, topics, _chunks = _collect_subject_context(db, user_id, subject_id, limit_chunks=6)
    combined_input = (exam_text or "").strip() or context_text

    fallback_weights = (
        [
            {
                "topic": t.title,
                "question_count": 4 if i < 2 else 2,
                "weight_pct": round(100 / max(len(topics[:5]), 1), 1),
                "difficulty": "Khó" if i == 0 else ("Trung bình" if i < 3 else "Dễ"),
                "priority": "high" if i < 2 else "medium",
            }
            for i, t in enumerate(topics[:5])
        ]
        if topics
        else [
            {"topic": f"Lý thuyết cốt lõi {subj.name}", "question_count": 6, "weight_pct": 35, "difficulty": "Dễ", "priority": "high"},
            {"topic": "Bài tập vận dụng công thức", "question_count": 5, "weight_pct": 30, "difficulty": "Trung bình", "priority": "high"},
            {"topic": "Phân tích tình huống / So sánh", "question_count": 3, "weight_pct": 20, "difficulty": "Khó", "priority": "medium"},
            {"topic": "Câu hỏi bẫy & Ngoại lệ", "question_count": 2, "weight_pct": 15, "difficulty": "Khó", "priority": "medium"},
        ]
    )

    fallback_dna = {
        "topic_weights": fallback_weights,
        "bloom_distribution": {"Nhớ": 20, "Hiểu": 30, "Vận dụng": 35, "Phân tích": 15},
        "question_patterns": [
            "Từ khóa phủ định ('KHÔNG đúng', 'NGOẠI TRỪ') đảo ngược đáp án quen thuộc.",
            "Bẫy đơn vị đo và điều kiện áp dụng công thức khi dữ kiện đầu vào bị thay đổi.",
            "Đánh tráo khái niệm gần nghĩa giữa hai chương liên tiếp.",
        ],
        "study_recommendations": [
            "Dễ ăn điểm nhất: Nắm chắc nhóm Lý thuyết cốt lõi (~35% điểm) trước tiên để giữ sàn an toàn.",
            "Quyết định điểm Giỏi/A: Luyện sâu Bài tập vận dụng & Phân tích tình huống (~50% điểm).",
            "Chia thời gian phòng thi: 15 phút đầu giải nhanh câu Dễ/TB, 20 phút câu Vận dụng, 10 phút kiểm tra bẫy phủ định.",
            "Lộ trình ôn 3 bước: (1) Đọc Tóm tắt + Che từ khóa → (2) Ôn Flashcard FSRS-6 → (3) Làm đề bấm giờ sát ma trận.",
        ],
    }

    ai_dna = llm_gateway.generate_json(
        system_prompt=(
            "Bạn là chuyên gia phân tích khảo thí và chiến lược ôn thi đại học. Viết tiếng Việt đầy đủ dấu, rõ ràng, không bịa nội dung ngoài nguồn. "
            "Nếu đề mẫu không ghi rõ thang điểm từng câu, giả định điểm chia đều và ghi chú rõ. "
            "Trả về JSON đúng cấu trúc 4 phần:\n"
            '{"topic_weights":[{"topic":"Chủ đề/Chương","question_count":5,"weight_pct":30,"difficulty":"Dễ|Trung bình|Khó","priority":"high|medium|low"}],'
            '"bloom_distribution":{"Nhớ":20,"Hiểu":30,"Vận dụng":35,"Phân tích":15},'
            '"question_patterns":["3-5 kiểu gài bẫy thực tế trong đề (phủ định, đơn vị, điều kiện áp dụng...)"],'
            '"study_recommendations":["Chỉ rõ phần dễ ăn điểm nhất","Chỉ rõ phần quyết định điểm giỏi","Cách chia thời gian làm bài tối ưu (phút/phần)","Lộ trình ôn tập 3 bước dựa trên ma trận đề"]}.'
        ),
        user_prompt=f"Môn học: {subj.name}\nNguồn: {source_name}\nNội dung đề mẫu/tài liệu:\n{combined_input[:12000]}",
        fallback=fallback_dna,
    )

    profile = ExamDnaProfile(
        user_id=user_id,
        subject_id=subject_id,
        source_name=source_name.strip() or f"Phân tích Exam DNA — {subj.name}",
        topic_weights=ai_dna.get("topic_weights") if isinstance(ai_dna.get("topic_weights"), list) else fallback_dna["topic_weights"],
        bloom_distribution=ai_dna.get("bloom_distribution") if isinstance(ai_dna.get("bloom_distribution"), dict) else fallback_dna["bloom_distribution"],
        question_patterns=ai_dna.get("question_patterns") if isinstance(ai_dna.get("question_patterns"), list) else fallback_dna["question_patterns"],
        study_recommendations=ai_dna.get("study_recommendations") if isinstance(ai_dna.get("study_recommendations"), list) else fallback_dna["study_recommendations"],
    )
    db.add(profile)
    db.commit()
    db.refresh(profile)

    record_journal(
        db=db,
        user_id=user_id,
        subject_id=subject_id,
        entry_type="exam_dna",
        title=f"Phân tích Exam DNA: {profile.source_name}",
        summary=f"Đã trích xuất {len(profile.topic_weights)} nhóm trọng số đề thi và {len(profile.question_patterns)} dạng bẫy/mẫu câu hỏi trọng tâm.",
        meta={"dna_id": profile.id},
    )

    return _serialize_dna(profile)


def _serialize_dna(p: ExamDnaProfile) -> dict[str, Any]:
    return {
        "id": p.id,
        "source_name": p.source_name,
        "topic_weights": p.topic_weights,
        "bloom_distribution": p.bloom_distribution,
        "question_patterns": p.question_patterns,
        "study_recommendations": p.study_recommendations,
        "created_at": p.created_at.isoformat(),
    }


def list_exam_dna(db: Session, user_id: str, subject_id: str) -> list[dict[str, Any]]:
    _require_subject(db, user_id, subject_id)
    rows = db.scalars(
        select(ExamDnaProfile)
        .where(ExamDnaProfile.subject_id == subject_id, ExamDnaProfile.user_id == user_id)
        .order_by(desc(ExamDnaProfile.created_at))
    ).all()
    return [_serialize_dna(r) for r in rows]


# ---------- 4. FLASHCARDS FSRS-6 ----------


def _serialize_flashcard(card: Flashcard) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    due = card.due_at
    if due.tzinfo is None:
        due = due.replace(tzinfo=timezone.utc)
    return {
        "id": card.id,
        "concept_id": card.concept_id,
        "front": card.front,
        "back": card.back,
        "stability": card.stability,
        "difficulty": card.difficulty,
        "reps": card.reps,
        "lapses": card.lapses,
        "state": card.state,
        "is_due": due <= now,
        "due_at": due.isoformat(),
        "interval_previews": preview_intervals(card.stability, card.difficulty, card.reps, card.lapses),
    }


def list_flashcards(db: Session, user_id: str, subject_id: str) -> dict[str, Any]:
    _require_subject(db, user_id, subject_id)
    cards = db.scalars(
        select(Flashcard)
        .where(Flashcard.subject_id == subject_id, Flashcard.user_id == user_id)
        .order_by(Flashcard.due_at)
    ).all()
    serialized = [_serialize_flashcard(c) for c in cards]
    due_count = sum(1 for c in serialized if c["is_due"])
    return {
        "total": len(serialized),
        "due_count": due_count,
        "cards": serialized,
    }


def generate_flashcards_for_subject(db: Session, user_id: str, subject_id: str, count: int = 5) -> list[dict[str, Any]]:
    subj = _require_subject(db, user_id, subject_id)
    context_text, _topics, _chunks = _collect_subject_context(db, user_id, subject_id, limit_chunks=8)
    nodes = db.scalars(
        select(ConceptNode).where(ConceptNode.subject_id == subject_id, ConceptNode.user_id == user_id).limit(6)
    ).all()

    fallback_cards = (
        [
            {
                "front": f"Giải thích bản chất và điều kiện áp dụng của '{n.title}'?",
                "back": n.summary or f"Khái niệm cốt lõi thuộc môn {subj.name}, cần đối chiếu giả thiết đầu vào trước khi áp dụng.",
            }
            for n in nodes[:count]
        ]
        if nodes
        else [
            {"front": f"Khung kiến thức trọng tâm nhất của môn {subj.name} gồm những phần nào?", "back": "Nền tảng lý thuyết, công thức/mô hình cốt lõi, và bài tập vận dụng phân tích."},
            {"front": f"Nguyên tắc tránh mất điểm khi làm đề thi {subj.name}?", "back": "Đọc kỹ điều kiện biên, kiểm tra đơn vị/giả thiết, và phân biệt các khái niệm dễ gây nhầm lẫn."},
            {"front": "Tại sao FSRS-6 giúp ghi nhớ hiệu quả hơn đọc lại nhiều lần?", "back": "FSRS-6 tính toán độ ổn định trí nhớ (Stability) và nhắc ôn đúng lúc đường cong quên sắp chạm ngưỡng 90%."},
        ]
    )

    ai_cards = llm_gateway.generate_json(
        system_prompt=(
            f"Hãy tạo đúng {count} Flashcard học tập chất lượng cao cho sinh viên đại học (tiếng Việt). "
            'Trả về JSON: {"cards":[{"front":"Câu hỏi ngắn gọn kích thích nhớ lại","back":"Đáp án rõ ràng, súc tích"}]}.'
        ),
        user_prompt=f"Môn học: {subj.name}\nNgữ liệu:\n{context_text[:3000]}",
        fallback={"cards": fallback_cards},
    )

    raw_cards = ai_cards.get("cards") if isinstance(ai_cards, dict) and isinstance(ai_cards.get("cards"), list) else fallback_cards
    created: list[Flashcard] = []
    for item in raw_cards[:count]:
        front = str(item.get("front", "")).strip()
        back = str(item.get("back", "")).strip()
        if not front or not back:
            continue
        c = Flashcard(user_id=user_id, subject_id=subject_id, front=front, back=back)
        db.add(c)
        created.append(c)
    db.commit()
    for c in created:
        db.refresh(c)
    return [_serialize_flashcard(c) for c in created]


def review_flashcard(db: Session, user_id: str, card_id: str, rating: int) -> dict[str, Any]:
    card = db.scalar(select(Flashcard).where(Flashcard.id == card_id, Flashcard.user_id == user_id))
    if not card:
        raise AppError(code="ERR_FLASHCARD_NOT_FOUND", message="Không tìm thấy thẻ flashcard này.", status_code=404)

    res = schedule_fsrs6(card.stability, card.difficulty, card.reps, card.lapses, rating)
    card.stability = res.stability
    card.difficulty = res.difficulty
    card.reps = res.reps
    card.lapses = res.lapses
    card.state = res.state
    card.due_at = res.due_at
    card.last_reviewed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(card)

    if card.reps in (1, 3, 5) or rating == 1:
        rating_label = {1: "Quên", 2: "Khó", 3: "Tốt", 4: "Dễ"}.get(rating, "Tốt")
        record_journal(
            db=db,
            user_id=user_id,
            subject_id=card.subject_id,
            entry_type="flashcard_session",
            title=f"Ôn thẻ FSRS-6 ({rating_label})",
            summary=f"Thẻ: \"{card.front[:80]}\" — Độ bền trí nhớ (S) = {card.stability}, lịch ôn kế tiếp sau {res.interval_days} ngày.",
            meta={"card_id": card.id, "rating": rating},
        )

    return _serialize_flashcard(card)


# ---------- 5. AGENT ORB (DUAL-CHANNEL SSE + HITL PROPOSALS) ----------


def stream_agent_orb(
    db: Session,
    user: User,
    subject_id: str,
    message: str,
    preferred_model: str | None = None,
) -> Generator[str, None, None]:
    subj = _require_subject(db, user.id, subject_id)
    t0 = time.perf_counter()

    def _sse(event: str, data: dict[str, Any]) -> str:
        return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    yield _sse("step", {"stage": "context", "label": f"Đang nạp ngữ cảnh môn {subj.name}"})

    # 1. Hybrid lexical RAG over subject chunks
    chunks = db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.subject_id == subject_id, DocumentChunk.user_id == user.id)
        .limit(40)
    ).all()
    scored_chunks = sorted(
        [(lexical_overlap_score(message, c.content), c) for c in chunks],
        key=lambda x: x[0],
        reverse=True,
    )[:4]
    rag_context = "\n".join(
        f"[Trang {c.page_start}] {c.content[:450]}" for sc, c in scored_chunks if sc > 0 or len(scored_chunks) <= 4
    )
    yield _sse("step", {"stage": "rag_search", "label": f"Đã truy xuất {len(scored_chunks)} đoạn tài liệu liên quan"})

    # 2. Read Auto-Journal & Weak Concepts
    journals = db.scalars(
        select(LearningJournal)
        .where(LearningJournal.subject_id == subject_id, LearningJournal.user_id == user.id)
        .order_by(desc(LearningJournal.created_at))
        .limit(4)
    ).all()
    weak_nodes = db.scalars(
        select(ConceptNode)
        .where(ConceptNode.subject_id == subject_id, ConceptNode.user_id == user.id)
        .order_by(ConceptNode.mastery_ema)
        .limit(3)
    ).all()
    yield _sse("step", {"stage": "journal_lookup", "label": f"Đã đối chiếu {len(journals)} nhật ký học tập & {len(weak_nodes)} khái niệm yếu"})

    journal_text = "\n".join(f"- [{j.entry_type}] {j.title}: {j.summary}" for j in journals) or "Chưa có nhật ký gần đây."
    weak_text = ", ".join(f"{n.title} ({round(n.mastery_ema*100)}%)" for n in weak_nodes) or "Chưa có dữ liệu đồ thị."

    # 3. Build HITL Action Proposal if relevant
    proposal: dict[str, Any] | None = None
    low_msg = message.lower()
    if any(k in low_msg for k in ("flashcard", "thẻ", "ghi nhớ", "ôn nhanh", "fsrs")):
        proposal = {
            "action": "generate_flashcards",
            "title": f"Tạo 5 thẻ Flashcard FSRS-6 cho môn {subj.name}",
            "description": "Tự động sinh 5 thẻ ôn tập ngắt quãng từ tài liệu và các khái niệm trọng tâm của môn này.",
            "payload": {"subject_id": subject_id, "count": 5},
        }
    elif any(k in low_msg for k in ("đồ thị", "graph", "sơ đồ", "khái niệm", "bài giảng")):
        proposal = {
            "action": "build_graph",
            "title": f"Cập nhật Đồ thị Tri thức môn {subj.name}",
            "description": "Trích xuất lại các nút khái niệm và liên kết tiên quyết mới nhất từ tài liệu đã tải lên.",
            "payload": {"subject_id": subject_id, "rebuild": True},
        }
    elif any(k in low_msg for k in ("đề thi", "exam dna", "trọng tâm", "ôn thi", "cấu trúc đề")):
        proposal = {
            "action": "analyze_exam_dna",
            "title": f"Chạy phân tích Exam DNA cho môn {subj.name}",
            "description": "Phân tích trọng số chủ đề, thang Bloom và các dạng câu hỏi hay gặp trong kỳ thi.",
            "payload": {"subject_id": subject_id, "source_name": f"Exam DNA từ Agent Orb — {subj.name}", "exam_text": ""},
        }
    elif weak_nodes:
        proposal = {
            "action": "generate_flashcards",
            "title": f"Tạo 5 Flashcard củng cố '{weak_nodes[0].title}'",
            "description": f"Khái niệm '{weak_nodes[0].title}' hiện đạt {round(weak_nodes[0].mastery_ema*100)}% — tạo bộ thẻ FSRS-6 để ôn ngay.",
            "payload": {"subject_id": subject_id, "count": 5},
        }

    # 4. Synthesize answer via Gemini 3.5/3.8 Flash
    fallback_answer = (
        f"### Phân tích từ Agent Orb — {subj.name}\n"
        f"Tôi đã rà soát tài liệu môn **{subj.name}** và nhật ký học tập của bạn:\n"
        f"- **Khái niệm cần ưu tiên:** {weak_text}\n"
        f"- **Gợi ý hành động tiếp theo:** Bạn nên mở bài giảng 3-in-1 kèm sơ đồ Mermaid và làm nhanh 4 câu Quiz, sau đó ôn bộ thẻ FSRS-6 để nâng điểm nắm vững."
    )

    answer_text, used_model = llm_gateway.generate_text(
        system_prompt=(
            "Bạn là người bạn đồng hành học tập cá nhân hóa trong LearnMate AI, nói chuyện tự nhiên, gần gũi, khích lệ và rõ ràng như một trợ giảng/bạn học giỏi ở đại học. "
            "Tuyệt đối tránh văn phong khô khan, máy móc hoặc nhắc đến thuật ngữ kỹ thuật như RAG, chunk, embedding, prompt, vector. "
            "Trả lời có cấu trúc dễ quét mắt (ý chính ngắn gọn, in đậm từ khóa quan trọng, ví dụ dễ hiểu). "
            "Mọi công thức toán học, thống kê, kinh tế lượng, vật lý hay ký hiệu biến số PHẢI viết bằng LaTeX chuẩn: công thức trong dòng đặt trong $...$, công thức độc lập đặt trong $$...$$. "
            "Bám sát tài liệu môn học nếu có; nếu câu hỏi mở rộng ngoài tài liệu, hãy giải thích rõ ràng và tự nhiên."
        ),
        user_prompt=(
            f"Môn học: {subj.name}\n"
            f"Khái niệm yếu hiện tại: {weak_text}\n"
            f"Nhật ký học tập gần đây:\n{journal_text}\n\n"
            f"Đoạn tài liệu liên quan:\n{rag_context or 'Chưa có tài liệu tải lên.'}\n\n"
            f"Câu hỏi của sinh viên: {message}"
        ),
        fallback=fallback_answer,
        preferred_model=preferred_model,
    )

    chunk_size = 48
    for idx in range(0, len(answer_text), chunk_size):
        yield _sse("token", {"chunk": answer_text[idx : idx + chunk_size]})

    if proposal:
        yield _sse("proposal", proposal)

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    yield _sse(
        "done",
        {
            "model": used_model,
            "response_time_ms": elapsed_ms,
            "has_proposal": proposal is not None,
        },
    )


def apply_hitl_proposal(db: Session, user_id: str, action: str, payload: dict[str, Any]) -> dict[str, Any]:
    subject_id = str(payload.get("subject_id", ""))
    _require_subject(db, user_id, subject_id)

    if action == "generate_flashcards":
        cards = generate_flashcards_for_subject(db, user_id, subject_id, count=int(payload.get("count", 5)))
        return {"action": action, "message": f"Đã tạo thành công {len(cards)} thẻ Flashcard FSRS-6.", "count": len(cards)}
    if action == "build_graph":
        graph = build_knowledge_graph(db, user_id, subject_id, rebuild=bool(payload.get("rebuild", True)))
        return {"action": action, "message": f"Đã cập nhật Đồ thị Tri thức ({len(graph['nodes'])} khái niệm).", "nodes_count": len(graph["nodes"])}
    if action == "analyze_exam_dna":
        dna = analyze_exam_dna(db, user_id, subject_id, str(payload.get("source_name", "Exam DNA")), str(payload.get("exam_text", "")))
        return {"action": action, "message": f"Đã hoàn tất phân tích Exam DNA: {dna['source_name']}.", "dna_id": dna["id"]}
    raise AppError(code="ERR_UNKNOWN_PROPOSAL", message="Hành động đề xuất không được hỗ trợ.", status_code=400)
