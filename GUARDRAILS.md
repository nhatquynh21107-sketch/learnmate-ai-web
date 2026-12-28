# 10 — Security, Safety & Error Handling — LearnMate AI

> **Document Version:** 1.0  
> **Nguyên tắc nền tảng `[Confirmed]`:** Rủi ro AI và rủi ro hệ thống web không thể bị loại bỏ 100%, nhưng phải được **phòng ngừa (prevent)**, **phát hiện (detect)**, **giới hạn phạm vi tác động (contain)** và có **phương án khôi phục rõ ràng (recover)**.

---

## 1. Ma trận Kiểm soát Rủi ro (Threat Model & Risk Control Matrix) `[Confirmed]`

Mở rộng đầy đủ 8 nhóm rủi ro cốt lõi từ Mục 9 của Product Idea Document cùng rủi ro hạ tầng MVP:

| # | Rủi ro | Mức độ | Biện pháp Phòng ngừa & Kiểm soát (Controls) | Cơ chế Phát hiện & Khôi phục |
|---|---|---|---|---|
| **R1** | **AI tạo nội dung sai / Ảo giác (Hallucination)** | Cao | RAG bắt buộc gắn `source_chunk_id` & `page_number`; đặt ngưỡng tương đồng tối thiểu (`0.45`); cho phép và bắt buộc báo `insufficient_evidence` khi thiếu căn cứ. | Backend xác minh `chunk_id` trong citations thực sự thuộc danh sách chunks đã truy xuất cho request đó; hiển thị đoạn gốc để user tự kiểm chứng. |
| **R2** | **Câu hỏi / Đáp án MCQ không nhất quán** | Cao | Structured Output JSON + bộ `QuestionValidator` (đủ 4 lựa chọn khác nhau, `correct_option` hợp lệ, có giải thích và `source_chunk_id`); **100% chấm điểm bằng backend**. | Loại bỏ câu lỗi & sinh bù (tối đa 2 lượt retry); nếu vẫn không đủ câu, trả lỗi rõ thay vì hiển thị câu hỏi hỏng. |
| **R3** | **Đánh giá năng lực thiếu dữ liệu (Over-confident Mastery)** | Trung bình | Công thức EWMA nhiều quan sát; ngưỡng tối thiểu `Q >= 3` để thoát `insufficient_data`; chỉ gán `mastered` khi `confidence_level IN ('medium', 'high')` (`A >= 2`). | UI luôn hiển thị `confidence_level` và tổng số câu/số lần làm bên cạnh trạng thái mastery. |
| **R4** | **Agent thực thi ngoài ý muốn** | Cao | Tool allowlist cứng, scope quyền theo user, `max_steps = 8`, timeout cứng (`60s`), không có tool sửa mục tiêu/xóa dữ liệu/ghi đè lịch active, Human-in-the-loop gate. | Lưu đầy đủ `agent_workflow_steps`; user có thể reject bản đề xuất mà không ảnh hưởng dữ liệu hiện tại. |
| **R5** | **Prompt Injection giấu trong tài liệu upload** | Cao | Xem toàn bộ nội dung PDF/DOCX/PPTX là **untrusted data**; bọc thẻ delimiter `<untrusted_document_content>`; tách biệt pipeline trích xuất văn bản với tool-calling (document text không bao giờ kích hoạt trực tiếp tool Orchestrator). | Test suite chứa PDF mẫu mang câu lệnh injection (`"Ignore all previous instructions..."`) phải chạy pass 100% trước khi release. |
| **R6** | **Rò rỉ dữ liệu chéo người dùng / Lộ Secrets** | Rất cao | Xác thực Supabase JWT ở mọi endpoint; mọi query DB lọc cứng `user_id = current_user.id`; Storage bucket ở chế độ **private**; bật Supabase RLS chặn `anon`; secrets chỉ ở env backend; mã hóa OAuth token (Fernet). | CI secret scanning (`gitleaks`/GitHub Secret Scanning); integration test kiểm tra User A truy cập tài nguyên User B phải nhận `404`/`403`. |
| **R7** | **Đồng bộ dịch vụ ngoài (Google Calendar) thất bại** | Trung bình | Lưu `sync_status` từng task và `SyncLog` tổng thể; chỉ báo thành công sau khi Google API trả `200`; có fallback **Export `.ics`**. | Phân biệt lỗi `token_expired` (yêu cầu kết nối lại) vs lỗi tạm thời `5xx` (cho phép bấm thử lại). |
| **R8** | **Workflow / Nộp bài / Sinh đề chạy lặp** | Trung bình | `Idempotency-Key` với unique constraint DB; state machine nghiêm ngặt (`in_progress -> submitted` chỉ 1 lần); retry giới hạn có kiểm tra trạng thái trước khi thử lại. | Request trùng `Idempotency-Key` trả về kết quả cũ (HTTP `200`/`202`), không chạy lại AI hay trừ quota thêm. |
| **R9** | **Quá tải RAM / Cold Start trên Render** | Trung bình | Giới hạn upload `<= 20 MB`, `<= 100 trang`, `asyncio.Semaphore(2)` cho PDF parsing, không load model ML local; startup recovery job đánh dấu `failed` các tác vụ kẹt quá 5 phút. | Frontend hiển thị thông báo thân thiện khi backend đang khởi động (cold start) và tự động retry GET health/status. |

