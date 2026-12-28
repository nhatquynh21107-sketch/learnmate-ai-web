# LearnMate AI — Personalized Learning & Orchestration Platform

Nền tảng học tập cá nhân hóa ứng dụng AI dành cho sinh viên đại học: kết nối **Hồ sơ môn học**, **Tóm tắt tài liệu PDF**, **Kiểm tra theo chủ đề**, **Gia sư AI kèm số trang đối chiếu**, **Phân tích mức độ nắm vững** và **Kế hoạch ôn tập thích ứng** trong cùng một không gian làm việc thống nhất.

---

## Cấu trúc Dự án

```text
learning-ecosystem/
├── README.md                  # Tổng quan & hướng dẫn chạy nhanh
├── SPEC.md                    # Đặc tả sản phẩm, phạm vi MVP/Phase 2 & business logic
├── AGENTS.md                  # Quy tắc bắt buộc cho AI coding agent & team M1–M5
├── AGENT_SPEC.md              # Đặc tả Central Learning Orchestrator
├── ARCHITECTURE.md            # Kiến trúc Modular Monolith & luồng dữ liệu
├── TECH_STACK.md              # Công nghệ, phân tầng Gemini & giới hạn hạ tầng
├── DATABASE.md                # Thiết kế schema 21 bảng PostgreSQL + pgvector
├── CONTRACTS.md               # Chuẩn REST API, Python Service & Domain Events
├── INTEGRATIONS.md            # Gemini API, Supabase, .ics & Google Calendar OAuth
├── GUARDRAILS.md              # Bảo mật, an toàn AI & xử lý lỗi chuẩn hóa
├── TASKS.md                   # Phân công nhóm M1–M5 & lịch trình 14 ngày MVP
├── TESTING.md                 # Chiến lược kiểm thử & bộ test bắt buộc
├── DEPLOYMENT.md              # Hướng dẫn từ A–Z cài API & deploy lên web public
├── docs/                      # USER_FLOWS, SCREEN_SPEC (Geologica + UX Writing), ERD, API_REFERENCE, DECISIONS
├── contracts/                 # 6 JSON Schemas + openapi.yaml
├── backend/                   # FastAPI Modular Monolith (Python)
├── frontend/                  # Next.js 15 App Router + TypeScript + Tailwind (Geologica)
└── tests/                     # Bộ kiểm thử tự động pytest (Unit + Integration + Safety + E2E)
```

---

## Khởi chạy nhanh trên máy (2 bước)

```bash
# 1. Backend (Terminal 1)
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example .env
uvicorn app.main:app --reload --port 8000

# 2. Frontend (Terminal 2)
cd frontend && npm install
echo "NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1" > .env.local
npm run dev
```

Mở trình duyệt tại **`http://localhost:3000`**.

---

## Chạy Kiểm thử Tự động

```bash
backend/.venv/bin/pytest tests/ -v
```

Xem hướng dẫn chi tiết cách lấy **Gemini API Key**, tạo **Supabase**, deploy **Render + Vercel** và kịch bản báo cáo giảng viên tại **[DEPLOYMENT.md](./DEPLOYMENT.md)**.
