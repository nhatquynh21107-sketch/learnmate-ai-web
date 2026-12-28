# 12 — Team Execution Plan, Governance, Decision Log & MVP Sign-Off — LearnMate AI

> **Document Version:** 1.0  
> **Mục đích:** Hoàn thiện bộ 12 đầu ra đặc tả từ Mục 11, 12, 13 và 14 của Product Idea Document — chốt phân công 5 thành viên (M1–M5), quy trình Git/Schema Governance, lịch trình 14 ngày MVP, Sổ theo dõi Quyết định (`[Confirmed]`/`[Assumption]`/`[TBD]`) và Bảng nghiệm thu Demo.

---

## 1. Tổ chức Nhóm & Phân công Sở hữu (5 Thành viên: M1–M5) `[Confirmed]`

| Thành viên | Phạm vi phụ trách | Modules / Thư mục sở hữu | Đầu ra chính (Deliverables) |
|---|---|---|---|
| **M1** | **Document Intelligence** | `backend/app/modules/documents/` | Upload API + Storage integration, PyMuPDF extractor, Chunking + `pgvector` embedding, Topic & Summary generator, RAG retrieval service, conditional OCR/DOCX, unit/integration tests. |
| **M2** | **Assessment Engine** | `backend/app/modules/assessments/` | MCQ generator prompt + `QuestionValidator`, Assessment/Attempt APIs, deterministic backend grading, topic breakdown, explanation + citations, idempotency, unit/integration tests. |
| **M3** | **Planner & Analytics** | `backend/app/modules/profiles/`, `analytics/`, `planner/` | Onboarding & Learner Profile APIs, `LearnerMastery` EWMA engine, `LearningActivity` logger, Deterministic Slot Packing Scheduler, Re-plan proposal & confirmation flow, `.ics` export, Dashboard/Analytics APIs, tests. |
| **M4** | **Orchestrator & AI Tutor** | `backend/app/modules/orchestrator/`, `tutor/`, `events/`, `infrastructure/llm` | Unified Gemini Gateway, Central Orchestrator state machine (`Perceive->Adapt`), Tool Registry & Allowlist, Event dispatcher, AI Tutor RAG + Socratic + Citations + Mini-Test suggestion, safety/injection tests. |
| **M5** | **Frontend & Integration** | `frontend/` + `backend/app/modules/integrations/` | Next.js App Router workspace (10 màn hình responsive), Supabase Auth UI, API client + React Query polling, Google Calendar OAuth & Sync UI/backend (conditional), Vercel deployment. |
| **Integration Owner** *(Chỉ định 1 người trong M1–M5, khuyến nghị M4 hoặc M3 `[TBD]`)* | **Technical Integration Owner** | `backend/app/migrations/`, `app/core/`, `.github/workflows/` | Quản trị shared DB schema & Alembic migrations, duyệt PR chạm contracts/shared core, điều phối cổng cắt Ngày 10, quản trị Render/Supabase production deploy. |

---

## 2. Quy tắc Git, PR & Quản trị Thay đổi Schema (Governance) `[Confirmed]`

### 2.1. Chiến lược Nhánh (Branching Strategy)
- `main`: Luôn sẵn sàng deploy Production (Vercel + Render). Chỉ merge qua PR từ `develop` hoặc hotfix đã pass CI + review.
- `develop`: Nhánh tích hợp hằng ngày của cả 5 thành viên.
- Feature branches: `feat/m1-pdf-chunking`, `feat/m2-mcq-grading`, `feat/m3-mastery-planner`, `feat/m4-orchestrator-loop`, `feat/m5-dashboard-ui`, `fix/...`, `chore/migration-...`.