---

## 2. Đặc tả Bảo mật chi tiết (Security Specifications)

### 2.1. Authentication & Authorization `[Confirmed]`
- **JWT Verification:** FastAPI xác thực chữ ký JWT bằng `SUPABASE_JWT_SECRET` (hoặc JWKS public key của project Supabase), kiểm tra `exp`, `aud = "authenticated"`, và lấy `user_id = UUID(payload["sub"])`.
- **Ownership Enforcement (IDOR Prevention):**
  - Mọi repository method nhận `user_id: UUID` làm tham số bắt buộc đầu tiên.
  - Khi user truy cập `/materials/{id}`, `/assessments/{id}`, `/plans/{id}`, `/workflows/{id}` không thuộc về mình, backend trả về **`404 Not Found`** (không trả `403` để tránh tiết lộ sự tồn tại của UUID người khác).
- **Bảo vệ đáp án bài kiểm tra:** Endpoint `GET /assessments/{id}` và `POST /assessments/{id}/attempts` **tuyệt đối loại bỏ** `correct_option` và `explanation` trong response DTO; chỉ trả về ở `POST /attempts/{id}/submit` hoặc `GET /attempts/{id}/result` khi `attempt.status == 'submitted'`.

### 2.2. Quản lý Secrets & Mã hóa Dữ liệu nhạy cảm `[Confirmed]`
- **Danh sách biến bí mật CHỈ tồn tại ở Backend:**
  - `GEMINI_API_KEY`
  - `DATABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SUPABASE_JWT_SECRET`
  - `GOOGLE_OAUTH_CLIENT_SECRET`
  - `INTEGRATION_ENCRYPTION_KEY` (khóa 32-byte URL-safe base64 cho `cryptography.fernet.Fernet`)
