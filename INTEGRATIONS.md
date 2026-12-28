# INTEGRATIONS.md — Đặc tả Tích hợp Dịch vụ Ngoài

## 1. Google Gemini API (LLM & Embeddings)
- **SDK:** `google-genai` (chỉ gọi từ `backend/app/infrastructure/llm.py`).
- **Model chính:** `gemini-2.5-flash` (tóm tắt, sinh MCQ JSON có cấu trúc, AI Tutor, lập luận Orchestrator).
- **Model Embedding:** `gemini-embedding-001` với `output_dimensionality = 768` (tối ưu dung lượng Supabase Free 500 MB).
- **Fallback phát triển cục bộ:** Khi chưa cấu hình `GEMINI_API_KEY`, backend tự động chạy chế độ **Local Fallback** (trích xuất từ khóa/tóm tắt nội bộ + tạo câu hỏi mẫu từ văn bản thực tế + truy xuất theo độ tương đồng từ vựng) để lập trình viên và CI kiểm thử mượt mà không tốn quota.

## 2. Supabase (Auth, PostgreSQL + pgvector, Storage)
- **Auth:** Supabase Auth (Email/Password) cấp JWT; Backend verify bằng `SUPABASE_JWT_SECRET`. Trong môi trường local development chưa gắn Supabase, backend cung cấp endpoint đăng ký/đăng nhập cục bộ dùng JWT HS256 để test end-to-end ngay lập tức.
- **Database:** PostgreSQL 15/16 + `pgvector` (`backend/migrations/001_initial_schema.sql`). Local fallback dùng SQLite (`learnmate_dev.db`).
- **Storage:** Private Bucket `learning-materials` (đường dẫn `{user_id}/{subject_id}/{material_id}.pdf`). Local fallback lưu trong `backend/storage_local/`.

## 3. Lịch học ngoài (`.ics` Export & Conditional Google Calendar OAuth)
- **Luôn sẵn sàng trong MVP:** Endpoint `GET /api/v1/plans/{plan_id}/export.ics` tạo tệp `.ics` chuẩn RFC 5545 để người dùng nhập 1-click vào Google Calendar, Apple Calendar hoặc Outlook.
- **Conditional Google Calendar API v3 (`FEATURE_GOOGLE_CALENDAR_ENABLED=true`):**
  - Scope tối thiểu: `https://www.googleapis.com/auth/calendar.events`.
  - Refresh/Access Token mã hóa bằng Fernet (`INTEGRATION_ENCRYPTION_KEY`) trước khi lưu bảng `integration_connections`.
  - Mọi lượt đồng bộ yêu cầu xác nhận từ người dùng và ghi vết đầy đủ vào bảng `sync_logs`.