### 2.2. Quy tắc Bắt buộc khi Làm việc Song song
1. **Contract-First (Ngày 1–2):** Toàn đội thống nhất xong `07-database-schema-and-erd.md` và `08-api-module-and-event-contracts.md` trước khi mở nhánh feature. M5 có thể dựng UI ngay với mock JSON bám sát contract.
2. **Cấm tự ý sửa Shared Schema `[Confirmed]`:** Mọi thay đổi bảng/cột trong DB phải tạo PR migration riêng, gắn tag **Technical Integration Owner** review, cập nhật tài liệu `07` & `08`, và thông báo trên kênh chung của nhóm trước khi merge.
3. **Code Review & CI Gate:** Mọi PR vào `develop`/`main` cần tối thiểu `1` reviewer phê duyệt + `100%` CI checks xanh (`secret-scan`, `backend-ci`, `frontend-ci`).
4. **Quy tắc AI Coding Agent `[Confirmed]`:** Các thành viên sử dụng AI coding agent phải đưa bộ tài liệu đặc tả này vào ngữ cảnh; AI agent được phép đề xuất cải tiến nhưng **không được tự ý thay đổi** các quyết định đã gắn nhãn `[Confirmed]`.

---

## 3. Kế hoạch Triển khai MVP 14 Ngày (Sprint Schedule) `[Assumption]`

| Mốc thời gian | Trọng tâm | Hoạt động chính của từng thành viên | Cổng kiểm tra (Checkpoint) |
|---|---|---|---|
| **Ngày 1–2** | **Setup, Verification & Baseline** | Chốt các mục `[TBD]` (model Gemini, Render tier, Calendar/OCR scope); Integration Owner dựng repo monorepo, CI, Supabase + `001_initial_schema` migration, Auth middleware & healthcheck; M5 dựng Next.js shell + Supabase Auth. | `/health` chạy trên staging; Đăng ký/Đăng nhập hoạt động; Contracts khóa. |
| **Ngày 3–5** | **Core Modules Build (Song song)** | **M1:** Upload -> PyMuPDF -> Chunk -> Embed -> Summary.<br>**M2:** Sinh MCQ + Validator + Grading.<br>**M3:** Onboarding/Profile + Mastery EWMA + Slot Scheduler.<br>**M4:** Gemini Gateway + Tutor RAG + Orchestrator skeleton.<br>**M5:** Landing, Auth, Onboarding, Document & Assessment UI. | Mỗi module pass unit test & integration test nội bộ trên nhánh riêng. |
| **Ngày 6–8** | **Vertical Slice Integration** | Ghép nối dữ liệu thực tế: M1 `document.processed` -> M4 Orchestrator -> M2 Diagnostic Quiz -> M3 Mastery + Study Plan Proposal -> M5 Dashboard/Planner/Tutor UI. | Chạy được trọn vẹn 1 vòng lặp đầu-cuối (Upload -> Quiz -> Plan -> Tutor) trên local/staging. |
| **Ngày 9–10** | **Adapt Loop + Conditional Features + Cut-line** | Hoàn thiện Mini-Test -> `mastery.updated` -> Re-plan Proposal -> User Confirm; hoàn thiện Analytics UI; đánh giá Google Calendar OAuth / OCR / DOCX. | **CỔNG QUYẾT ĐỊNH NGÀY 10:** Chốt GO/NO-GO cho Google Calendar, OCR, DOCX/PPTX. |
| **Ngày 11–12** | **Hardening, Safety & E2E Testing** | Chạy bộ test an toàn (IDOR, Prompt Injection, Insufficient Evidence, Idempotency, Cold Start); sửa bug tích hợp; kiểm tra responsive trên mobile/desktop. | Pass 100% Security/Safety checklist & 12 Acceptance Criteria trên staging. |
| **Ngày 13–14** | **Production Deploy & Demo Rehearsal** | Deploy Production (Vercel + Render + Supabase); nạp bộ 4 chương PDF demo mẫu; diễn tập kịch bản 8 bước trên 2 thiết bị khác nhau; backup DB trước demo. | **MVP Ready for Sign-Off!** |

---

## 4. Sổ theo dõi Quyết định & Vấn đề cần Xác nhận (Master Decision Log)

Tổng hợp đầy đủ từ Mục 14 của Product Idea Document và các giả định kỹ thuật trong bộ đặc tả (cần khóa vào **Cuối Ngày 2**):