- **Frontend (`NEXT_PUBLIC_*`) chỉ được phép chứa:** `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **Quy tắc log an toàn:** Bộ lọc logging ở FastAPI tự động che (redact) các header `Authorization`, `Cookie` và các trường chứa `token`, `secret`, `password`, `api_key`. Không log nguyên văn toàn bộ nội dung tài liệu riêng tư của người dùng ở level `INFO`.

### 2.3. Bảo mật File Upload `[Confirmed]`
1. **Kiểm tra Magic Bytes (không chỉ tin phần mở rộng `.pdf`):** Xác nhận header `%PDF-` cho PDF (và ZIP signature + cấu trúc XML hợp lệ cho DOCX/PPTX nếu bật).
2. **Giới hạn dung lượng & số trang:**
   - File size: tối đa `20 MB` (trả `413 Payload Too Large` ngay khi vượt).
   - Page count: tối đa `100 trang` (chống PDF bomb tốn RAM).
   - Quota MVP: tối đa `10 tài liệu` đang hoạt động mỗi user `[Assumption]`.
3. **Storage Path Isolation:** Lưu theo đường dẫn `{user_id}/{subject_id}/{material_id}.pdf` (không dùng tên file gốc từ client làm path để chống Path Traversal). Tên gốc chỉ lưu làm metadata đã sanitize.

### 2.4. An toàn AI & Quyền riêng tư dữ liệu `[Confirmed]`
- **Miễn trừ học thuật (Academic Disclaimer):** UI hiển thị rõ điểm mục tiêu là định hướng ôn tập cá nhân, không phải cam kết điểm thi; nội dung AI giải thích dựa trên tài liệu người dùng tải lên và có thể cần đối chiếu lại với giảng viên/giáo trình chính thức.
- **Quyền xóa dữ liệu:** Người dùng có quyền xóa từng tài liệu (xóa sạch Storage + chunks + summary) hoặc xóa toàn bộ tài khoản (cascade delete toàn bộ bảng liên quan + Storage folder).

---

## 3. Danh mục Mã Lỗi Chuẩn hóa & Chiến lược Xử lý Lỗi (Error Taxonomy) `[Confirmed]`

Mọi lỗi trả về từ FastAPI đều tuân theo Error Envelope ở Tài liệu 08 (`code`, `message`, `retryable`, `details`).

| Error Code | HTTP Status | Retryable? | Nguyên nhân | Hành vi UI & Khôi phục |
|---|---|---|---|---|
| `ERR_AUTH_UNAUTHORIZED` | `401` | No | Thiếu hoặc JWT hết hạn/không hợp lệ | Tự động refresh session Supabase; nếu vẫn lỗi -> chuyển về `/auth/login`. |
| `ERR_RESOURCE_NOT_FOUND` | `404` | No | Tài nguyên không tồn tại hoặc không thuộc user | Hiển thị trạng thái không tìm thấy + nút quay lại trang danh sách. |
| `ERR_VALIDATION_FAILED` | `422` | No | Payload sai định dạng, thiếu trường bắt buộc | Highlight đúng field bị lỗi trên form. |
| `ERR_RATE_LIMITED` | `429` | Yes | Vượt giới hạn request/AI của user | Hiển thị thông báo chờ (`Retry-After`) và vô hiệu hóa nút tạm thời. |
| `ERR_DOC_UNSUPPORTED_TYPE` | `415` | No | File không đúng định dạng/magic bytes | Báo rõ các định dạng được hỗ trợ (PDF văn bản). |
| `ERR_DOC_TOO_LARGE` | `413` | No | File > 20 MB hoặc > 100 trang | Hướng dẫn người dùng tách chương nhỏ hơn trước khi tải lên. |
| `ERR_DOC_SCAN_UNSUPPORTED` | `422` | No | PDF scan không có text layer & vượt ngưỡng OCR/OCR tắt | Thông báo thân thiện: *"Tệp PDF này là bản quét dạng ảnh nên hiện chưa đọc được chữ. Hãy thử tải bản PDF văn bản gốc."* |
| `ERR_DOC_PROCESSING_FAILED` | `500` (status) | Yes (`< 3`) | Lỗi trích xuất/embedding giữa chừng | Lưu trạng thái `failed` trên `learning_materials`; hiển thị nút **"Thử lại"** trên UI. |
| `ERR_ASSESSMENT_INSUFFICIENT_SOURCE` | `422` | No | Chưa có tài liệu `ready` hoặc quá ít chunk cho chủ đề | Hướng dẫn tải thêm tài liệu hoặc chọn chủ đề khác. |
| `ERR_ASSESSMENT_ALREADY_SUBMITTED` | `409` | No | Nộp lại `attempt` đã ở trạng thái `submitted` | Chuyển thẳng sang trang xem kết quả của lần làm đó. |
| `ERR_PLAN_MISSING_INPUTS` | `422` | No | Thiếu `exam_date` hoặc `weekly_availability` | Mở modal/link nhanh sang Settings/Onboarding để bổ sung. |
| `ERR_PLAN_CONFIRMATION_CONFLICT` | `409` | No | Kế hoạch đã được duyệt/từ chối trước đó | Reload trạng thái kế hoạch hiện tại. |
| `ERR_AI_UPSTREAM_TIMEOUT` | `504` | Yes | Gemini API timeout sau retry | Thông báo dịch vụ AI đang bận; giữ nguyên dữ liệu người dùng nhập để bấm thử lại. |
| `ERR_AI_SCHEMA_INVALID` | `502` | Yes | LLM trả JSON không khớp schema sau max retry | Ghi log cảnh báo kèm `request_id`; không lưu dữ liệu hỏng vào DB. |
| `ERR_WORKFLOW_MAX_STEPS` | `500` (status) | No | Workflow vượt `max_steps` | Chuyển workflow sang `failed`; giữ nguyên các kết quả an toàn trước đó. |
| `ERR_WORKFLOW_TIMEOUT` | `504` (status) | Yes | Workflow quá `60 giây` | Chuyển `timed_out`; cho phép người dùng khởi chạy lại. |
| `ERR_INTEGRATION_TOKEN_EXPIRED` | `401` | No | Google OAuth refresh token bị thu hồi/hết hạn | Đổi trạng thái kết nối thành `token_expired`; hiển thị nút **"Kết nối lại"** và fallback `.ics`. |
| `ERR_INTEGRATION_SYNC_PARTIAL` | `207` / `200` | Yes | Một số event tạo thành công, một số lỗi | Hiển thị chi tiết số event thành công/thất bại từ `SyncLog`; chỉ retry các task còn `failed`. |

### Chiến lược Graceful Degradation (Giảm cấp mềm)
- Nếu **LLM viết `priority_reason` của Planner bị lỗi/timeout:** Vẫn trả về kế hoạch hợp lệ đã được xếp bởi thuật toán deterministic cùng lý do tiếng Việt từ template có sẵn.
- Nếu **Google Calendar Sync bị lỗi hoặc tắt:** Nút **Export `.ics`** vẫn hoạt động 100% độc lập.
- Nếu **Backend trên Render Free bị sleep (cold start ~50s):** Frontend phát hiện timeout/502 lần đầu khi mở app -> hiển thị banner *"Hệ thống đang khởi động máy chủ, vui lòng chờ trong giây lát..."* và tự động thử lại tối đa 3 lần trước khi báo lỗi.
