from datetime import datetime, timezone
from typing import Any
from uuid import uuid4


class AppError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        retryable: bool = False,
        details: dict[str, Any] | None = None,
    ):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.retryable = retryable
        self.details = details or {}


def ok(data: Any, request_id: str | None = None) -> dict[str, Any]:
    return {
        "success": True,
        "data": data,
        "meta": {
            "request_id": request_id or f"req_{uuid4().hex[:10]}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    }


def err_payload(err: AppError, request_id: str | None = None) -> dict[str, Any]:
    return {
        "success": False,
        "error": {
            "code": err.code,
            "message": err.message,
            "retryable": err.retryable,
            "details": err.details,
        },
        "meta": {
            "request_id": request_id or f"req_{uuid4().hex[:10]}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    }
