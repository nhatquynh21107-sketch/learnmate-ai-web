# 06 — Technology Stack & API Selection — LearnMate AI

> **Document Version:** 1.0  
> **Lưu ý quản trị `[Confirmed]`:** Tài liệu này cụ thể hóa baseline stack từ mục 7 & mục 14 của Product Idea Document, bổ sung phân tích giới hạn thực tế (RAM, dung lượng DB, cold start, chi phí) và danh sách điểm cần xác minh (`[TBD]`) trước khi khóa triển khai.

---

## 1. Bảng Lựa chọn Công nghệ Tổng thể (Full Stack Matrix)

| Layer | Công nghệ đề xuất | Phiên bản mục tiêu `[Assumption]` | Vai trò & Lý do lựa chọn | Trạng thái |
|---|---|---|---|---|
| **Frontend Framework** | **Next.js (App Router) + React + TypeScript** | Next.js `15.x` / React `19.x` / TS `5.x` | Hệ sinh thái mạnh, tích hợp mượt Vercel, hỗ trợ SSR/CSR linh hoạt và type safety cho API contracts. | `[Confirmed]` |
| **Styling & UI Kit** | **Tailwind CSS + shadcn/ui + Lucide Icons + Recharts** | Tailwind `3.4+` / `4.x` | Dựng nhanh 10 màn hình sạch đẹp trong 2 tuần; Recharts đủ nhẹ cho biểu đồ điểm & mastery. | `[Assumption]` |
| **Frontend Data Fetching** | **TanStack Query (React Query)** | `5.x` | Quản lý cache, tự động polling trạng thái xử lý tài liệu/workflow, xử lý loading/error nhất quán. | `[Assumption]` |
| **Backend Framework** | **Python + FastAPI + Pydantic v2** | Python `3.11+`, FastAPI `0.115+`, Pydantic `2.x` | Tốc độ phát triển nhanh, validate JSON schema nghiêm ngặt, tích hợp tự nhiên với thư viện AI/PDF Python. | `[Confirmed]` |
| **ORM & Migrations** | **SQLAlchemy 2.0 (async) + Alembic + asyncpg** | SQLAlchemy `2.0+`, Alembic `1.13+` | Quản lý schema & migration tập trung, hỗ trợ kiểu `pgvector` qua thư viện `pgvector-python`. | `[Assumption]` |
| **LLM & Embeddings** | **Google Gemini API (`google-genai` SDK)** | `google-genai >= 1.x` | Hỗ trợ structured JSON output, function calling, context dài (1M tokens), tiếng Việt tốt, chi phí thấp. | `[Confirmed — TBD model lock]` |
| **Agent Orchestration** | **Custom Python State-Machine Orchestrator** | Internal module | Kiểm soát chặt `workflow_id`, allowlist, `max_steps`, timeout, retry; tránh "hộp đen" nặng nề của framework phức tạp trong MVP 2 tuần. | `[Confirmed]` |
| **Database & Vector** | **Supabase PostgreSQL + `pgvector`** | Postgres `15/16`, `pgvector 0.7+` | Một nguồn dữ liệu duy nhất cho quan hệ + vector search, có sẵn Auth & Storage trong cùng nền tảng. | `[Confirmed]` |
| **File Storage** | **Supabase Storage** | Managed | Private bucket lưu file gốc (PDF/DOCX/PPTX), hỗ trợ signed URLs có thời hạn. | `[Confirmed]` |
| **Authentication** | **Supabase Auth** | Managed | Đăng ký/đăng nhập email-password, phát hành JWT chuẩn, giảm thời gian tự xây auth. | `[Confirmed]` |
| **Document Parsing** | **PyMuPDF (`fitz`)**, conditional: `python-docx`, `python-pptx` | `PyMuPDF 1.24+` | PyMuPDF nhanh, giữ số trang chính xác, tốn ít RAM hơn nhiều parser nặng khác. | `[Confirmed]` |
| **OCR (Conditional)** | **Gemini Multimodal Vision (hoặc Tesseract/Cloud Vision)** | Xem mục 3 bên dưới | Dùng Gemini Vision cho PDF scan ngắn (`<= 15 trang`) giúp không cần cài binary Tesseract nặng trên Render 512MB RAM. | `[TBD]` |
| **External Integration** | **Google Calendar API v3 (`google-api-python-client` / `httpx`)** | REST v3 + OAuth 2.0 | Đồng bộ lịch ôn tập 1 chiều theo quyền user cấp; fallback `.ics` (`icalendar` library). | `[Conditional MVP]` |
| **Version Control & CI** | **GitHub + GitHub Actions** | Managed | Quản lý PR, lint, pytest, typecheck và secret scanning tự động. | `[Confirmed]` |
| **Frontend Hosting** | **Vercel (Hobby / Pro)** | Managed | Auto preview deploy theo từng PR, HTTPS mặc định, CDN toàn cầu. | `[Confirmed]` |
| **Backend Hosting** | **Render Web Service** *(hoặc Railway/Fly.io)* | Starter ($7/mo) khuyến nghị cho demo; Free cho dev | Dễ deploy FastAPI từ GitHub; cần lưu ý RAM 512MB & sleep 15 phút ở gói Free. | `[Confirmed — TBD plan]` |

