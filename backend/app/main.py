from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import get_settings
from app.core.database import SessionLocal, init_db
from app.core.responses import AppError, err_payload, ok
from app.infrastructure.llm import llm_gateway
from app.modules.analytics.router import router as analytics_router
from app.modules.assessments.router import router as assessments_router
from app.modules.documents.router import router as documents_router
from app.modules.integrations.router import router as integrations_router
from app.modules.orchestrator.router import router as orchestrator_router
from app.modules.planner.router import router as planner_router
from app.modules.profiles.router import router as profiles_router
from app.modules.studyos.router import router as studyos_router
from app.modules.tutor.router import router as tutor_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="LearnMate AI API",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_origin_regex=r"https://.*\.vercel\.app",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def attach_request_id(request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or f"req_{uuid4().hex[:10]}"
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError):
        req_id = getattr(request.state, "request_id", None)
        return JSONResponse(status_code=exc.status_code, content=err_payload(exc, req_id))

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception):
        import logging
        logging.getLogger("learnmate").exception("Unhandled server error: %s", exc)
        req_id = getattr(request.state, "request_id", None)
        err = AppError(
            code="ERR_INTERNAL_SERVER",
            message="Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau.",
            status_code=500,
            retryable=True,
        )
        headers = {}
        origin = request.headers.get("origin")
        if origin and (origin in settings.cors_origins or "*" in settings.cors_origins):
            headers["Access-Control-Allow-Origin"] = origin
            headers["Access-Control-Allow-Credentials"] = "true"
        return JSONResponse(status_code=500, content=err_payload(err, req_id), headers=headers)

    @app.get("/api/v1/health")
    def health(request: Request):
        db_status = "connected"
        try:
            with SessionLocal() as db:
                db.execute(text("SELECT 1"))
        except Exception:
            db_status = "error"
        return ok(
            {
                "status": "ok" if db_status == "connected" else "degraded",
                "database": db_status,
                "gemini_configured": llm_gateway.has_gemini,
                "environment": settings.app_env,
            },
            request.state.request_id,
        )

    prefix = "/api/v1"
    app.include_router(profiles_router, prefix=prefix)
    app.include_router(documents_router, prefix=prefix)
    app.include_router(assessments_router, prefix=prefix)
    app.include_router(analytics_router, prefix=prefix)
    app.include_router(planner_router, prefix=prefix)
    app.include_router(tutor_router, prefix=prefix)
    app.include_router(orchestrator_router, prefix=prefix)
    app.include_router(integrations_router, prefix=prefix)
    app.include_router(studyos_router, prefix=prefix)

    return app


app = create_app()
