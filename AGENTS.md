# AGENTS.md — Quy tắc dành cho AI Coding Agent & Đội ngũ Phát triển (M1–M5)

## 1. Quy tắc Bất biến (Hard Invariants)
1. **Không tự ý thay đổi quyết định `[Confirmed]`** trong `SPEC.md`, `ARCHITECTURE.md`, `DATABASE.md` và `CONTRACTS.md`.
2. **LLM không phải Database; Agent không phải LLM:** Mọi chấm điểm MCQ, tính `LearnerMastery`, xếp lịch `StudyPlan` và kiểm tra quyền `user_id` đều phải thực hiện xác định (deterministic) trong FastAPI Backend.
3. **Cô lập dữ liệu tuyệt đối theo `user_id`:** Mọi truy vấn DB đều lấy `user_id` từ JWT/Auth context ở backend, không bao giờ tin `user_id` từ payload client.
4. **Bảo vệ Secrets:** Không bao giờ đưa `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, hay `INTEGRATION_ENCRYPTION_KEY` vào `frontend/` hoặc commit lên Git.
5. **Untrusted Document Content:** Nội dung trích xuất từ PDF/DOCX/PPTX luôn được bọc thẻ `<untrusted_document_content>` và tuyệt đối không có quyền kích hoạt tool.
6. **Không tự ý ghi đè lịch đã xác nhận:** Mọi đề xuất kế hoạch mới từ AI đều phải lưu ở trạng thái `draft_proposed` chờ người dùng xác nhận (`POST /api/v1/plans/{id}/confirm`).

## 2. Quy chuẩn Giao diện & UX Writing
- **Font chữ chính thức:** `Geologica` (Variable, `vietnamese` subset) + `JetBrains Mono` cho đồng hồ đếm giờ/mã môn.
- **Cấm lộ thuật ngữ kỹ thuật lên UI người dùng:** Không hiển thị `grounded`, `RAG`, `retrieval`, `orchestrator`, `chunks`, `vector`, `embedding`, `token`, `deterministic`, `backend`, `Draft Proposed`, `insufficient_evidence`, `diff` trên văn bản giao diện. Tham chiếu `docs/SCREEN_SPEC.md`.

## 3. Ranh giới Sở hữu Module (M1–M5)
- **M1:** `backend/app/modules/documents/`
- **M2:** `backend/app/modules/assessments/`
- **M3:** `backend/app/modules/profiles/`, `analytics/`, `planner/`
- **M4:** `backend/app/modules/orchestrator/`, `tutor/`, `infrastructure/llm.py`
- **M5:** `frontend/` + `backend/app/modules/integrations/`
- **Technical Integration Owner:** `backend/migrations/`, `backend/app/core/`, `.github/workflows/`
