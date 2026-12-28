# 07 — Database Schema & ERD — LearnMate AI

> **Document Version:** 1.0  
> **Database Engine:** PostgreSQL 15/16 (Supabase) + `pgvector` extension (`vector(768)`) `[Confirmed]`  
> **Migration Governance `[Confirmed]`:** Mọi thay đổi schema phải đi qua **Alembic migration** và được **Technical Integration Owner** review & phê duyệt trước khi merge vào `main`. Không thành viên nào tự ý sửa schema chia sẻ mà không thông báo.

---

## 1. Sơ đồ Thực thể Quan hệ (Entity-Relationship Diagram — ERD)

```mermaid
erDiagram
    users ||--|| learner_profiles : "has"
    users ||--o{ subjects : "owns"
    users ||--o{ integration_connections : "connects"
    users ||--o{ agent_workflows : "triggers"
    users ||--o{ learning_activities : "logs"

    subjects ||--o{ topics : "contains"
    subjects ||--o{ learning_materials : "has"
    subjects ||--o{ assessments : "has"
    subjects ||--o{ study_plans : "has"
    subjects ||--o{ tutor_conversations : "scopes"

    learning_materials ||--o| material_summaries : "produces"
    learning_materials ||--o{ document_chunks : "splits_into"
    topics ||--o{ document_chunks : "categorizes"

    assessments ||--o{ questions : "contains"
    topics ||--o{ questions : "tested_by"
    document_chunks ||--o{ questions : "grounds"
    assessments ||--o{ assessment_attempts : "taken_as"
    assessment_attempts ||--o{ attempt_answers : "records"
    questions ||--o{ attempt_answers : "answered_by"

    users ||--o{ learner_mastery : "tracks"
    topics ||--o{ learner_mastery : "measured_for"

    study_plans ||--o{ study_tasks : "schedules"
    study_plans ||--o{ study_plan_revisions : "audits"
    topics ||--o{ study_tasks : "targeted_by"

    tutor_conversations ||--o{ tutor_messages : "contains"

    agent_workflows ||--o{ agent_workflow_steps : "executes"
    integration_connections ||--o{ sync_logs : "records"
```

---

## 2. Đặc tả DDL PostgreSQL Hoàn chỉnh (`001_initial_schema.sql` / Alembic Baseline)