| ID | Nội dung quyết định | Trạng thái | Phương án mặc định hiện tại | Hành động xác nhận cần làm & Owner |
|---|---|---|---|---|
| **DEC-01** | Tên sản phẩm **LearnMate AI** | `[TBD]` | Dùng `LearnMate AI` cho toàn bộ UI & repo | Kiểm tra domain/khả năng sử dụng thương hiệu nếu public lâu dài (All Team). |
| **DEC-02** | Phạm vi ngành/môn học demo MVP | `[TBD]` | Bộ tài liệu mẫu 4 chương môn *Kinh tế học vi mô* (tiếng Việt) | Chốt chính xác 4 file PDF văn bản chuẩn để dùng xuyên suốt dev, eval & demo (M1 + All). |
| **DEC-03** | Model Gemini chính & Embedding | `[Assumption]` | `gemini-2.5-flash` + `gemini-embedding-001` (`768` dim MRL) | Test thực tế latency, JSON schema, function calling tiếng Việt và quota API key (M4). |
| **DEC-04** | Gói Supabase (`pgvector` + Storage) | `[Confirmed - Free]` | Supabase Free (500 MB DB, 1 GB Storage) với `vector(768)` | Xác nhận bật `pgvector`, RLS và connection pooler (Integration Owner). |
| **DEC-05** | Gói Render Backend Hosting | `[TBD]` | Free cho tuần 1; khuyến nghị **Starter ($7/mo)** cho tuần 2 Demo | Chốt ngân sách Starter hay giữ Free + xử lý UI cold start (Integration Owner). |
| **DEC-06** | Google Calendar Sync trong MVP | `[Conditional / TBD]` | Feature flag `FEATURE_GOOGLE_CALENDAR_ENABLED`, luôn có fallback `.ics` | Kiểm tra GCP OAuth Consent Screen (chế độ Testing / Test Users) trước Ngày 6; chốt tại Ngày 10 (M5). |
| **DEC-07** | OCR cho tài liệu PDF scan | `[Conditional / TBD]` | Mặc định tắt; nếu bật dùng Gemini Vision giới hạn `<= 15 trang` | Đánh giá chi phí & tốc độ trên 1 PDF scan tiếng Việt trước Ngày 8; chốt tại Ngày 10 (M1). |
| **DEC-08** | Adaptive Mastery Logic | `[Assumption]` | Recency-weighted EWMA ($\alpha=0.45$), `Q < 3 -> insufficient_data`, `mastered` cần `confidence >= medium` (`A >= 2`) | Review & ký duyệt công thức và ngưỡng trong `04-functional-requirements-and-business-logic.md` (M3 + M2 + M4). |
| **DEC-09** | Technical Integration Owner | `[TBD]` | Chưa gán tên người cụ thể | Chỉ định 1 thành viên (khuyến nghị M4 hoặc M3) làm Integration Owner ngay Ngày 1 (All Team). |
| **DEC-10** | Email Confirmation của Supabase Auth | `[TBD]` | Tắt xác nhận email bắt buộc trong MVP demo để người dùng test nhanh | Xác nhận với giảng viên/reviewer xem có cần verify email khi đăng ký không (M5). |

---

## 5. Bảng Nghiệm thu MVP & Kịch bản Demo Sign-Off `[Confirmed]`

