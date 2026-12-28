from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import Subject, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.analytics.service import get_subject_analytics

router = APIRouter(tags=["analytics"])


@router.get("/subjects/{subject_id}/dashboard")
def subject_dashboard(
    subject_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user.id))
    if not subj:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)
    return ok(get_subject_analytics(db, user.id, subject_id), request.state.request_id)


@router.get("/subjects/{subject_id}/analytics")
def subject_analytics(
    subject_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user.id))
    if not subj:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)
    return ok(get_subject_analytics(db, user.id, subject_id), request.state.request_id)