```sql
-- ============================================================
-- EXTENSIONS
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ============================================================
-- ENUMS (Định nghĩa chặt chẽ trạng thái nghiệp vụ)
-- ============================================================
CREATE TYPE processing_status_enum AS ENUM (
    'uploaded', 'extracting', 'chunking', 'embedding', 'summarizing', 'ready', 'failed'
);

CREATE TYPE assessment_type_enum AS ENUM (
    'diagnostic', 'practice', 'mini_test'
);

CREATE TYPE difficulty_enum AS ENUM (
    'easy', 'medium', 'hard'
);

CREATE TYPE attempt_status_enum AS ENUM (
    'in_progress', 'submitted', 'abandoned'
);

CREATE TYPE mastery_status_enum AS ENUM (
    'insufficient_data', 'needs_focus', 'developing', 'proficient', 'mastered'
);

CREATE TYPE confidence_level_enum AS ENUM (
    'none', 'low', 'medium', 'high'
);

CREATE TYPE study_plan_status_enum AS ENUM (
    'draft_proposed', 'active', 'superseded', 'rejected', 'archived'
);

CREATE TYPE study_task_status_enum AS ENUM (
    'pending', 'in_progress', 'completed', 'missed', 'skipped'
);

CREATE TYPE study_task_type_enum AS ENUM (
    'read_summary', 'take_quiz', 'tutor_review', 'review_mistakes'
);

CREATE TYPE tutor_mode_enum AS ENUM (
    'standard', 'simple', 'detailed', 'socratic'
);

CREATE TYPE workflow_status_enum AS ENUM (
    'queued', 'running', 'waiting_confirmation', 'completed', 'failed', 'cancelled', 'timed_out'
);

CREATE TYPE integration_status_enum AS ENUM (
    'connected', 'disconnected', 'token_expired', 'error'
);

CREATE TYPE sync_status_enum AS ENUM (
    'pending', 'synced', 'partial_failed', 'failed'
);

-- ============================================================
-- 1. USERS & LEARNER PROFILES (Owner: M3/M5)
-- ============================================================
CREATE TABLE users (
    id              UUID PRIMARY KEY, -- Khớp 1-1 với auth.users.id của Supabase Auth
    email           TEXT NOT NULL UNIQUE,
    full_name       TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE learner_profiles (
    user_id                 UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    major                   TEXT,
    academic_year           SMALLINT CHECK (academic_year BETWEEN 1 AND 8),
    preferred_language      TEXT NOT NULL DEFAULT 'vi' CHECK (preferred_language IN ('vi', 'en')),
    timezone                TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    daily_study_minutes     INTEGER NOT NULL DEFAULT 120 CHECK (daily_study_minutes BETWEEN 30 AND 600),
    -- Định dạng JSONB: {"mon": [{"start": "19:00", "end": "21:30"}], "sat": [{"start": "09:00", "end": "11:30"}]}
    weekly_availability     JSONB NOT NULL DEFAULT '{}'::jsonb,
    onboarding_completed    BOOLEAN NOT NULL DEFAULT FALSE,
    missing_fields          JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 2. SUBJECTS & TOPICS (Owner: M3/M1)
-- ============================================================
CREATE TABLE subjects (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    description     TEXT,
    target_score    NUMERIC(5,2),
    score_scale     NUMERIC(5,2) NOT NULL DEFAULT 10.00 CHECK (score_scale > 0),
    exam_date       DATE,
    goal_note       TEXT,
    is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_target_within_scale CHECK (target_score IS NULL OR (target_score >= 0 AND target_score <= score_scale))
);
CREATE INDEX idx_subjects_user ON subjects(user_id);

CREATE TABLE topics (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    parent_topic_id     UUID REFERENCES topics(id) ON DELETE SET NULL,
    title               TEXT NOT NULL,
    description         TEXT,
    order_index         INTEGER NOT NULL DEFAULT 0,
    estimated_difficulty difficulty_enum NOT NULL DEFAULT 'medium',
    source_material_id  UUID, -- FK gắn sau khi tạo learning_materials
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_topics_subject ON topics(subject_id, order_index);
CREATE INDEX idx_topics_user ON topics(user_id);

-- ============================================================
-- 3. SMART DOCUMENT INTELLIGENCE (Owner: M1)
-- ============================================================
CREATE TABLE learning_materials (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    file_name           TEXT NOT NULL,
    mime_type           TEXT NOT NULL,
    file_size_bytes     BIGINT NOT NULL CHECK (file_size_bytes > 0),
    storage_path        TEXT NOT NULL UNIQUE, -- Đường dẫn trong Supabase Storage private bucket
    file_sha256         TEXT NOT NULL,
    page_count          INTEGER CHECK (page_count >= 0),
    used_ocr            BOOLEAN NOT NULL DEFAULT FALSE,
    processing_status   processing_status_enum NOT NULL DEFAULT 'uploaded',
    processing_progress SMALLINT NOT NULL DEFAULT 0 CHECK (processing_progress BETWEEN 0 AND 100),
    error_code          TEXT,
    error_message       TEXT,
    retry_count         SMALLINT NOT NULL DEFAULT 0,
    processed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_materials_user_subject ON learning_materials(user_id, subject_id);
CREATE INDEX idx_materials_dedup ON learning_materials(user_id, subject_id, file_sha256);

ALTER TABLE topics
    ADD CONSTRAINT fk_topics_source_material
    FOREIGN KEY (source_material_id) REFERENCES learning_materials(id) ON DELETE SET NULL;

CREATE TABLE material_summaries (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id         UUID NOT NULL UNIQUE REFERENCES learning_materials(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    overview            TEXT NOT NULL,
    -- JSONB: [{"heading": "...", "key_points": [...], "page_numbers": [1,2]}]
    structured_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- JSONB: [{"term": "...", "definition": "...", "page_number": 3, "chunk_id": "..."}]
    key_terms           JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE document_chunks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id     UUID NOT NULL REFERENCES learning_materials(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id      UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    topic_id        UUID REFERENCES topics(id) ON DELETE SET NULL,
    chunk_index     INTEGER NOT NULL,
    page_start      INTEGER NOT NULL CHECK (page_start >= 1),
    page_end        INTEGER NOT NULL CHECK (page_end >= page_start),
    section_title   TEXT,
    content         TEXT NOT NULL,
    token_count     INTEGER NOT NULL CHECK (token_count > 0),
    content_hash    TEXT NOT NULL,
    embedding       vector(768), -- Matryoshka 768-dim từ Gemini Embedding
    metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (material_id, chunk_index)
);
CREATE INDEX idx_chunks_user_subject ON document_chunks(user_id, subject_id);
CREATE INDEX idx_chunks_material ON document_chunks(material_id);
CREATE INDEX idx_chunks_topic ON document_chunks(topic_id);
-- HNSW index cho cosine distance (<=>)
CREATE INDEX idx_chunks_embedding_hnsw
    ON document_chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- ============================================================
-- 4. ADAPTIVE ASSESSMENT ENGINE (Owner: M2)
-- ============================================================
CREATE TABLE assessments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title               TEXT NOT NULL,
    assessment_type     assessment_type_enum NOT NULL DEFAULT 'practice',
    target_topic_ids    UUID[] NOT NULL DEFAULT '{}',
    source_material_ids UUID[] NOT NULL DEFAULT '{}',
    question_count      INTEGER NOT NULL CHECK (question_count BETWEEN 1 AND 50),
    workflow_id         UUID, -- Liên kết nếu do Orchestrator tạo
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_assessments_user_subject ON assessments(user_id, subject_id, created_at DESC);

CREATE TABLE questions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id   UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic_id        UUID REFERENCES topics(id) ON DELETE SET NULL,
    source_chunk_id UUID REFERENCES document_chunks(id) ON DELETE SET NULL,
    source_page     INTEGER,
    order_index     INTEGER NOT NULL,
    difficulty      difficulty_enum NOT NULL DEFAULT 'medium',
    question_text   TEXT NOT NULL,
    -- JSONB: {"A": "...", "B": "...", "C": "...", "D": "..."}
    options         JSONB NOT NULL,
    correct_option  CHAR(1) NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
    explanation     TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (assessment_id, order_index)
);
CREATE INDEX idx_questions_assessment ON questions(assessment_id);

CREATE TABLE assessment_attempts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id       UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    status              attempt_status_enum NOT NULL DEFAULT 'in_progress',
    idempotency_key     TEXT,
    total_questions     INTEGER NOT NULL,
    correct_count       INTEGER,
    score_pct           NUMERIC(5,2),
    scaled_score        NUMERIC(5,2),
    -- JSONB: [{"topic_id": "...", "correct": 2, "total": 3, "accuracy_pct": 66.67}]
    topic_breakdown     JSONB NOT NULL DEFAULT '[]'::jsonb,
    duration_seconds    INTEGER,
    started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    submitted_at        TIMESTAMPTZ,
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX idx_attempts_user_subject ON assessment_attempts(user_id, subject_id, submitted_at DESC);

CREATE TABLE attempt_answers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id      UUID NOT NULL REFERENCES assessment_attempts(id) ON DELETE CASCADE,
    question_id     UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    selected_option CHAR(1) CHECK (selected_option IN ('A', 'B', 'C', 'D')),
    is_correct      BOOLEAN NOT NULL,
    answered_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (attempt_id, question_id)
);

-- ============================================================
-- 5. LEARNING ANALYTICS & MASTERY (Owner: M3)
-- ============================================================
CREATE TABLE learner_mastery (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    topic_id            UUID NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    mastery_score       NUMERIC(5,2), -- NULL nếu insufficient_data chưa có câu nào
    mastery_status      mastery_status_enum NOT NULL DEFAULT 'insufficient_data',
    confidence_level    confidence_level_enum NOT NULL DEFAULT 'none',
    total_questions     INTEGER NOT NULL DEFAULT 0,
    correct_questions   INTEGER NOT NULL DEFAULT 0,
    attempt_count       INTEGER NOT NULL DEFAULT 0,
    last_assessed_at    TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, topic_id)
);
CREATE INDEX idx_mastery_user_subject ON learner_mastery(user_id, subject_id);

CREATE TABLE learning_activities (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id      UUID REFERENCES subjects(id) ON DELETE SET NULL,
    topic_id        UUID REFERENCES topics(id) ON DELETE SET NULL,
    activity_type   TEXT NOT NULL, -- 'material_uploaded', 'assessment_submitted', 'task_completed', 'task_missed', 'tutor_session'
    reference_id    UUID,
    payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_activities_user_time ON learning_activities(user_id, occurred_at DESC);

-- ============================================================
-- 6. AI STUDY PLANNER (Owner: M3)
-- ============================================================
CREATE TABLE study_plans (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    version_number      INTEGER NOT NULL DEFAULT 1,
    status              study_plan_status_enum NOT NULL DEFAULT 'draft_proposed',
    trigger_reason      TEXT NOT NULL, -- 'initial_plan', 'assessment_updated', 'task_missed', 'user_requested'
    rationale_summary   TEXT,
    capacity_warning    BOOLEAN NOT NULL DEFAULT FALSE,
    warning_message     TEXT,
    workflow_id         UUID,
    confirmed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Bảo đảm mỗi môn học của 1 user chỉ có TỐI ĐA 1 kế hoạch đang active
CREATE UNIQUE INDEX uq_active_plan_per_subject
    ON study_plans(user_id, subject_id)
    WHERE status = 'active';
CREATE INDEX idx_plans_user_subject ON study_plans(user_id, subject_id, created_at DESC);

CREATE TABLE study_tasks (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id             UUID NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    topic_id            UUID REFERENCES topics(id) ON DELETE SET NULL,
    title               TEXT NOT NULL,
    description         TEXT,
    task_type           study_task_type_enum NOT NULL,
    scheduled_start     TIMESTAMPTZ NOT NULL,
    scheduled_end       TIMESTAMPTZ NOT NULL,
    duration_minutes    INTEGER NOT NULL CHECK (duration_minutes BETWEEN 15 AND 240),
    priority_score      NUMERIC(6,2) NOT NULL DEFAULT 0,
    priority_reason     TEXT,
    status              study_task_status_enum NOT NULL DEFAULT 'pending',
    external_event_id   TEXT, -- Google Calendar event ID (nếu đã sync)
    sync_status         sync_status_enum DEFAULT 'pending',
    completed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_task_time CHECK (scheduled_end > scheduled_start)
);
CREATE INDEX idx_tasks_plan ON study_tasks(plan_id, scheduled_start);
CREATE INDEX idx_tasks_user_schedule ON study_tasks(user_id, scheduled_start);

CREATE TABLE study_plan_revisions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    previous_plan_id    UUID REFERENCES study_plans(id) ON DELETE SET NULL,
    new_plan_id         UUID NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
    action              TEXT NOT NULL CHECK (action IN ('confirmed', 'rejected')),
    diff_summary        JSONB NOT NULL DEFAULT '{}'::jsonb,
    decided_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 7. AI TUTOR & LEARNING COMPANION (Owner: M4)
-- ============================================================
CREATE TABLE tutor_conversations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title               TEXT NOT NULL DEFAULT 'Cuộc trò chuyện mới',
    scoped_material_ids UUID[] NOT NULL DEFAULT '{}',
    scoped_topic_id     UUID REFERENCES topics(id) ON DELETE SET NULL,
    default_mode        tutor_mode_enum NOT NULL DEFAULT 'standard',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_tutor_conv_user ON tutor_conversations(user_id, updated_at DESC);

CREATE TABLE tutor_messages (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id         UUID NOT NULL REFERENCES tutor_conversations(id) ON DELETE CASCADE,
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                    TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    mode                    tutor_mode_enum,
    content                 TEXT NOT NULL,
    insufficient_evidence   BOOLEAN NOT NULL DEFAULT FALSE,
    -- JSONB: [{"material_id": "...", "file_name": "...", "chunk_id": "...", "page_number": 12, "excerpt": "..."}]
    citations               JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- JSONB: {"type": "start_mini_test", "topic_id": "...", "label": "Làm Mini-Test 5 câu"}
    suggested_action        JSONB,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_tutor_msg_conv ON tutor_messages(conversation_id, created_at ASC);

-- ============================================================
-- 8. CENTRAL LEARNING ORCHESTRATOR (Owner: M4)
-- ============================================================
CREATE TABLE agent_workflows (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id              UUID REFERENCES subjects(id) ON DELETE SET NULL,
    workflow_type           TEXT NOT NULL, -- 'post_upload_setup', 'post_assessment_adapt', 'missed_task_replan', 'user_goal_orchestrate'
    trigger_source          TEXT NOT NULL CHECK (trigger_source IN ('user', 'event')),
    idempotency_key         TEXT,
    status                  workflow_status_enum NOT NULL DEFAULT 'queued',
    current_step            SMALLINT NOT NULL DEFAULT 0,
    max_steps               SMALLINT NOT NULL DEFAULT 8 CHECK (max_steps BETWEEN 1 AND 15),
    input_payload           JSONB NOT NULL DEFAULT '{}'::jsonb,
    output_summary          JSONB NOT NULL DEFAULT '{}'::jsonb,
    pending_confirmation    JSONB, -- Chứa đề xuất chờ user duyệt (nếu status = waiting_confirmation)
    error_code              TEXT,
    error_message           TEXT,
    retry_count             SMALLINT NOT NULL DEFAULT 0,
    started_at              TIMESTAMPTZ,
    completed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX idx_workflows_user ON agent_workflows(user_id, created_at DESC);

CREATE TABLE agent_workflow_steps (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id     UUID NOT NULL REFERENCES agent_workflows(id) ON DELETE CASCADE,
    step_number     SMALLINT NOT NULL,
    phase           TEXT NOT NULL CHECK (phase IN ('perceive', 'reason', 'plan', 'act', 'observe', 'adapt')),
    tool_name       TEXT,
    tool_input      JSONB,
    tool_output     JSONB,
    status          TEXT NOT NULL CHECK (status IN ('started', 'succeeded', 'failed', 'skipped')),
    latency_ms      INTEGER,
    error_message   TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workflow_id, step_number)
);

-- ============================================================
-- 9. INTEGRATIONS & SYNC LOGS (Owner: M5)
-- ============================================================
CREATE TABLE integration_connections (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider                TEXT NOT NULL CHECK (provider IN ('google_calendar')),
    provider_account_email  TEXT,
    status                  integration_status_enum NOT NULL DEFAULT 'disconnected',
    granted_scopes          TEXT[] NOT NULL DEFAULT '{}',
    -- Bắt buộc mã hóa Fernet AES-128-CBC + HMAC ở tầng backend trước khi ghi DB
    access_token_encrypted  TEXT,
    refresh_token_encrypted TEXT,
    token_expires_at        TIMESTAMPTZ,
    last_synced_at          TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, provider)
);

CREATE TABLE sync_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id   UUID NOT NULL REFERENCES integration_connections(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id         UUID REFERENCES study_plans(id) ON DELETE SET NULL,
    status          sync_status_enum NOT NULL,
    events_created  INTEGER NOT NULL DEFAULT 0,
    events_updated  INTEGER NOT NULL DEFAULT 0,
    events_failed   INTEGER NOT NULL DEFAULT 0,
    error_details   JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_sync_logs_user ON sync_logs(user_id, created_at DESC);
```

