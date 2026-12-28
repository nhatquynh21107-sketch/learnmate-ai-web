from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.models import IntegrationConnection, SyncLog, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user

router = APIRouter(tags=["integrations"])


@router.get("/integrations")
def list_integrations(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    conns = db.scalars(select(IntegrationConnection).where(IntegrationConnection.user_id == user.id)).all()
    logs = db.scalars(
        select(SyncLog).where(SyncLog.user_id == user.id).order_by(SyncLog.created_at.desc()).limit(10)
    ).all()
    return ok(
        {
            "google_calendar_enabled": settings.feature_google_calendar_enabled,
            "ics_export_enabled": True,
            "connections": [
                {
                    "id": c.id,
                    "provider": c.provider,
                    "status": c.status,
                    "account_email": c.provider_account_email,
                    "granted_scopes": c.granted_scopes,
                    "last_synced_at": c.last_synced_at.isoformat() if c.last_synced_at else None,
                }
                for c in conns
            ],
            "sync_logs": [
                {
                    "id": lg.id,
                    "status": lg.status,
                    "events_created": lg.events_created,
                    "events_failed": lg.events_failed,
                    "created_at": lg.created_at.isoformat(),
                }
                for lg in logs
            ],
        },
        request.state.request_id,
    )


@router.post("/integrations/google/authorize")
def authorize_google_calendar(request: Request, user: User = Depends(get_current_user)):
    settings = get_settings()
    if not settings.feature_google_calendar_enabled or not settings.google_oauth_client_id:
        raise AppError(
            "ERR_INTEGRATION_DISABLED",
            "Đồng bộ Google Calendar trực tiếp chưa được bật trên máy chủ. Bạn có thể dùng nút Tải tệp lịch (.ics).",
            status_code=503,
        )
    auth_url = (
        "https://accounts.google.com/o/oauth2/v2/auth"
        f"?client_id={settings.google_oauth_client_id}"
        f"&redirect_uri={settings.google_oauth_redirect_uri}"
        "&response_type=code"
        "&scope=https://www.googleapis.com/auth/calendar.events"
        "&access_type=offline&prompt=consent"
    )
    return ok({"authorization_url": auth_url}, request.state.request_id)
