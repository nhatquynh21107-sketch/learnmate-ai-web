# 05 — System Architecture — LearnMate AI

> **Document Version:** 1.0  
> **Phong cách kiến trúc:** **Modular Monolith (Backend FastAPI) + SPA/SSR Web Frontend (Next.js) + Managed Data & Auth Platform (Supabase)** `[Confirmed]`.  
> **Mục tiêu:** Đảm bảo 5 thành viên (M1–M5) phát triển song song với độ phức tạp vận hành tối thiểu cho MVP 2 tuần, nhưng giữ ranh giới module đủ sạch để tách service ở Phase 2+.

---

## 1. Các nguyên tắc kiến trúc bất biến (Architectural Principles) `[Confirmed]`

1. **LLM không phải Database:** Mọi dữ liệu người dùng, điểm số, kế hoạch, hội thoại và trạng thái workflow được lưu bền vững trong PostgreSQL; LLM hoàn toàn stateless.
2. **Agent không phải LLM:** LLM thực hiện suy luận ngôn ngữ, tóm tắt và gọi hàm (structured output / function calling). **Central Learning Orchestrator** là một lớp điều phối bằng mã Python có trạng thái (stateful workflow engine) quản lý vòng lặp, allowlist, retry và kiểm chứng đầu ra.
3. **Deterministic Core vs. Probabilistic AI:** Backend Python xác định chịu trách nhiệm xác thực JWT, kiểm tra quyền sở hữu (`owner_id`), chấm điểm MCQ, tính toán `LearnerMastery`, xếp slot lịch học và lưu DB. AI chỉ đóng vai trò sinh nội dung, giải thích, trích xuất và đề xuất.
4. **Shared Database — Strict Module Ownership:** Trong MVP, tất cả module dùng chung 1 cơ sở dữ liệu Supabase PostgreSQL, nhưng mỗi module **chỉ được ghi (WRITE)** vào nhóm bảng do mình sở hữu; mọi tương tác chéo module phải đi qua **Service Interface nội bộ** hoặc **Domain Event**, cấm truy vấn ghi trực tiếp sang bảng của module khác.
5. **Secrets Isolation:** Mọi API key (Gemini, Supabase Service Role, Google OAuth Client Secret, Token Encryption Key) chỉ tồn tại ở Backend environment/secret manager; tuyệt đối không gửi xuống trình duyệt hoặc commit lên Git.

---

## 2. Sơ đồ Kiến trúc Tổng thể (High-Level Architecture)

```mermaid
flowchart TB
    subgraph Client["Client Layer (Browser / Mobile Web)"]
        UI["Next.js App Router + TypeScript + Tailwind\n(Hosted on Vercel — HTTPS)"]
    end

    subgraph AuthStorage["Supabase Managed Services"]
        SupaAuth["Supabase Auth\n(JWT / Email-Password)"]
        SupaStorage["Supabase Storage\n(Private Bucket: raw PDF/DOCX/PPTX)"]
        SupaDB[("Supabase PostgreSQL + pgvector\n(Relational State + 768-dim Embeddings)")]
    end

    subgraph Backend["FastAPI Modular Monolith (Hosted on Render)"]
        APIGW["API Router (/api/v1/*)\nJWT Auth Middleware + Rate Limit + Idempotency"]

        subgraph OrchestratorLayer["Orchestration Layer (M4)"]
            Orch["Central Learning Orchestrator\n(Perceive → Reason → Plan → Act → Observe → Adapt)"]
            ToolReg["Tool Registry & Policy Guard\n(Allowlist, Scopes, Max Steps, Timeout)"]
            EventBus["In-Process Domain Event Dispatcher\n+ Background Job Runner"]
        end

        subgraph DomainServices["Domain Service Modules"]
            S1["M1: Document Intelligence Service\n(Parse, Chunk, Embed, Summarize, RAG)"]
            S2["M2: Assessment Service\n(Gen MCQ, Validate, Grade, Attempts)"]
            S3["M3: Planner & Analytics Service\n(Mastery EWMA, Slot Packing, Re-plan)"]
            S4["M4: AI Tutor Service\n(RAG Q&A, Socratic, Citations)"]
            S5["M5/Core: Profile & Integration Service\n(Onboarding, OAuth, Calendar Sync, .ics)"]
        end

        LLMClient["Unified LLM & Embedding Gateway\n(Prompt Templates, Retry, Token Budget, Sanitizer)"]
    end

    subgraph External["External APIs"]
        Gemini["Google Gemini API\n(Generation + Embeddings + Conditional OCR)"]
        GCal["Google Calendar API v3\n(Conditional MVP — OAuth 2.0)"]
    end

    UI -- "1. Sign-in / Get JWT" --> SupaAuth
    UI -- "2. REST API (HTTPS + Bearer JWT)" --> APIGW
    APIGW -- "Verify JWT (JWKS / JWT Secret)" --> SupaAuth

    APIGW --> Orch
    APIGW --> S1
    APIGW --> S2
    APIGW --> S3
    APIGW --> S4
    APIGW --> S5

    Orch --> ToolReg
    ToolReg --> S1
    ToolReg --> S2
    ToolReg --> S3
    ToolReg --> S4
    ToolReg --> S5

    S1 -. "Emit document.processed" .-> EventBus
    S2 -. "Emit assessment.submitted" .-> EventBus
    S3 -. "Emit task.missed / mastery.updated" .-> EventBus
    EventBus --> Orch
    EventBus --> S3

    S1 --> SupaStorage
    S1 --> SupaDB
    S2 --> SupaDB
    S3 --> SupaDB
    S4 --> SupaDB
    S5 --> SupaDB
    Orch --> SupaDB

    S1 --> LLMClient
    S2 --> LLMClient
    S3 --> LLMClient
    S4 --> LLMClient
    Orch --> LLMClient

    LLMClient --> Gemini
    S5 --> GCal
```

