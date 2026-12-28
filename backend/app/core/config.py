from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    app_secret_key: str = "dev-local-secret-change-in-production-64chars-learnmate-ai-2026"
    database_url: str = "sqlite:///./learnmate_dev.db"
    allowed_origins: str = "http://localhost:3000"

    gemini_api_key: str = ""
    gemini_model_primary: str = "gemini-3.5-flash-lite"
    gemini_model_fallbacks: str = "gemini-2.5-flash-lite,gemini-flash-latest,gemini-2.5-flash"
    gemini_embedding_model: str = "gemini-embedding-001"

    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""
    supabase_storage_bucket: str = "learning-materials"

    integration_encryption_key: str = ""

    feature_ocr_enabled: bool = False
    feature_docx_pptx_enabled: bool = False
    feature_google_calendar_enabled: bool = False
    google_oauth_client_id: str = ""
    google_oauth_client_secret: str = ""
    google_oauth_redirect_uri: str = "http://localhost:8000/api/v1/integrations/google/callback"

    max_upload_bytes: int = 20 * 1024 * 1024
    max_pdf_pages: int = 100
    local_storage_dir: str = "./storage_local"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
