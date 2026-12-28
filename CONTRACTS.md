# 08 — API, Module & Event Contracts — LearnMate AI

> **Document Version:** 1.0  
> **Mục đích:** Khóa hợp đồng giao tiếp (REST APIs cho M5 Frontend, Internal Service Contracts giữa M1–M4, và Domain Event Contracts) để toàn đội 5 người có thể **phát triển song song và mock độc lập** ngay từ Ngày 2.

---

## 1. Quy ước Chung cho REST API `[Confirmed]`

- **Base URL:** `/api/v1`
- **Authentication:** Mọi endpoint (trừ `/health` và `/integrations/google/callback`) bắt buộc có header:
  ```http
  Authorization: Bearer <supabase_access_token_jwt>
  ```
- **Idempotency:** Các endpoint tạo tác vụ AI / nộp bài / đồng bộ hỗ trợ header:
  ```http
  Idempotency-Key: <client-generated-uuid-v4>
  ```
- **Standard Success Envelope:**
  ```json
  {
    "success": true,
    "data": { },
    "meta": {
      "request_id": "req_8f9a2b1c",
      "timestamp": "2026-12-28T10:15:00Z"
    }
  }
  ```
- **Standard Error Envelope:**
  ```json
  {
    "success": false,
    "error": {
      "code": "ERR_DOC_SCAN_UNSUPPORTED",
      "message": "Tài liệu PDF không chứa lớp văn bản và vượt giới hạn OCR.",
      "retryable": false,
      "details": { "page_count": 42, "max_ocr_pages": 15 }
    },
    "meta": {
      "request_id": "req_8f9a2b1c",
      "timestamp": "2026-12-28T10:15:00Z"
    }
  }
  ```

---

## 2. REST API Contracts theo Module

### 2.1. Health & Auth/Profile (`M3` / `M5`)
| Method | Endpoint | Mô tả | Status Codes |
|---|---|---|---|
| `GET` | `/api/v1/health` | Kiểm tra sống của FastAPI & DB connection | `200`, `503` |
| `GET` | `/api/v1/profile` | Lấy `LearnerProfile` + danh sách `subjects` + `missing_fields` | `200`, `401` |
| `PUT` | `/api/v1/profile/onboarding` | Hoàn tất onboarding (lưu profile + tạo môn học đầu tiên) | `200`, `422` |
| `PATCH` | `/api/v1/profile` | Cập nhật profile, khung giờ rảnh, thời lượng/ngày | `200`, `422` |
| `POST` | `/api/v1/subjects` | Tạo môn học mới (`name`, `target_score`, `score_scale`, `exam_date`) | `201`, `422` |
| `PATCH` | `/api/v1/subjects/{subject_id}` | Cập nhật mục tiêu điểm / ngày thi của môn học (chỉ user được gọi) | `200`, `404` |
| `GET` | `/api/v1/subjects/{subject_id}/topics` | Lấy danh sách chủ đề kèm trạng thái `LearnerMastery` | `200`, `404` |

**Ví dụ Payload `PUT /api/v1/profile/onboarding`:**
```json
{
  "major": "Kinh tế học",
  "academic_year": 2,
  "preferred_language": "vi",
  "daily_study_minutes": 150,
  "weekly_availability": {
    "mon": [{"start": "19:30", "end": "22:00"}],
    "wed": [{"start": "19:30", "end": "22:00"}],
    "sat": [{"start": "08:30", "end": "11:30"}]
  },
  "initial_subject": {
    "name": "Kinh tế học vi mô",
    "target_score": 9.5,
    "score_scale": 10,
    "exam_date": "2027-01-04",
    "goal_note": "Ôn tập 4 chương cho kỳ thi cuối kỳ"
  }
}
```

### 2.2. Smart Document Intelligence (`M1`)
| Method | Endpoint | Mô tả | Status Codes |
|---|---|---|---|
| `POST` | `/api/v1/subjects/{subject_id}/materials` | Upload file (`multipart/form-data`: `file`), lưu Storage & kích hoạt pipeline nền | `202`, `400`, `413`, `415` |
| `GET` | `/api/v1/subjects/{subject_id}/materials` | Danh sách tài liệu của môn học kèm trạng thái xử lý | `200` |
| `GET` | `/api/v1/materials/{material_id}` | Chi tiết tài liệu, `MaterialSummary`, danh sách `topics` liên quan | `200`, `404` |
| `GET` | `/api/v1/materials/{material_id}/status` | Endpoint nhẹ để UI polling (`processing_status`, `processing_progress`, `error_code`) | `200`, `404` |
| `POST` | `/api/v1/materials/{material_id}/retry` | Thử xử lý lại tài liệu bị `failed` (kiểm tra `retry_count < 3`) | `202`, `409` |
| `GET` | `/api/v1/materials/{material_id}/chunks/{chunk_id}` | Xem nguyên văn 1 chunk nguồn (khi user bấm vào citation chip) | `200`, `404` |
| `DELETE` | `/api/v1/materials/{material_id}` | Xóa tài liệu khỏi Storage và cascade DB | `204`, `404` |