---

## 3. Phân rã Các Lớp & Ranh giới Module

### 3.1. Frontend Layer (Next.js on Vercel — Owner: M5)
- **Trách nhiệm:** Render UI responsive cho 10 màn hình, quản lý phiên đăng nhập qua Supabase JS Client, gọi FastAPI backend kèm `Authorization: Bearer <access_token>` và `Idempotency-Key`, polling trạng thái tác vụ nền (document processing, workflow runs).
- **Cấm:** Không gọi trực tiếp Gemini API, không giữ `SUPABASE_SERVICE_ROLE_KEY`, không tính điểm thi hoặc ghi trực tiếp vào các bảng nghiệp vụ nhạy cảm từ browser (mọi write đi qua FastAPI để đảm bảo business logic & audit thống nhất).

### 3.2. API Gateway & Security Middleware (FastAPI — Shared Core)
- **Request Pipeline:**
  1. `RequestIDMiddleware`: Gắn `X-Request-ID` (UUID) vào mọi request/log.
  2. `CORSMiddleware`: Chỉ cho phép origin của Vercel production/preview và localhost dev.
  3. `AuthDependency`: Xác thực JWT chữ ký từ Supabase Auth, trích xuất `current_user_id` từ claim `sub`. Tuyệt đối không tin `user_id` gửi từ body/query.
  4. `IdempotencyGuard`: Kiểm tra header `Idempotency-Key` cho các endpoint tạo tài nguyên tốn kém (`POST /assessments/generate`, `POST /attempts/{id}/submit`, `POST /plans/generate`, `POST /workflows/run`).
  5. `GlobalExceptionHandler`: Chuẩn hóa mọi lỗi về JSON Error Envelope, không rò rỉ stack trace.

### 3.3. Cấu trúc thư mục Backend đề xuất (Modular Monolith) `[Assumption]`
```text
backend/
├── app/
│   ├── main.py                      # FastAPI bootstrap, middleware, lifespan
│   ├── core/                        # Config, security, JWT auth, logging, errors, db session
│   ├── infrastructure/              # Supabase storage client, Gemini gateway, encryption
│   ├── events/                      # Domain events, in-process dispatcher, async job runner
│   ├── modules/
│   │   ├── profiles/                # Users, LearnerProfile, Subjects (M3/M5)
│   │   ├── documents/               # M1: Upload, PyMuPDF, Chunk, Embed, Summary, RAG
│   │   ├── assessments/             # M2: MCQ generation, Validator, Grading, Attempts
│   │   ├── analytics/               # M3: LearnerMastery, LearningActivity, Dashboard metrics
│   │   ├── planner/                 # M3: Deterministic scheduler, Tasks, Revisions
│   │   ├── tutor/                   # M4: Conversations, RAG prompt, Socratic, Citations
│   │   ├── orchestrator/            # M4: Workflow engine, Tool registry, Policy guards
│   │   └── integrations/            # M5: Google Calendar OAuth, Sync, .ics export
│   └── migrations/                  # Alembic migrations (owned by Integration Owner)
└── tests/
```

