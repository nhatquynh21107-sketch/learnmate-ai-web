import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from cryptography.fernet import Fernet
from fastapi import Depends, Header
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.models import LearnerProfile, User
from app.core.responses import AppError


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, expected = stored_hash.split("$", 1)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return hmac.compare_digest(dk.hex(), expected)


def create_access_token(user_id: str, email: str) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "aud": "authenticated",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=7)).timestamp()),
    }
    return jwt.encode(payload, settings.app_secret_key, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    settings = get_settings()
    secrets_to_try = [s for s in [settings.supabase_jwt_secret, settings.app_secret_key] if s]
    last_err = None
    for secret in secrets_to_try:
        try:
            return jwt.decode(token, secret, algorithms=["HS256"], options={"verify_aud": False})
        except jwt.PyJWTError as exc:
            last_err = exc
    raise AppError(
        code="ERR_AUTH_UNAUTHORIZED",
        message="Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.",
        status_code=401,
        details={"reason": str(last_err) if last_err else "invalid_token"},
    )


def get_current_user(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise AppError(
            code="ERR_AUTH_UNAUTHORIZED",
            message="Vui lòng đăng nhập để tiếp tục.",
            status_code=401,
        )
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_access_token(token)
    user_id = payload.get("sub")
    email = payload.get("email") or f"{user_id}@learnmate.local"
    if not user_id:
        raise AppError("ERR_AUTH_UNAUTHORIZED", "Token không hợp lệ.", status_code=401)

    user = db.get(User, user_id)
    if not user:
        # Auto-provision local user mirror when authenticated via Supabase Auth JWT
        user = User(id=user_id, email=email, full_name=payload.get("user_metadata", {}).get("full_name") or email.split("@")[0])
        db.add(user)
        db.add(LearnerProfile(user_id=user_id, missing_fields=["major", "academic_year", "weekly_availability"]))
        db.commit()
        db.refresh(user)
    return user


def encrypt_secret(plaintext: str) -> str:
    settings = get_settings()
    key = settings.integration_encryption_key
    if not key:
        key = Fernet.generate_key().decode()
    return Fernet(key.encode()).encrypt(plaintext.encode()).decode()


def decrypt_secret(ciphertext: str) -> str:
    settings = get_settings()
    if not settings.integration_encryption_key:
        raise AppError("ERR_INTEGRATION_CONFIG", "Chưa cấu hình khóa mã hóa tích hợp.", status_code=500)
    return Fernet(settings.integration_encryption_key.encode()).decrypt(ciphertext.encode()).decode()