---

## 3. Lưu ý Quan trọng về Indexing, Bảo mật & Bảo trì DB

1. **Không lưu API key dạng plaintext `[Confirmed]`:** `access_token_encrypted` và `refresh_token_encrypted` phải được mã hóa bằng `INTEGRATION_ENCRYPTION_KEY` (từ biến môi trường backend) trước khi insert/update.
2. **Row-Level Security (RLS) kết hợp Backend Ownership Check `[Assumption]`:**
   - Bật **RLS** trên toàn bộ bảng trong Supabase với chính sách chặn truy cập trực tiếp từ `anon` role (`DENY ALL` cho client trực tiếp).
   - FastAPI backend dùng kết nối database riêng (hoặc service role) và **bắt buộc đính kèm `WHERE user_id = :current_user_id`** trong mọi repository method (defense-in-depth).
3. **Cascade Delete sạch sẽ:** Khi xóa 1 `LearningMaterial`, `material_summaries` và `document_chunks` tự động cascade xóa trong Postgres; service M1 đồng thời xóa file tương ứng trong Supabase Storage để giải phóng dung lượng 1 GB Free Tier.
4. **Chiến lược Vector Search:** Luôn lọc trước theo `user_id` và `subject_id` (và tùy chọn `material_id = ANY(:ids)`), dùng toán tử `<=>` (cosine distance), đặt `ef_search = 40` để đạt độ chính xác cao và độ trễ `< 50 ms` trên tập dữ liệu MVP.