---

## 2. Lựa chọn Model AI & Ngân sách API (Gemini API) `[Assumption / TBD Verify]`

### 2.1. Phân tầng Model theo Tác vụ
| Tác vụ | Model đề xuất | Lý do chọn | Tham số kiểm soát |
|---|---|---|---|
| **Orchestrator Reasoning, MCQ Generation, Summary & Tutor** | **`gemini-2.5-flash`** *(hoặc model Flash ổn định mới nhất tại thời điểm khóa code)* | Cân bằng tối ưu tốc độ, chi phí (~$0.30/1M input, ~$2.50/1M output), hỗ trợ JSON Schema Structured Output & Function Calling, tiếng Việt tốt, context window 1M tokens. | `temperature`: `0.2` (MCQ/Summary/Orchestrator), `0.4` (Tutor/Socratic); `max_output_tokens`: `2048`–`4096`. |
| **Fallback / Light Tasks** | **`gemini-2.5-flash-lite`** *(nếu cần tiết kiệm quota)* | Dùng cho viết `priority_reason` ngắn hoặc phân loại intent nhẹ nếu rate limit Flash bị chạm. | `temperature`: `0.2`, `max_output_tokens`: `512`. |
| **Text Embeddings (RAG)** | **`gemini-embedding-001`** hoặc **`gemini-embedding-2`** với **MRL `output_dimensionality = 768`** | Hỗ trợ Matryoshka Representation Learning (MRL) giảm chiều từ 3072 xuống **768 dimensions**, giúp giảm **4x dung lượng lưu trữ trên Supabase Free (500 MB)** mà vẫn giữ chất lượng truy xuất tiếng Việt cao. | `output_dimensionality = 768`, `task_type = RETRIEVAL_DOCUMENT` (khi index) và `RETRIEVAL_QUERY` (khi hỏi). |

### 2.2. Quản trị Quota, Rate Limit & Chi phí AI
- **Ước tính tiêu thụ cho 1 phiên Demo đầy đủ (4 chương ~60 trang PDF):**
  - Chunking (~90 chunks ~65k tokens): Embedding ~$0.013.
  - Tóm tắt 4 chương + tạo 15 câu Diagnostic + 5 câu Mini-Test + 5 lượt Tutor + 2 lần Orchestrator: ~150k input tokens + ~15k output tokens ≈ **~$0.08/phiên demo**.
  - Tổng chi phí phát triển + test + demo cho cả team 5 người trong 2 tuần dự kiến **< $10–$20 USD** `[Assumption]`.
- **Chiến lược chống hết quota (Rate Limit 429):**
  - Gộp batch khi gọi Embedding API (tối đa `20–50 chunks/batch`) thay vì gọi từng chunk.
  - Exponential backoff retry (`1s -> 2s -> 4s`, tối đa 3 lần) cho lỗi `429` và `503`.
  - Giới hạn mỗi user tối đa `50` yêu cầu AI/giờ trong MVP (rate limiter phía backend).

---

## 3. Phân tích Tài nguyên & Ràng buộc Hạ tầng (Critical Constraints)

### 3.1. Supabase Free Tier vs. Pro Tier (Đã xác minh)
| Tài nguyên | Supabase Free Tier | Tác động đến LearnMate AI MVP | Biện pháp kỹ thuật bắt buộc |
|---|---|---|---|
| **Database Size** | **500 MB** (chuyển read-only ở ~475 MB) | Phải chứa cả bảng quan hệ + `pgvector` embeddings + HNSW index. | Dùng **`vector(768)`** (~3 KB/chunk). 500 MB chứa thoải mái > 30.000 chunks (~20.000 trang PDF), dư sức cho MVP & demo. |
| **File Storage** | **1 GB** `[Assumption — verify dashboard]` | Lưu file PDF gốc của sinh viên. | Giới hạn `<= 20 MB/file`, tối đa `10 file/user` trong MVP; xóa file storage khi user xóa tài liệu. |
| **Inactivity Pause** | Tự tạm dừng sau **7 ngày không hoạt động** | Nguy cơ DB ngủ quên giữa các đợt review. | Thiết lập healthcheck ping định kỳ hoặc giữ hoạt động trong giai đoạn demo. |
| **Backups** | Không có backup tự động ở Free | Rủi ro mất dữ liệu demo nếu migration lỗi. | Chạy `pg_dump` thủ công trước mỗi đợt migration lớn hoặc trước ngày bảo vệ/demo. |