### 2.3. Adaptive Assessment Engine (`M2`)
| Method | Endpoint | Mô tả | Status Codes |
|---|---|---|---|
| `POST` | `/api/v1/assessments/generate` | Sinh bài kiểm tra (`diagnostic` / `practice` / `mini_test`) từ tài liệu/chủ đề *(có `Idempotency-Key`)* | `201`, `422`, `502` |
| `GET` | `/api/v1/subjects/{subject_id}/assessments` | Danh sách bài kiểm tra và lịch sử làm bài của môn học | `200` |
| `GET` | `/api/v1/assessments/{assessment_id}` | Chi tiết bài kiểm tra + câu hỏi (**ẨN `correct_option` & `explanation`** khi chưa nộp bài!) | `200`, `404` |
| `POST` | `/api/v1/assessments/{assessment_id}/attempts` | Bắt đầu một lần làm bài (`status = in_progress`) | `201`, `404` |
| `POST` | `/api/v1/attempts/{attempt_id}/submit` | Nộp đáp án -> Backend chấm điểm -> cập nhật Analytics -> trả kết quả & giải thích *(có `Idempotency-Key`)* | `200`, `409`, `422` |
| `GET` | `/api/v1/attempts/{attempt_id}/result` | Xem lại kết quả chi tiết, điểm theo chủ đề, đáp án đúng, giải thích & citations | `200`, `404` |

**Ví dụ Response `POST /api/v1/attempts/{attempt_id}/submit`:**
```json
{
  "success": true,
  "data": {
    "attempt_id": "att_123",
    "status": "submitted",
    "total_questions": 10,
    "correct_count": 7,
    "score_pct": 70.0,
    "scaled_score": 7.0,
    "topic_breakdown": [
      {
        "topic_id": "top_1",
        "topic_title": "Chương 1: Cung và Cầu",
        "correct": 3,
        "total": 3,
        "accuracy_pct": 100.0,
        "updated_mastery_status": "proficient",
        "confidence_level": "low"
      },
      {
        "topic_id": "top_2",
        "topic_title": "Chương 2: Độ co giãn",
        "correct": 1,
        "total": 4,
        "accuracy_pct": 25.0,
        "updated_mastery_status": "needs_focus",
        "confidence_level": "low"
      }
    ],
    "question_results": [
      {
        "question_id": "q_1",
        "selected_option": "B",
        "correct_option": "C",
        "is_correct": false,
        "explanation": "Khi giá tăng và cầu co giãn mạnh (|Ed| > 1), tổng doanh thu giảm.",
        "citation": { "material_id": "mat_1", "chunk_id": "chk_19", "page_number": 14 }
      }
    ],
    "triggered_workflow_id": "wf_456"
  }
}
```

### 2.4. AI Study Planner (`M3`)
| Method | Endpoint | Mô tả | Status Codes |
|---|---|---|---|
| `POST` | `/api/v1/subjects/{subject_id}/plans/generate` | Tạo bản kế hoạch đề xuất (`draft_proposed`) theo mục tiêu, deadline, lịch rảnh & mastery | `201`, `422` |
| `GET` | `/api/v1/subjects/{subject_id}/plans/current` | Trả về kế hoạch đang `active` và bản `draft_proposed` mới nhất (nếu có) kèm diff | `200` |
| `POST` | `/api/v1/plans/{plan_id}/confirm` | Người dùng xác nhận kế hoạch đề xuất -> chuyển `active` | `200`, `409` |
| `POST` | `/api/v1/plans/{plan_id}/reject` | Người dùng từ chối kế hoạch đề xuất -> giữ nguyên kế hoạch `active` | `200`, `409` |
| `PATCH` | `/api/v1/tasks/{task_id}/status` | Cập nhật trạng thái task (`in_progress`, `completed`, `missed`, `skipped`) | `200`, `404` |
| `GET` | `/api/v1/plans/{plan_id}/export.ics` | Xuất lịch học `active` ra file `.ics` chuẩn RFC 5545 | `200`, `404` |
| `GET` | `/api/v1/subjects/{subject_id}/plans/revisions` | Xem lịch sử thay đổi kế hoạch | `200` |