### 5.1. Kịch bản Kiểm chứng Demo 8 bước ("Help me prepare for my exam and work toward my target score.")
| Bước | Hành động trình diễn | Bằng chứng dữ liệu cần chỉ ra khi demo | Kết quả |
|---|---|---|---|
| **1** | Đăng nhập + Onboarding (môn Kinh tế vi mô, mục tiêu `9.5/10`, thi sau 7 ngày, lịch rảnh). | Bản ghi `LearnerProfile` & `Subject` đã lưu; các trường bỏ trống hiển thị rõ chưa đủ thông tin. | `[ ] Pass` |
| **2** | Tải lên 4 chương PDF. | File nằm trong Supabase Storage; thanh tiến trình cập nhật thực tế từ `uploaded` -> `ready`. | `[ ] Pass` |
| **3** | Mở Document Workspace xem tóm tắt & cấu trúc chương. | Hiển thị 4 chủ đề và tóm tắt có chip trang nguồn `[Trang X]`. | `[ ] Pass` |
| **4** | Chạy Orchestrator tạo bài kiểm tra đầu vào -> làm & nộp bài. | Backend chấm điểm chính xác; hiển thị giải thích từng câu kèm `source_chunk` & trang gốc. | `[ ] Pass` |
| **5** | Mở Analytics / Dashboard xem kết quả chẩn đoán. | Chủ đề sai nhiều chuyển `needs_focus` với `confidence = low` (không kết luận vội `mastered`). | `[ ] Pass` |
| **6** | Xem đề xuất lịch ôn tập 7 ngày từ Planner -> bấm Xác nhận. | Lịch nằm đúng khung giờ rảnh, có `priority_reason`; chuyển từ `draft_proposed` -> `active`. | `[ ] Pass` |
| **7** | Vào AI Tutor hỏi khái niệm ở chương yếu -> hỏi thêm 1 câu ngoài tài liệu -> bấm gợi ý Mini-Test. | Câu trong tài liệu có trích dẫn trang chuẩn; câu ngoài tài liệu báo `insufficient_evidence`; bấm 1 click mở Mini-Test 5 câu. | `[ ] Pass` |
| **8** | Nộp Mini-Test đạt điểm cao hơn -> quay lại Dashboard/Planner. | Điểm & Mastery cập nhật; **Orchestrator tự động tạo bản đề xuất điều chỉnh lịch mới (`draft_proposed`)** chờ user duyệt mà không ghi đè lịch cũ. | `[ ] Pass` |

### 5.2. Bảng Sign-Off 12 Tiêu chí Nghiệm thu MVP
| AC-ID | Tiêu chí nghiệm thu | Phương pháp kiểm chứng | Trạng thái |
|---|---|---|---|
| **AC-01** | Public HTTPS URL truy cập được từ thiết bị khác | Mở URL Vercel từ 4G điện thoại & laptop khác | `[ ]` |
| **AC-02** | Đăng ký, đăng nhập & phân tách dữ liệu theo tài khoản | Test 2 tài khoản A & B; verify IDOR trả `404` | `[ ]` |
| **AC-03** | Upload tài liệu lưu bền vững file gốc & metadata | Kiểm tra Supabase Storage & bảng `learning_materials` | `[ ]` |
| **AC-04** | Trích xuất nội dung hỗ trợ & hiển thị trạng thái xử lý | Kiểm tra `document_chunks` & UI status polling | `[ ]` |
| **AC-05** | AI sinh câu hỏi từ tài liệu có trích dẫn nguồn phù hợp | Verify `source_chunk_id` & `source_page` trên UI | `[ ]` |
| **AC-06** | Backend chấm điểm xác định theo answer key | Unit test + verify response `submit` không gọi LLM | `[ ]` |
| **AC-07** | Lưu kết quả & cập nhật Dashboard / Learner Profile | Kiểm tra `assessment_attempts`, `learner_mastery`, Dashboard | `[ ]` |
| **AC-08** | Planner tạo lịch từ mục tiêu, deadline & lịch rảnh | Kiểm tra slot nằm trong `weekly_availability` & `< exam_date` | `[ ]` |
| **AC-09** | Tutor trả lời grounded & nêu rõ khi thiếu bằng chứng | Test 1 câu trong file + 1 câu ngoài file | `[ ]` |
| **AC-10** | Orchestrator điều phối `>= 1` workflow nhiều bước & kiểm chứng tool | Xem `agent_workflows` & `agent_workflow_steps` | `[ ]` |
| **AC-11** | Xử lý lỗi, trạng thái workflow & giới hạn retry | Test giả lập lỗi LLM/PDF & kiểm tra `retry_count` | `[ ]` |
| **AC-12** | Không lộ API keys / secrets ở frontend hoặc Git repo | CI `gitleaks` xanh + kiểm tra `.next` bundle | `[ ]` |
