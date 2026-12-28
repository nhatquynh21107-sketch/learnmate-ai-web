from pathlib import Path

from fastapi import APIRouter, Depends, File, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.models import DocumentChunk, LearningMaterial, MaterialSummary, Topic, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.documents.service import upload_and_process_pdf

router = APIRouter(tags=["documents"])


def _serialize_material(m: LearningMaterial) -> dict:
    return {
        "id": m.id,
        "subject_id": m.subject_id,
        "file_name": m.file_name,
        "mime_type": m.mime_type,
        "file_size_bytes": m.file_size_bytes,
        "page_count": m.page_count,
        "processing_status": m.processing_status,
        "processing_progress": m.processing_progress,
        "error_code": m.error_code,
        "error_message": m.error_message,
        "processed_at": m.processed_at.isoformat() if m.processed_at else None,
        "created_at": m.created_at.isoformat() if m.created_at else None,
    }


@router.post("/subjects/{subject_id}/materials", status_code=201)
async def upload_material(
    subject_id: str,
    request: Request,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    content = await file.read()
    material = upload_and_process_pdf(
        db=db,
        user_id=user.id,
        subject_id=subject_id,
        file_name=file.filename or "document.pdf",
        content_bytes=content,
        mime_type=file.content_type or "application/pdf",
    )
    return ok(_serialize_material(material), request.state.request_id)


@router.get("/subjects/{subject_id}/materials")
def list_materials(
    subject_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(LearningMaterial)
        .where(LearningMaterial.user_id == user.id, LearningMaterial.subject_id == subject_id)
        .order_by(LearningMaterial.created_at.desc())
    ).all()
    return ok([_serialize_material(m) for m in rows], request.state.request_id)


@router.get("/materials/{material_id}")
def get_material_detail(
    material_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.scalar(select(LearningMaterial).where(LearningMaterial.id == material_id, LearningMaterial.user_id == user.id))
    if not m:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy tài liệu.", status_code=404)
    summary = db.scalar(select(MaterialSummary).where(MaterialSummary.material_id == m.id, MaterialSummary.user_id == user.id))
    topics = db.scalars(select(Topic).where(Topic.source_material_id == m.id, Topic.user_id == user.id)).all()
    chunks = db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.material_id == m.id, DocumentChunk.user_id == user.id)
        .order_by(DocumentChunk.chunk_index.asc())
    ).all()
    return ok(
        {
            **_serialize_material(m),
            "summary": {
                "overview": summary.overview,
                "structured_sections": summary.structured_sections,
                "key_terms": summary.key_terms,
            }
            if summary
            else None,
            "topics": [{"id": t.id, "title": t.title, "description": t.description} for t in topics],
            "chunks_preview": [
                {
                    "id": c.id,
                    "page_start": c.page_start,
                    "page_end": c.page_end,
                    "section_title": c.section_title,
                    "excerpt": c.content[:260],
                }
                for c in chunks[:12]
            ],
        },
        request.state.request_id,
    )


@router.get("/materials/{material_id}/status")
def get_material_status(
    material_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.scalar(select(LearningMaterial).where(LearningMaterial.id == material_id, LearningMaterial.user_id == user.id))
    if not m:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy tài liệu.", status_code=404)
    return ok(
        {
            "id": m.id,
            "processing_status": m.processing_status,
            "processing_progress": m.processing_progress,
            "error_code": m.error_code,
            "error_message": m.error_message,
        },
        request.state.request_id,
    )


@router.delete("/materials/{material_id}")
def delete_material(
    material_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.scalar(select(LearningMaterial).where(LearningMaterial.id == material_id, LearningMaterial.user_id == user.id))
    if not m:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy tài liệu.", status_code=404)
    settings = get_settings()
    file_path = Path(settings.local_storage_dir) / m.storage_path
    if file_path.exists():
        file_path.unlink()
    db.delete(m)
    db.commit()
    return ok({"deleted": True, "id": material_id}, request.state.request_id)