### 2.5. AI Tutor & Learning Companion (`M4`)
| Method | Endpoint | Mô tả | Status Codes |
|---|---|---|---|
| `POST` | `/api/v1/tutor/conversations` | Tạo cuộc trò chuyện mới gắn với `subject_id`, tùy chọn `scoped_material_ids`, `scoped_topic_id` | `201` |
| `GET` | `/api/v1/tutor/conversations` | Danh sách hội thoại của user (lọc theo `subject_id`) | `200` |
| `GET` | `/api/v1/tutor/conversations/{conv_id}/messages` | Lịch sử tin nhắn trong hội thoại | `200`, `404` |
| `POST` | `/api/v1/tutor/conversations/{conv_id}/messages` | Gửi câu hỏi (`content`, `mode`: `standard`/`simple`/`detailed`/`socratic`) -> trả lời grounded + `citations` + `suggested_action` | `200`, `422`, `502` |

### 2.6. Learning Analytics & Dashboard (`M3`)
| Method | Endpoint | Mô tả | Status Codes |
|---|---|---|---|
| `GET` | `/api/v1/subjects/{subject_id}/dashboard` | Payload tổng hợp 1-call cho Learning Dashboard (KPIs, today tasks, mastery snapshot, pending workflow proposals) | `200` |
| `GET` | `/api/v1/subjects/{subject_id}/analytics` | Dữ liệu đầy đủ cho trang Analytics (score trend, mastery matrix, task adherence, recent activities) | `200` |

### 2.7. Central Learning Orchestrator (`M4`)
| Method | Endpoint | Mô tả | Status Codes |
|---|---|---|---|
| `POST` | `/api/v1/workflows/run` | Kích hoạt workflow từ ý định người dùng (ví dụ *"Giúp tôi chuẩn bị ôn thi từ tài liệu vừa tải"*) *(có `Idempotency-Key`)* | `202`, `422` |
| `GET` | `/api/v1/workflows/{workflow_id}` | Trạng thái workflow, danh sách bước đã chạy, kết quả và `pending_confirmation` (nếu có) | `200`, `404` |
| `POST` | `/api/v1/workflows/{workflow_id}/confirm` | Người dùng duyệt/từ chối hành động đang `waiting_confirmation` (`decision: "approve" | "reject"`) | `200`, `409` |
| `GET` | `/api/v1/workflows` | Lịch sử các workflow gần đây của user | `200` |

### 2.8. Integrations (`M5` — Conditional MVP)
| Method | Endpoint | Mô tả | Status Codes |
|---|---|---|---|
| `GET` | `/api/v1/integrations` | Danh sách tích hợp, trạng thái kết nối, scopes và `SyncLog` gần nhất | `200` |
| `POST` | `/api/v1/integrations/google/authorize` | Sinh OAuth authorization URL kèm CSRF `state` | `200`, `503` (nếu feature flag tắt) |
| `GET` | `/api/v1/integrations/google/callback` | Nhận OAuth code, đổi token, mã hóa lưu DB, redirect về `/settings` | `302` |
| `POST` | `/api/v1/integrations/google/sync` | Đồng bộ các task chưa hoàn thành của `active` plan lên Google Calendar *(yêu cầu `confirmed: true`)* | `200`, `401`, `502` |
| `DELETE` | `/api/v1/integrations/google` | Ngắt kết nối & xóa encrypted tokens | `204` |

---

## 3. Internal Python Service Contracts (Cho phát triển song song M1–M4) `[Confirmed]`

Mỗi module phải cung cấp một lớp Service rõ kiểu (Pydantic DTOs) để **Orchestrator (M4)** và các module khác gọi mà **không cần biết chi tiết SQL bên trong**:

```python
# M1 — DocumentService Contract
class DocumentServiceProtocol(Protocol):
    async def get_ready_materials(self, user_id: UUID, subject_id: UUID) -> list[MaterialDTO]: ...
    async def get_subject_topics(self, user_id: UUID, subject_id: UUID) -> list[TopicDTO]: ...
    async def retrieve_chunks(
        self, user_id: UUID, subject_id: UUID, query: str,
        top_k: int = 6, material_ids: list[UUID] | None = None,
        topic_ids: list[UUID] | None = None, min_similarity: float = 0.45
    ) -> list[RetrievedChunkDTO]: ...

# M2 — AssessmentService Contract
class AssessmentServiceProtocol(Protocol):
    async def generate_assessment(
        self, user_id: UUID, subject_id: UUID, assessment_type: Literal["diagnostic", "practice", "mini_test"],
        topic_ids: list[UUID] | None, question_count: int = 10, workflow_id: UUID | None = None
    ) -> AssessmentDTO: ...
    async def get_recent_attempts(self, user_id: UUID, subject_id: UUID, limit: int = 10) -> list[AttemptSummaryDTO]: ...

# M3 — AnalyticsService & PlannerService Contracts
class AnalyticsServiceProtocol(Protocol):
    async def update_mastery_from_attempt(self, user_id: UUID, attempt_id: UUID) -> list[MasteryChangeDTO]: ...
    async def get_mastery_map(self, user_id: UUID, subject_id: UUID) -> list[TopicMasteryDTO]: ...
    async def record_activity(self, user_id: UUID, subject_id: UUID | None, activity_type: str, ref_id: UUID | None, payload: dict) -> None: ...

class PlannerServiceProtocol(Protocol):
    async def propose_plan(
        self, user_id: UUID, subject_id: UUID, trigger_reason: str, workflow_id: UUID | None = None
    ) -> StudyPlanProposalDTO: ...
    async def get_active_plan(self, user_id: UUID, subject_id: UUID) -> StudyPlanDTO | None: ...
    async def detect_missed_tasks(self, user_id: UUID, subject_id: UUID) -> list[StudyTaskDTO]: ...

# M4 — TutorService Contract
class TutorServiceProtocol(Protocol):
    async def answer_question(
        self, user_id: UUID, conversation_id: UUID, content: str, mode: Literal["standard", "simple", "detailed", "socratic"]
    ) -> TutorReplyDTO: ...
```

---

## 4. Internal Domain Event Contracts `[Confirmed]`

Hệ thống sử dụng một `EventEnvelope` thống nhất cho mọi sự kiện nội bộ giữa các module:

```json
{
  "event_id": "evt_uuid",
  "event_type": "assessment.submitted",
  "occurred_at": "2026-12-28T10:30:00Z",
  "user_id": "usr_uuid",
  "subject_id": "sub_uuid",
  "correlation_id": "req_or_wf_uuid",
  "payload": {}
}
```

| Event Type | Producer | Consumers | Payload bắt buộc | Hành động kích hoạt |
|---|---|---|---|---|
| `document.processed` | M1 (`DocumentService`) | Analytics (M3), Orchestrator (M4) | `{material_id, topic_ids[], chunk_count, status}` | Ghi `LearningActivity`; nếu user chưa có diagnostic assessment cho môn này, Orchestrator tạo gợi ý/chuẩn bị Diagnostic Quiz. |
| `assessment.submitted` | M2 (`AssessmentService`) | Analytics (M3) -> Orchestrator (M4) | `{attempt_id, assessment_id, assessment_type, score_pct, topic_breakdown[]}` | M3 tính lại `LearnerMastery` (đồng bộ ngay trước khi trả API); sau đó phát `mastery.updated` để Orchestrator đánh giá có cần đề xuất re-plan không. |
| `mastery.updated` | M3 (`AnalyticsService`) | Orchestrator (M4) | `{attempt_id, changed_topics[{topic_id, old_status, new_status, score_delta}]}` | Nếu có chủ đề đổi trạng thái hoặc chênh lệch `>= 15 điểm`, Orchestrator gọi `PlannerService.propose_plan` tạo `draft_proposed` chờ user duyệt. |
| `task.missed` | M3 (`PlannerService`) | Analytics (M3), Orchestrator (M4) | `{task_id, plan_id, topic_id, priority_score}` | Ghi `LearningActivity`; nếu đủ ngưỡng re-plan (`priority_score >= 60` hoặc `>= 2` missed tasks), Orchestrator đề xuất bản kế hoạch mới (`draft_proposed`). |
| `plan.confirmed` | M3 (`PlannerService`) | Analytics (M3), Integrations (M5) | `{plan_id, previous_plan_id, task_count}` | Ghi `StudyPlanRevision` & `LearningActivity`; đánh dấu trạng thái sẵn sàng đồng bộ Calendar (không tự push khi user chưa bấm sync). |
| `calendar.sync_requested` | M5 (`IntegrationService`) | Integrations Worker (M5) | `{connection_id, plan_id, user_confirmed: true}` | Thực thi đồng bộ Google Calendar và ghi `SyncLog`. |
