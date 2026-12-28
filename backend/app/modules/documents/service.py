import hashlib
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pymupdf
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.models import (
    DocumentChunk,
    LearnerMastery,
    LearningActivity,
    LearningMaterial,
    MaterialSummary,
    Subject,
    Topic,
    new_uuid,
)
from app.core.responses import AppError
from app.infrastructure.llm import cosine_similarity, lexical_overlap_score, llm_gateway


def sanitize_filename(name: str) -> str:
    base = os.path.basename(name or "document.pdf")
    cleaned = re.sub(r"[^0-9a-zA-ZÀ-ỹ._ -]", "_", base).strip()
    return cleaned or "document.pdf"


def chunk_pages(pages: list[tuple[int, str]], target_chars: int = 1800, overlap_chars: int = 260) -> list[dict[str, Any]]:
    chunks: list[dict[str, Any]] = []
    buffer = ""
    start_page = 1
    end_page = 1
    idx = 0

    for page_num, text in pages:
        cleaned = " ".join(text.split())
        if not cleaned:
            continue
        if not buffer:
            start_page = page_num
        end_page = page_num
        buffer = f"{buffer}\n{cleaned}".strip() if buffer else cleaned

        while len(buffer) >= target_chars:
            cut = buffer.rfind(". ", 0, target_chars)
            if cut < target_chars // 2:
                cut = target_chars
            else:
                cut += 1
            piece = buffer[:cut].strip()
            if piece:
                chunks.append({
                    "chunk_index": idx,
                    "page_start": start_page,
                    "page_end": end_page,
                    "content": piece,
                    "token_count": max(1, len(piece) // 4),
                    "content_hash": hashlib.sha256(piece.encode("utf-8")).hexdigest(),
                })
                idx += 1
            buffer = buffer[max(0, cut - overlap_chars) :].strip()
            start_page = page_num

    if buffer:
        chunks.append({
            "chunk_index": idx,
            "page_start": start_page,
            "page_end": end_page,
            "content": buffer,
            "token_count": max(1, len(buffer) // 4),
            "content_hash": hashlib.sha256(buffer.encode("utf-8")).hexdigest(),
        })
    return chunks


def upload_and_process_pdf(
    db: Session,
    user_id: str,
    subject_id: str,
    file_name: str,
    content_bytes: bytes,
    mime_type: str,
) -> LearningMaterial:
    settings = get_settings()
    subject = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user_id))
    if not subject:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)

    if len(content_bytes) == 0:
        raise AppError("ERR_VALIDATION_FAILED", "Tệp tải lên đang trống.", status_code=422)
    if len(content_bytes) > settings.max_upload_bytes:
        raise AppError(
            "ERR_DOC_TOO_LARGE",
            "Tệp vượt quá giới hạn 20 MB. Hãy thử chia nhỏ theo từng chương rồi tải lên.",
            status_code=413,
        )
    if not content_bytes.startswith(b"%PDF-"):
        raise AppError(
            "ERR_DOC_UNSUPPORTED_TYPE",
            "Định dạng tệp chưa được hỗ trợ. Vui lòng chọn tệp PDF văn bản hợp lệ.",
            status_code=415,
        )

    safe_name = sanitize_filename(file_name)
    file_sha = hashlib.sha256(content_bytes).hexdigest()
    material_id = new_uuid()
    rel_storage_path = f"{user_id}/{subject_id}/{material_id}.pdf"

    # Save raw file to local storage (or Supabase Storage in prod)
    storage_root = Path(settings.local_storage_dir)
    full_path = storage_root / rel_storage_path
    full_path.parent.mkdir(parents=True, exist_ok=True)
    full_path.write_bytes(content_bytes)

    material = LearningMaterial(
        id=material_id,
        user_id=user_id,
        subject_id=subject_id,
        file_name=safe_name,
        mime_type=mime_type or "application/pdf",
        file_size_bytes=len(content_bytes),
        storage_path=rel_storage_path,
        file_sha256=file_sha,
        processing_status="extracting",
        processing_progress=15,
    )
    db.add(material)
    db.commit()

    try:
        doc = pymupdf.open(stream=content_bytes, filetype="pdf")
        page_count = len(doc)
        if page_count > settings.max_pdf_pages:
            material.processing_status = "failed"
            material.error_code = "ERR_DOC_TOO_LARGE"
            material.error_message = "Tài liệu vượt quá giới hạn 100 trang."
            db.commit()
            raise AppError("ERR_DOC_TOO_LARGE", material.error_message, status_code=413)

        pages: list[tuple[int, str]] = []
        total_chars = 0
        for i in range(page_count):
            txt = doc[i].get_text("text") or ""
            total_chars += len(txt.strip())
            pages.append((i + 1, txt))
        doc.close()

        material.page_count = page_count
        avg_chars = total_chars / max(1, page_count)
        if avg_chars < 30:
            material.processing_status = "failed"
            material.error_code = "ERR_DOC_SCAN_UNSUPPORTED"
            material.error_message = (
                "Tệp PDF này là bản quét dạng ảnh nên hiện chưa đọc được chữ. "
                "Hãy thử tải bản PDF văn bản gốc."
            )
            db.commit()
            raise AppError("ERR_DOC_SCAN_UNSUPPORTED", material.error_message, status_code=422)

        material.processing_status = "chunking"
        material.processing_progress = 40
        db.commit()

        raw_chunks = chunk_pages(pages)
        embeddings = llm_gateway.embed_texts([c["content"] for c in raw_chunks])

        material.processing_status = "embedding"
        material.processing_progress = 65
        db.commit()

        temp_chunks_for_summary = []
        chunk_rows: list[DocumentChunk] = []
        for c, emb in zip(raw_chunks, embeddings):
            cid = new_uuid()
            row = DocumentChunk(
                id=cid,
                material_id=material.id,
                user_id=user_id,
                subject_id=subject_id,
                chunk_index=c["chunk_index"],
                page_start=c["page_start"],
                page_end=c["page_end"],
                section_title=f"{safe_name.rsplit('.', 1)[0]} (Trang {c['page_start']})",
                content=c["content"],
                token_count=c["token_count"],
                content_hash=c["content_hash"],
                embedding=emb,
                chunk_meta={"file_name": safe_name},
            )
            chunk_rows.append(row)
            temp_chunks_for_summary.append({
                "id": cid,
                "page_start": c["page_start"],
                "page_end": c["page_end"],
                "section_title": row.section_title,
                "content": c["content"],
            })

        material.processing_status = "summarizing"
        material.processing_progress = 85
        db.commit()

        summary_data = llm_gateway.summarize_document(safe_name, temp_chunks_for_summary)

        # Create topics from summary
        existing_topic_count = len(
            db.scalars(select(Topic).where(Topic.subject_id == subject_id, Topic.user_id == user_id)).all()
        )
        created_topics: list[Topic] = []
        raw_topics = summary_data.get("topics") or [{"title": safe_name.rsplit(".", 1)[0], "description": ""}]
        for offset, t in enumerate(raw_topics[:5]):
            topic = Topic(
                user_id=user_id,
                subject_id=subject_id,
                title=str(t.get("title") or f"Chủ đề {existing_topic_count + offset + 1}")[:250],
                description=str(t.get("description") or "")[:500],
                order_index=existing_topic_count + offset,
                source_material_id=material.id,
            )
            db.add(topic)
            created_topics.append(topic)
        db.flush()

        for topic in created_topics:
            db.add(LearnerMastery(user_id=user_id, subject_id=subject_id, topic_id=topic.id))

        # Distribute chunks across created topics evenly
        for idx, row in enumerate(chunk_rows):
            if created_topics:
                t_idx = min(len(created_topics) - 1, idx * len(created_topics) // max(1, len(chunk_rows)))
                row.topic_id = created_topics[t_idx].id
                row.section_title = created_topics[t_idx].title
            db.add(row)

        db.add(
            MaterialSummary(
                material_id=material.id,
                user_id=user_id,
                overview=str(summary_data.get("overview") or f"Tóm tắt tài liệu {safe_name}"),
                structured_sections=summary_data.get("structured_sections") or [],
                key_terms=summary_data.get("key_terms") or [],
            )
        )

        material.processing_status = "ready"
        material.processing_progress = 100
        material.processed_at = datetime.now(timezone.utc)

        db.add(
            LearningActivity(
                user_id=user_id,
                subject_id=subject_id,
                activity_type="material_uploaded",
                reference_id=material.id,
                payload={"file_name": safe_name, "page_count": page_count, "chunk_count": len(chunk_rows)},
            )
        )
        db.commit()
        db.refresh(material)
        return material
    except AppError:
        raise
    except Exception as exc:
        material.processing_status = "failed"
        material.error_code = "ERR_DOC_PROCESSING_FAILED"
        material.error_message = "Không thể xử lý tài liệu này. Vui lòng thử lại."
        db.commit()
        raise AppError("ERR_DOC_PROCESSING_FAILED", material.error_message, status_code=500, retryable=True, details={"detail": str(exc)})


def retrieve_chunks(
    db: Session,
    user_id: str,
    subject_id: str,
    query: str,
    top_k: int = 5,
    material_ids: list[str] | None = None,
    topic_id: str | None = None,
    min_score: float = 0.25,
) -> list[dict[str, Any]]:
    stmt = select(DocumentChunk).where(
        DocumentChunk.user_id == user_id,
        DocumentChunk.subject_id == subject_id,
    )
    if material_ids:
        stmt = stmt.where(DocumentChunk.material_id.in_(material_ids))
    if topic_id:
        stmt = stmt.where(DocumentChunk.topic_id == topic_id)
    chunks = db.scalars(stmt).all()
    if not chunks:
        return []

    materials_map = {
        m.id: m.file_name
        for m in db.scalars(select(LearningMaterial).where(LearningMaterial.user_id == user_id, LearningMaterial.subject_id == subject_id)).all()
    }
    query_emb = llm_gateway.embed_texts([query])[0]

    scored: list[tuple[float, DocumentChunk]] = []
    for c in chunks:
        vec_sim = cosine_similarity(query_emb, c.embedding)
        lex_sim = lexical_overlap_score(query, c.content)
        combined = max(vec_sim, 0.55 * vec_sim + 0.45 * lex_sim) if len(query_emb) == len(c.embedding or []) else lex_sim
        if combined >= min_score:
            scored.append((combined, c))

    scored.sort(key=lambda item: item[0], reverse=True)
    results = []
    for score, c in scored[:top_k]:
        results.append({
            "id": c.id,
            "material_id": c.material_id,
            "file_name": materials_map.get(c.material_id, "document.pdf"),
            "topic_id": c.topic_id,
            "page_start": c.page_start,
            "page_end": c.page_end,
            "section_title": c.section_title,
            "content": c.content,
            "score": round(score, 4),
        })
    return results