### 3.2. Render Backend Hosting: Free Tier vs. Starter ($7/tháng) (Đã xác minh)
| Tiêu chí | Render Free Tier | Render Starter ($7/tháng) | Khuyến nghị cho MVP |
|---|---|---|---|
| **RAM / CPU** | **512 MB RAM**, `0.1 CPU` | **512 MB RAM**, `0.5 CPU` | Không chạy model ML/OCR local (như PaddleOCR/EasyOCR nặng 1–2 GB RAM) trên Render! Mọi xử lý nặng dùng API hoặc PyMuPDF nhẹ. |
| **Sleep / Cold Start** | Tự ngủ sau **15 phút** không có request; thức dậy mất **~50–60 giây**. | **Always-on** (không ngủ, không cold start). | Dùng Free khi phát triển tuần 1; **khuyến nghị nâng cấp Starter ($7/tháng) hoặc dùng keep-alive hợp lệ trong tuần Demo** `[TBD]` để tránh treo 60 giây lúc trình diễn! |
| **Request Timeout** | HTTP request dài dễ bị ngắt kết nối proxy. | Ổn định hơn nhưng vẫn không nên giữ HTTP > 30s. | Mọi tác vụ parse PDF / sinh quiz dài chạy **async background task** + client polling. |

### 3.3. Lựa chọn OCR cho Tài liệu Scan (Conditional MVP) `[TBD]`
| Phương án | Ưu điểm | Nhược điểm | Kết luận đề xuất |
|---|---|---|---|
| **A. Gemini Vision (`gemini-2.5-flash` đọc trang PDF render thành PNG)** | **Chất lượng tiếng Việt rất cao**, 0 MB RAM cho model local, không cần cài binary hệ thống trên Render, dùng chung 1 API key. | Tốn chi phí token ảnh; chậm hơn text extraction (~2–4s/trang). | **Khuyến nghị số 1** cho Conditional MVP (giới hạn `<= 15 trang/file`, độ phân giải 150 DPI). |
| **B. Tesseract OCR (`pytesseract` + `vie`)** | Miễn phí API. | Phải build Docker image cài `tesseract-ocr-vie`, chất lượng tiếng Việt kém hơn với slide/ảnh mờ, tốn CPU trên Render 0.1 CPU. | Không khuyến nghị cho MVP 2 tuần. |
| **C. Google Cloud Vision API** | Rất chính xác. | Phải cấu hình thêm GCP Billing & IAM riêng biệt. | Cân nhắc ở Phase 2 nếu lượng OCR lớn. |

---

## 4. Lựa chọn External Integration APIs

### 4.1. Google Calendar API v3 (Conditional MVP) `[TBD]`
- **OAuth 2.0 Flow:** Authorization Code Flow (Backend-handled).
- **Least-Privilege Scope:** `https://www.googleapis.com/auth/calendar.events` *(chỉ đọc/ghi sự kiện trên lịch, không xin quyền toàn bộ Google account)*.
- **Lưu ý vận hành Google Cloud Console:** Ở chế độ *Testing* (chưa Google App Verification — quá trình duyệt mất nhiều tuần), ứng dụng chỉ cho phép tối đa **100 Test Users** đã thêm email vào danh sách Test Users trong Google Cloud Console. Đây là điểm bắt buộc kiểm tra sớm trước Ngày 6!
- **Fallback bắt buộc:** Xuất file `.ics` chuẩn RFC 5545 để người dùng nhập vào Google Calendar / Apple Calendar / Outlook chỉ với 1 click nếu OAuth chưa bật hoặc bị từ chối.

---

## 5. Checklist Xác minh Trước khi Khóa Stack (Pre-Lock Verification — Ngày 1–2) `[TBD]`

- [ ] **Owner M4:** Test thực tế `google-genai` SDK với `gemini-2.5-flash` (Structured Output JSON + Function Calling tiếng Việt) và `gemini-embedding-001` (`768` dim) trên API key của nhóm; kiểm tra RPM/TPM quota.
- [ ] **Owner Integration:** Tạo project Supabase, bật extension `vector`, kiểm tra connection string (pooler vs direct) với `asyncpg` + `alembic`.
- [ ] **Owner M1:** Benchmark `PyMuPDF` trích xuất 1 file PDF tiếng Việt 40 trang trong container giới hạn `512 MB RAM` (đảm bảo peak RAM `< 250 MB`).
- [ ] **Owner M5:** Quyết định có bật Google Calendar OAuth trong MVP (thêm danh sách Test Users trên GCP Console) hay dùng `.ics` trước.
- [ ] **All Team:** Chốt gói Render (Free vs Starter $7/tháng cho tuần 2 Demo).