### 3.4. Quy tắc Sở hữu Dữ liệu & Giao tiếp chéo Module
| Module | Bảng được quyền WRITE | Cách module khác truy cập dữ liệu |
|---|---|---|
| **Profiles (M3/M5)** | `users`, `learner_profiles`, `subjects` | Gọi `ProfileService.get_learner_context(user_id, subject_id)` |
| **Documents (M1)** | `topics`, `learning_materials`, `material_summaries`, `document_chunks` | Gọi `DocumentService.retrieve_chunks(...)`, `get_topics(...)` |
| **Assessments (M2)** | `assessments`, `questions`, `assessment_attempts`, `attempt_answers` | Gọi `AssessmentService.generate_assessment(...)`, `get_attempt_summary(...)` |
| **Analytics (M3)** | `learner_mastery`, `learning_activities` | Gọi `AnalyticsService.record_activity(...)`, `get_mastery_map(...)` |
| **Planner (M3)** | `study_plans`, `study_plan_revisions`, `study_tasks` | Gọi `PlannerService.propose_plan(...)`, `get_active_plan(...)` |
| **Tutor (M4)** | `tutor_conversations`, `tutor_messages` | Gọi `TutorService.send_message(...)` |
| **Orchestrator (M4)** | `agent_workflows`, `agent_workflow_steps` | Gọi qua `OrchestratorService.trigger_workflow(...)` |
| **Integrations (M5)** | `integration_connections`, `sync_logs` | Gọi qua `IntegrationService.sync_plan_to_calendar(...)` |

---

## 4. Luồng Xử lý Đồng bộ vs. Bất đồng bộ (Sync vs. Async Architecture)

### 4.1. Tại sao bắt buộc tách Async cho tác vụ nặng? `[Confirmed]`
Các tác vụ như trích xuất PDF + tạo embeddings + tóm tắt (15–45 giây) hoặc chạy Orchestrator multi-step workflow (10–30 giây) có thể gây timeout HTTP nếu chạy đồng bộ.

### 4.2. Kiến trúc Async Job cho MVP trên Render `[Assumption]`
- **Chiến lược MVP (không cần thêm Redis/Celery để giảm chi phí & cấu hình):**
  - Sử dụng **FastAPI `BackgroundTasks` kết hợp hàng đợi trạng thái bền vững trong PostgreSQL** (`learning_materials.processing_status`, `agent_workflows.status`) và `asyncio.Semaphore(2)` để giới hạn đồng thời tối đa 2 job parse PDF cùng lúc (bảo vệ ngưỡng **512 MB RAM** của Render Free/Starter).
  - **Cơ chế khôi phục khi Render restart/sleep:** Khi khởi động FastAPI (`lifespan startup`), quét các bản ghi bị kẹt ở trạng thái `extracting`/`chunking`/`running` quá `5 phút` và chuyển sang `failed` (`ERR_JOB_INTERRUPTED`) để người dùng có thể bấm Retry an toàn thay vì kẹt vĩnh viễn.
  - **Client Polling:** Frontend poll `GET /api/v1/documents/{id}/status` hoặc `GET /api/v1/workflows/{id}` mỗi `2.5–3 giây` với exponential backoff khi gần xong.
- **Lộ trình nâng cấp Phase 2:** Chuyển `EventBus` & background jobs sang **Redis + Celery / ARQ / Supabase Queues (pgmq)** + worker riêng biệt mà không thay đổi API contract với Frontend.

---

## 5. Ranh giới Mạng, Tin cậy & Triển khai (Deployment Topology)

```mermaid
flowchart LR
    User["User Browser\n(Public Internet)"] -- "HTTPS TLS 1.3" --> Vercel["Vercel Edge / Next.js\n(Frontend Public)"]
    Vercel -- "HTTPS REST + Bearer JWT" --> Render["Render Web Service\n(FastAPI Backend)\nPrivate Env Secrets"]
    User -- "HTTPS Auth Only" --> SupaAuth["Supabase Auth"]
    Render -- "TLS Pooled Connection\n(Service Role / Direct DB)" --> SupaDB["Supabase Postgres + pgvector"]
    Render -- "HTTPS Service Key\n(Upload / Signed URLs)" --> SupaStore["Supabase Storage (Private)"]
    Render -- "HTTPS API Key" --> Gemini["Google Gemini API"]
    Render -- "HTTPS OAuth2 Token" --> GCal["Google Calendar API"]
```

- **Trust Boundary 1 (Public <-> Frontend/Backend):** Mọi dữ liệu từ trình duyệt (và đặc biệt là **nội dung file PDF người dùng upload**) đều nằm trong vùng **Untrusted Input**.
- **Trust Boundary 2 (Backend <-> Supabase):** Backend kết nối Supabase Postgres qua SSL/TLS (connection pooler port `6543` hoặc direct `5432` tùy cấu hình pgbouncer). Lưu ý tắt prepared statements trong `psycopg`/`asyncpg` nếu dùng Supabase Transaction Pooler (`statement_cache_size=0`).
- **Trust Boundary 3 (Backend <-> External AI/APIs):** Mọi lệnh gọi Gemini/Google Calendar đều đặt timeout cứng (`25–45s`), retry có giới hạn cho lỗi `429`/`5xx`, và kiểm định JSON schema trước khi đưa vào domain logic.
