-- ============================================================
-- LearnMate AI — Production Supabase PostgreSQL + pgvector DDL
-- Run directly in Supabase SQL Editor before deploying Render
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY,
    email           TEXT NOT NULL UNIQUE,
    full_name       TEXT,
    password_hash   TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS learner_profiles (
    user_id                 UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    major                   TEXT,
    academic_year           SMALLINT CHECK (academic_year BETWEEN 1 AND 8),
    preferred_language      TEXT NOT NULL DEFAULT 'vi',
    timezone                TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    daily_study_minutes     INTEGER NOT NULL DEFAULT 120 CHECK (daily_study_minutes BETWEEN 30 AND 600),
    weekly_availability     JSONB NOT NULL DEFAULT '{}'::jsonb,
    onboarding_completed    BOOLEAN NOT NULL DEFAULT FALSE,
    missing_fields          JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subjects (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code            TEXT,
    name            TEXT NOT NULL,
    description     TEXT,
    target_score    NUMERIC(5,2),
    score_scale     NUMERIC(5,2) NOT NULL DEFAULT 10.00,
    exam_date       DATE,
    goal_note       TEXT,
    is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subjects_user ON subjects(user_id);

CREATE TABLE IF NOT EXISTS topics (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id           UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    parent_topic_id      UUID REFERENCES topics(id) ON DELETE SET NULL,
    title                TEXT NOT NULL,
    description          TEXT,
    order_index          INTEGER NOT NULL DEFAULT 0,
    estimated_difficulty TEXT NOT NULL DEFAULT 'medium',
    source_material_id   UUID,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_topics_subject ON topics(subject_id, order_index);

CREATE TABLE IF NOT EXISTS learning_materials (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    file_name           TEXT NOT NULL,
    mime_type           TEXT NOT NULL,
    file_size_bytes     BIGINT NOT NULL,
    storage_path        TEXT NOT NULL UNIQUE,
    file_sha256         TEXT NOT NULL,
    page_count          INTEGER DEFAULT 0,
    used_ocr            BOOLEAN NOT NULL DEFAULT FALSE,
    processing_status   TEXT NOT NULL DEFAULT 'uploaded',
    processing_progress SMALLINT NOT NULL DEFAULT 0,
    error_code          TEXT,
    error_message       TEXT,
    retry_count         SMALLINT NOT NULL DEFAULT 0,
    processed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_materials_user_subject ON learning_materials(user_id, subject_id);

CREATE TABLE IF NOT EXISTS material_summaries (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id         UUID NOT NULL UNIQUE REFERENCES learning_materials(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    overview            TEXT NOT NULL,
    structured_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
    key_terms           JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_chunks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id     UUID NOT NULL REFERENCES learning_materials(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id      UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    topic_id        UUID REFERENCES topics(id) ON DELETE SET NULL,
    chunk_index     INTEGER NOT NULL,
    page_start      INTEGER NOT NULL,
    page_end        INTEGER NOT NULL,
    section_title   TEXT,
    content         TEXT NOT NULL,
    token_count     INTEGER NOT NULL,
    content_hash    TEXT NOT NULL,
    embedding       JSONB,
    embedding_vec   vector(768),
    metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (material_id, chunk_index)
);
CREATE INDEX IF NOT EXISTS idx_chunks_user_subject ON document_chunks(user_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw ON document_chunks USING hnsw (embedding_vec vector_cosine_ops);

CREATE TABLE IF NOT EXISTS assessments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title               TEXT NOT NULL,
    assessment_type     TEXT NOT NULL DEFAULT 'practice',
    target_topic_ids    JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_material_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    question_count      INTEGER NOT NULL,
    workflow_id         UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS questions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id   UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic_id        UUID REFERENCES topics(id) ON DELETE SET NULL,
    source_chunk_id UUID REFERENCES document_chunks(id) ON DELETE SET NULL,
    source_page     INTEGER,
    order_index     INTEGER NOT NULL,
    difficulty      TEXT NOT NULL DEFAULT 'medium',
    question_text   TEXT NOT NULL,
    options         JSONB NOT NULL,
    correct_option  CHAR(1) NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
    explanation     TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assessment_attempts (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id    UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id       UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    status           TEXT NOT NULL DEFAULT 'in_progress',
    idempotency_key  TEXT,
    total_questions  INTEGER NOT NULL,
    correct_count    INTEGER,
    score_pct        NUMERIC(5,2),
    scaled_score     NUMERIC(5,2),
    topic_breakdown  JSONB NOT NULL DEFAULT '[]'::jsonb,
    duration_seconds INTEGER,
    started_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    submitted_at     TIMESTAMPTZ,
    UNIQUE (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS attempt_answers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id      UUID NOT NULL REFERENCES assessment_attempts(id) ON DELETE CASCADE,
    question_id     UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    selected_option CHAR(1),
    is_correct      BOOLEAN NOT NULL,
    answered_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (attempt_id, question_id)
);

CREATE TABLE IF NOT EXISTS learner_mastery (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id        UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    topic_id          UUID NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    mastery_score     NUMERIC(5,2),
    mastery_status    TEXT NOT NULL DEFAULT 'insufficient_data',
    confidence_level  TEXT NOT NULL DEFAULT 'none',
    total_questions   INTEGER NOT NULL DEFAULT 0,
    correct_questions INTEGER NOT NULL DEFAULT 0,
    attempt_count     INTEGER NOT NULL DEFAULT 0,
    last_assessed_at  TIMESTAMPTZ,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, topic_id)
);

CREATE TABLE IF NOT EXISTS learning_activities (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id    UUID REFERENCES subjects(id) ON DELETE SET NULL,
    topic_id      UUID REFERENCES topics(id) ON DELETE SET NULL,
    activity_type TEXT NOT NULL,
    reference_id  UUID,
    payload       JSONB NOT NULL DEFAULT '{}'::jsonb,
    occurred_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS study_plans (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id        UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    version_number    INTEGER NOT NULL DEFAULT 1,
    status            TEXT NOT NULL DEFAULT 'draft_proposed',
    trigger_reason    TEXT NOT NULL,
    rationale_summary TEXT,
    capacity_warning  BOOLEAN NOT NULL DEFAULT FALSE,
    warning_message   TEXT,
    workflow_id       UUID,
    confirmed_at      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS study_tasks (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id           UUID NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id        UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    topic_id          UUID REFERENCES topics(id) ON DELETE SET NULL,
    title             TEXT NOT NULL,
    description       TEXT,
    task_type         TEXT NOT NULL,
    scheduled_start   TIMESTAMPTZ NOT NULL,
    scheduled_end     TIMESTAMPTZ NOT NULL,
    duration_minutes  INTEGER NOT NULL,
    priority_score    NUMERIC(6,2) NOT NULL DEFAULT 0,
    priority_reason   TEXT,
    status            TEXT NOT NULL DEFAULT 'pending',
    external_event_id TEXT,
    sync_status       TEXT DEFAULT 'pending',
    completed_at      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS study_plan_revisions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id       UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    previous_plan_id UUID REFERENCES study_plans(id) ON DELETE SET NULL,
    new_plan_id      UUID NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
    action           TEXT NOT NULL,
    diff_summary     JSONB NOT NULL DEFAULT '{}'::jsonb,
    decided_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tutor_conversations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title               TEXT NOT NULL DEFAULT 'Cuộc trò chuyện mới',
    scoped_material_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    scoped_topic_id     UUID REFERENCES topics(id) ON DELETE SET NULL,
    default_mode        TEXT NOT NULL DEFAULT 'standard',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tutor_messages (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id       UUID NOT NULL REFERENCES tutor_conversations(id) ON DELETE CASCADE,
    user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                  TEXT NOT NULL,
    mode                  TEXT,
    content               TEXT NOT NULL,
    insufficient_evidence BOOLEAN NOT NULL DEFAULT FALSE,
    citations             JSONB NOT NULL DEFAULT '[]'::jsonb,
    suggested_action      JSONB,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_workflows (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id           UUID REFERENCES subjects(id) ON DELETE SET NULL,
    workflow_type        TEXT NOT NULL,
    trigger_source       TEXT NOT NULL,
    idempotency_key      TEXT,
    status               TEXT NOT NULL DEFAULT 'queued',
    current_step         SMALLINT NOT NULL DEFAULT 0,
    max_steps            SMALLINT NOT NULL DEFAULT 8,
    input_payload        JSONB NOT NULL DEFAULT '{}'::jsonb,
    output_summary       JSONB NOT NULL DEFAULT '{}'::jsonb,
    pending_confirmation JSONB,
    error_code           TEXT,
    error_message        TEXT,
    retry_count          SMALLINT NOT NULL DEFAULT 0,
    started_at           TIMESTAMPTZ,
    completed_at         TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS agent_workflow_steps (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id   UUID NOT NULL REFERENCES agent_workflows(id) ON DELETE CASCADE,
    step_number   SMALLINT NOT NULL,
    phase         TEXT NOT NULL,
    tool_name     TEXT,
    tool_input    JSONB,
    tool_output   JSONB,
    status        TEXT NOT NULL,
    latency_ms    INTEGER,
    error_message TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workflow_id, step_number)
);

CREATE TABLE IF NOT EXISTS integration_connections (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider                TEXT NOT NULL,
    provider_account_email  TEXT,
    status                  TEXT NOT NULL DEFAULT 'disconnected',
    granted_scopes          JSONB NOT NULL DEFAULT '[]'::jsonb,
    access_token_encrypted  TEXT,
    refresh_token_encrypted TEXT,
    token_expires_at        TIMESTAMPTZ,
    last_synced_at          TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS sync_logs (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connection_id UUID NOT NULL REFERENCES integration_connections(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id       UUID REFERENCES study_plans(id) ON DELETE SET NULL,
    status        TEXT NOT NULL,
    events_created INTEGER NOT NULL DEFAULT 0,
    events_updated INTEGER NOT NULL DEFAULT 0,
    events_failed  INTEGER NOT NULL DEFAULT 0,
    error_details  JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
