# 01 — Product Specification (PRD) — LearnMate AI

> **Document Version:** 1.0  
> **Baseline Source:** LearnMate AI — Product Idea Document v1.0 (27 December 2026)  
> **Decision Tags Legend:** `[Confirmed]` = Đã chốt từ tài liệu ý tưởng / yêu cầu bắt buộc | `[Assumption]` = Giả định thiết kế hợp lý để triển khai MVP 2 tuần | `[TBD]` = Cần nhóm xác nhận trước khi khóa code.

---

## 1. Tóm tắt điều hành & Tầm nhìn sản phẩm

### 1.1. Executive Summary `[Confirmed]`
**LearnMate AI** là một nền tảng học tập cá nhân hóa ứng dụng AI Agent (**AI-powered Personalized Learning & Orchestration Platform**) dành cho sinh viên đại học. Nền tảng kết nối toàn bộ các hoạt động học tập vốn bị phân mảnh—xử lý tài liệu, đánh giá kiến thức, lập kế hoạch ôn tập, hỏi đáp gia sư AI và theo dõi tiến độ—vào một không gian làm việc thống nhất (**Unified Learning Workspace**).

Trọng tâm khác biệt của LearnMate AI không nằm ở việc chỉ tạo tóm tắt hay sinh câu hỏi riêng lẻ bằng AI, mà ở năng lực **Learning Orchestration**: một **Central Learning Orchestrator Agent** đọc hiểu hồ sơ học tập, mục tiêu, thời hạn và dữ liệu thực tế để lựa chọn công cụ/dịch vụ phù hợp, điều phối chuỗi tác vụ, quan sát kết quả thực thi và đề xuất điều chỉnh lộ trình học tập tiếp theo.

### 1.2. Product North Star `[Confirmed]`
> *"Build a learning system that does not stop at generating answers, but helps learners understand where they are, decide what to do next, and adapt based on what actually happens."*

### 1.3. Vòng lặp học tập cốt lõi (Core Learning Loop) `[Confirmed]`
Toàn bộ sản phẩm được thiết kế xoay quanh vòng lặp khép kín 6 giai đoạn:

```
Understand ──► Assess ──► Plan ──► Learn ──► Evaluate ──► Adapt ──┐
     ▲                                                            │
     └────────────────── Continuous Feedback Loop ────────────────┘
```

1. **Understand:** Trích xuất cấu trúc chương/chủ đề, tóm tắt có cấu trúc và tạo Knowledge Base từ tài liệu người học tải lên.
2. **Assess:** Kiểm tra đầu vào hoặc đánh giá theo chủ đề dựa trên tài liệu nguồn, chấm điểm xác định (deterministic) tại backend.
3. **Plan:** Lập kế hoạch học tập khả thi theo mục tiêu điểm, ngày thi/deadline, khung giờ rảnh và mức độ ưu tiên chủ đề.
4. **Learn:** Giải đáp thắc mắc, giảng giải đa mức độ và gợi mở Socratic qua AI Tutor có trích dẫn nguồn (RAG).
5. **Evaluate:** Thực hiện mini-test / luyện tập tiếp theo sau khi học để đo lường sự cải thiện thực tế.
6. **Adapt:** Cập nhật hồ sơ năng lực (`LearnerMastery`), phát hiện chủ đề yếu hoặc task bị bỏ lỡ và đề xuất điều chỉnh kế hoạch (có sự xác nhận của người học).

---

## 2. Bối cảnh, Vấn đề & Tuyên bố giá trị

### 2.1. Vấn đề cốt lõi của người học `[Confirmed]`
| # | Vấn đề | Hệ quả đối với sinh viên |
|---|---|---|
| P1 | **Dữ liệu học tập phân mảnh** | Tài liệu (PDF/Slide), câu hỏi ôn tập, điểm kiểm tra và lịch học nằm rải rác trên nhiều nền tảng không chia sẻ ngữ cảnh. |
| P2 | **Đứt gãy giữa đánh giá và hành động** | Làm quiz xong chỉ biết điểm số, không tự động chuyển hóa thành kế hoạch ôn tập cho những chủ đề còn yếu. |
| P3 | **Cá nhân hóa nông / ngắn hạn** | Các chatbot AI đơn lẻ trả lời từng prompt rời rạc, không ghi nhớ mục tiêu điểm, ngày thi, lịch rảnh và lịch sử sai sót dài hạn. |
| P4 | **Gánh nặng tự điều phối** | Sinh viên tốn nhiều thời gian tự quyết định nên đọc gì, làm bài nào, ưu tiên chương nào và điều chỉnh lịch ra sao khi trễ tiến độ. |

### 2.2. Unique Value Proposition (UVP) `[Confirmed]`
> **Một không gian học tập thống nhất, nơi AI không chỉ tạo nội dung mà còn kết nối kết quả đánh giá với kế hoạch học tập và các hành động tiếp theo.**

### 2.3. Định vị so với công cụ đơn chức năng `[Confirmed]`
| Nhóm công cụ truyền thống | Vai trò phổ biến | Cách tiếp cận của LearnMate AI |
|---|---|---|
| Công cụ đọc & tóm tắt PDF | Tóm tắt nội dung đơn lẻ | Dùng tri thức trích xuất (chunks, topics, metadata) làm nguồn chung cho Tutor, Assessment và Planner. |
| Công cụ sinh Quiz | Tạo câu hỏi rời rạc theo prompt | Liên kết câu hỏi với `Topic`, chấm điểm tại backend, cập nhật `LearnerMastery` và kích hoạt gợi ý ôn tập. |
| Chatbot học tập | Hỏi đáp từng lượt | Duy trì ngữ cảnh hồ sơ học tập, grounded 100% theo tài liệu (RAG + citations) và kích hoạt workflow luyện tập/lập lịch. |
| Công cụ quản lý lịch | Ghi nhận sự kiện tĩnh | Đề xuất lịch ôn tập động theo mục tiêu, deadline, thời gian rảnh, độ khó và kết quả đánh giá; đồng bộ ngoài theo quyền người dùng. |

> **Lưu ý ranh giới sản phẩm `[Confirmed]`:** LearnMate AI không tuyên bố thay thế mọi công cụ chuyên biệt (như Notion, Anki hay Google Calendar). Giá trị cốt lõi là kết nối các năng lực học tập thiết yếu thành một quy trình liên tục; các tích hợp ngoài được triển khai có điều kiện theo khả năng API và quyền người dùng cấp.

---

## 3. Đối tượng người dùng, Persona & Hồ sơ người học

### 3.1. Phân khúc người dùng `[Confirmed]`
- **Primary Users (MVP):** Sinh viên đại học cần ôn thi, quản lý tài liệu học phần, luyện đề và theo dõi tiến độ theo deadline. `[TBD: Xác nhận có giới hạn bộ dữ liệu demo cho 1 ngành/môn học cụ thể (ví dụ Kinh tế vi mô / Lập trình) không.]`
- **Secondary Users (Mở rộng Phase 2+):** Người học tự chủ (self-learners), học viên các chương trình đào tạo chuyên môn / chứng chỉ.

### 3.2. Primary Persona `[Confirmed]`
- **Tên giả định:** Minh Anh — Sinh viên năm 2, ngành Kinh tế.
- **Tình huống:** Còn **7 ngày** đến kỳ thi cuối kỳ môn Kinh tế học vi mô; có sẵn **4 chương tài liệu PDF** từ giảng viên.
- **Mục tiêu:** Đặt mục tiêu đạt **9.5/10 điểm** *(Lưu ý bắt buộc: mục tiêu điểm là mục tiêu người dùng tự đặt để hệ thống ưu tiên lộ trình, KHÔNG phải cam kết đảm bảo đạt điểm)*.
- **Ràng buộc:** Chỉ rảnh 2–3 giờ/ngày vào buổi tối và sáng cuối tuần.
- **Nhu cầu cốt lõi:**
  1. Tải 4 chương tài liệu lên và nhanh chóng biết từng chương có chủ đề chính nào.
  2. Làm một bài kiểm tra đầu vào để biết mình đang hổng kiến thức ở chương nào.
  3. Nhận lịch ôn tập cụ thể cho 7 ngày tới bám sát khung giờ rảnh.
  4. Hỏi AI Tutor giải thích các khái niệm khó kèm đúng trang tài liệu gốc, rồi làm mini-test kiểm tra lại.
  5. Khi bỏ lỡ một buổi học hoặc làm mini-test cải thiện điểm, hệ thống đề xuất điều chỉnh lịch để xem xét và xác nhận.

### 3.3. Cấu trúc Hồ sơ người học (`LearnerProfile`) `[Confirmed]`
| Nhóm thông tin | Trường dữ liệu tiêu biểu | Mục đích sử dụng trong hệ thống |
|---|---|---|
| **Thông tin học tập** | Ngành học (`major`), năm học (`academic_year`), danh sách môn học (`subjects`), ngôn ngữ ưu tiên (`preferred_language`) | Điều chỉnh ngữ cảnh ví dụ và mức độ giải thích của AI Tutor. |
| **Mục tiêu học tập** | Điểm mục tiêu (`target_score`), thang điểm (`score_scale`), chủ đề ưu tiên, kết quả mong muốn | Định hướng mức độ chuyên sâu của câu hỏi và độ dày kế hoạch ôn tập. |
| **Thời hạn** | Ngày thi (`exam_date`), deadline bài tập | Tính hệ số khẩn cấp (`urgency`) trong thuật toán xếp lịch. |
| **Khả năng sắp xếp thời gian** | Khung giờ rảnh theo ngày trong tuần (`weekly_availability`), thời lượng tối đa/ngày (`daily_study_minutes`) | Sinh lịch học khả thi, tránh nhồi nhét quá tải. |
| **Lịch sử học tập** | Bài đã làm, điểm số, câu trả lời sai, task hoàn thành/bỏ lỡ, trạng thái mastery theo chủ đề | Cá nhân hóa liên tục, theo dõi tiến độ và kích hoạt điều chỉnh kế hoạch. |

---

## 4. Kiến trúc Module nghiệp vụ (6 Modules + 1 Orchestrator)

Trong MVP, 6 module nghiệp vụ **KHÔNG** hoạt động như 6 AI Agent độc lập tự chạy lung tung; chúng là các **domain services / tools chuyên biệt** có ranh giới dữ liệu rõ ràng, được điều phối bởi **Central Learning Orchestrator** `[Confirmed]`.

| # | Module | Vai trò chính | Đầu ra cốt lõi | Phạm vi MVP |
|---|---|---|---|---|
| **M1** | **Smart Document Intelligence** | Tiếp nhận tài liệu, trích xuất văn bản, phân chương/chủ đề, chunking, embedding và tạo tóm tắt có trích dẫn. | `LearningMaterial`, extracted text, `DocumentChunk`, `MaterialSummary`, citations, processing status. | **Core MVP** (PDF chuẩn; DOCX/PPTX & OCR có điều kiện). |
| **M2** | **Adaptive Assessment Engine** | Sinh câu hỏi luyện tập theo chủ đề/tài liệu, validate cấu trúc/đáp án, chấm điểm xác định ở backend, giải thích câu sai. | `Assessment`, `Question`, `AssessmentAttempt`, score, explanations, topic-level performance. | **Core MVP** (MCQ trước tiên). |
| **M3** | **AI Study Planner** | Lập lịch học theo mục tiêu, deadline, giờ rảnh, mastery; quản lý trạng thái task; đề xuất điều chỉnh khi bỏ lỡ/có điểm mới. | `StudyPlan`, `StudyTask`, status, revision history, sync status. | **Core MVP** (Đồng bộ Calendar là có điều kiện). |
| **M4** | **AI Tutor & Learning Companion** | Giải đáp thắc mắc grounded theo tài liệu (RAG), giải thích đa mức độ, gợi mở Socratic, đề xuất mini-test. | Tutor response, chunk/page citations, conversation context, suggested learning action. | **Core MVP** |
| **M5** | **Learning Analytics & Personalization** | Ghi nhận lịch sử học tập, tính điểm trung bình, ước lượng topic-level mastery kèm độ tin cậy (tránh kết luận từ 1 lần làm bài). | `LearningActivity`, assessment history, `LearnerMastery`, progress indicators. | **Core MVP** |
| **M6** | **AI Workspace & Integration Hub** | Giao diện thống nhất kết nối các workspace; quản lý kết nối OAuth và đồng bộ dịch vụ ngoài. | Workspace state, `IntegrationConnection`, authorization scope, `SyncLog`. | **Limited MVP** (Google Calendar có điều kiện). |
| **Core** | **Central Learning Orchestrator** | Tiếp nhận yêu cầu/sự kiện, lập kế hoạch tác vụ có giới hạn, gọi tool theo allowlist, kiểm tra kết quả và đề xuất thích ứng. | `AgentWorkflow`, `AgentWorkflowStep`, tool execution audit, user confirmation prompts. | **Core MVP** |

---

## 5. Yêu cầu phi chức năng (Non-Functional Requirements — NFR)

| ID | Danh mục | Yêu cầu cụ thể | Mức độ / Tag |
|---|---|---|---|
| **NFR-01** | **Hiệu năng API (Sync)** | Các API CRUD thông thường (dashboard, danh sách task, lịch sử điểm) có P95 latency `< 800 ms` (khi backend đang warm). | `[Assumption]` |
| **NFR-02** | **Hiệu năng AI & Document** | Xử lý 1 file PDF văn bản 20 trang hoàn tất trong `<= 45 giây` (chạy nền bất đồng bộ, có trạng thái polling). Phản hồi AI Tutor bắt đầu/hoàn tất trong `<= 10 giây`. | `[Assumption]` |
| **NFR-03** | **Khả dụng & Deploy** | Website deploy với public HTTPS URL, truy cập ổn định từ thiết bị bất kỳ (desktop & mobile responsive). Xử lý graceful trường hợp Render cold start (hiển thị trạng thái chờ rõ ràng, retry an toàn). | `[Confirmed]` |
| **NFR-04** | **Ngôn ngữ & Bản địa hóa** | Hỗ trợ đầy đủ nội dung tài liệu và tương tác bằng **Tiếng Việt** (UTF-8, dấu tiếng Việt chuẩn trong trích xuất PDF và tìm kiếm) và **Tiếng Anh**. UI MVP ưu tiên Tiếng Việt hoặc song ngữ VI/EN nhất quán. | `[Assumption]` |
| **NFR-05** | **Tính tin cậy & Grounding** | Mọi câu trả lời từ tài liệu hoặc câu hỏi trắc nghiệm phải gắn `source_chunk_id` và `page_number`. Khi không đủ bằng chứng, hệ thống bắt buộc thông báo thiếu căn cứ thay vì suy diễn. | `[Confirmed]` |
| **NFR-06** | **Bảo mật & Cô lập dữ liệu** | Phân tách dữ liệu nghiêm ngặt theo `user_id` ở mọi truy vấn backend và object storage. Tuyệt đối không lộ API key/secret ở frontend hoặc Git repository. | `[Confirmed]` |
| **NFR-07** | **Khả năng kiểm soát Agent** | Mọi workflow của Orchestrator có `workflow_id`, giới hạn số bước (`max_steps`), timeout, retry giới hạn và bước xác nhận người dùng cho hành động ghi đè lịch/mục tiêu/dịch vụ ngoài. | `[Confirmed]` |
| **NFR-08** | **Khả năng bảo trì (Team 5 người)** | Kiến trúc tách module rõ ràng (M1–M5), có API/service contracts cố định, schema migration có kiểm soát bởi Technical Integration Owner. | `[Confirmed]` |

---

## 6. Kịch bản Demo chuẩn & Chỉ số thành công

### 6.1. Kịch bản Demo End-to-End `[Confirmed]`
**Chủ đề demo:** *"Help me prepare for my exam and work toward my target score."*

1. Người dùng đăng ký/đăng nhập, khai báo môn học, mục tiêu điểm (ví dụ 9.5/10), ngày thi (sau 7 ngày) và khung giờ rảnh.
2. Người dùng tải lên 4 chương tài liệu PDF; giao diện hiển thị tiến trình xử lý theo thời gian thực (`uploaded -> extracting -> chunking -> embedding -> ready`).
3. **Document Intelligence** trích xuất cấu trúc chương/chủ đề và hiển thị bản tóm tắt kèm trích dẫn nguồn (trang/đoạn).
4. **Orchestrator** kích hoạt **Assessment Engine** tạo bài kiểm tra chẩn đoán đầu vào; người dùng làm bài và nộp bài; backend chấm điểm xác định và hiển thị giải thích từng câu.
5. **Analytics** cập nhật kết quả, xác định các chủ đề cần ưu tiên ôn tập (kèm nhãn độ tin cậy / trạng thái mastery phù hợp).
6. **Planner** đề xuất lịch ôn tập 7 ngày phù hợp khung giờ rảnh và giải thích lý do ưu tiên từng chủ đề; người dùng xem và bấm xác nhận lịch.
7. Người dùng mở **AI Tutor** hỏi về một khái niệm chưa hiểu ở chủ đề yếu; Tutor trả lời grounded theo tài liệu kèm số trang trích dẫn và gợi ý làm mini-test nhanh.
8. Người dùng làm mini-test và nộp bài; **Analytics** ghi nhận điểm mới, Dashboard cập nhật tiến độ, và **Orchestrator** đề xuất điều chỉnh kế hoạch ôn tập (để người dùng duyệt).

> **Tiêu chí Demo bắt buộc `[Confirmed]`:** Phải chứng minh dữ liệu thực sự chảy liên thông giữa các module và sinh ra hành động tiếp theo có thể kiểm chứng (traceable), **không** trình diễn các màn hình tĩnh rời rạc hay chatbot trả lời độc lập.

### 6.2. Tiêu chí nghiệm thu MVP (12 Acceptance Criteria) `[Confirmed]`
| AC-ID | Tiêu chí nghiệm thu | Module chịu trách nhiệm |
|---|---|---|
| **AC-01** | Website được deploy bằng public HTTPS URL và truy cập được từ thiết bị khác. | M5 + Integration Owner |
| **AC-02** | Người dùng đăng ký, đăng nhập thành công và dữ liệu được phân tách hoàn toàn theo tài khoản. | M5 + Backend Auth |
| **AC-03** | Người dùng tải tài liệu lên; file gốc và metadata được lưu bền vững. | M1 + M5 |
| **AC-04** | Hệ thống trích xuất được nội dung tài liệu hỗ trợ và thể hiện rõ trạng thái xử lý. | M1 |
| **AC-05** | AI tạo được câu hỏi trắc nghiệm dựa trên tài liệu có nguồn tham chiếu (`chunk`/`page`) phù hợp. | M2 |
| **AC-06** | Người dùng làm bài; backend chấm điểm xác định theo answer key/rubric đã kiểm tra. | M2 |
| **AC-07** | Kết quả làm bài được lưu bền vững và cập nhật Dashboard / Learner Profile. | M2 + M3 |
| **AC-08** | Planner tạo được kế hoạch học tập từ mục tiêu, deadline và khung giờ rảnh. | M3 |
| **AC-09** | AI Tutor trả lời dựa trên tài liệu nguồn và nêu rõ giới hạn khi không đủ bằng chứng. | M4 |
| **AC-10** | Central Orchestrator điều phối được tối thiểu một workflow nhiều bước và kiểm tra kết quả tool. | M4 |
| **AC-11** | Hệ thống có xử lý lỗi rõ ràng, lưu trạng thái workflow và áp dụng giới hạn retry. | M4 + All Backend |
| **AC-12** | Không có bất kỳ API key hoặc secret nào xuất hiện trong frontend bundle hoặc Git repository. | All Team + CI |

### 6.3. Chỉ số đánh giá chất lượng sản phẩm (Product KPIs) `[Assumption]`
- **Workflow Completion Rate:** `>= 80%` phiên demo/test hoàn tất trọn vẹn từ Upload -> Diagnostic Quiz -> Plan Confirm -> Tutor -> Mini-test -> Re-plan Proposal mà không gặp lỗi không khôi phục được.
- **Citation Groundedness Rate:** `>= 95%` câu trả lời của Tutor và câu hỏi MCQ trỏ đúng chunk và trang chứa thông tin thực tế trong tài liệu gốc.
- **Quiz Structural Validity:** `100%` câu hỏi hiển thị cho người dùng vượt qua bộ kiểm tra hợp lệ (đúng 4 lựa chọn, 1 đáp án đúng khớp answer key, không trùng phương án).
- **Plan Feasibility Rate:** `100%` buổi học do Planner sinh ra nằm trong khung giờ rảnh đã khai báo và không vượt quá giới hạn thời lượng học/ngày.


---

# 02 — Phân định MVP Scope (2 Tuần), Phase 2 và Long-term

> **Document Version:** 1.0  
> **Mục tiêu MVP:** Hoàn thiện **Vertical Slice End-to-End** trong **14 ngày** với đội ngũ 5 thành viên (M1–M5), deploy public web hoạt động thực tế và chạy trơn tru kịch bản demo 8 bước.

---

## 1. Nguyên tắc phân định phạm vi `[Confirmed]`

1. **Vertical Slice ưu tiên hơn Breadth:** Thà làm sâu 1 định dạng tài liệu (PDF văn bản chuẩn) + 1 dạng câu hỏi (MCQ) + 1 luồng điều phối end-to-end thật sự chạy mượt, còn hơn làm dàn trải nhiều tính năng nửa vời không liên kết dữ liệu.
2. **Feature Flags cho tính năng có điều kiện (Conditional MVP):** Các hạng mục phụ thuộc OAuth ngoài hoặc xử lý nặng (Google Calendar Sync, OCR cho PDF scan, DOCX/PPTX) phải nằm sau feature flag để **không bao giờ block** đường găng (critical path) của MVP.
3. **Hard Cut-line vào Ngày 10:** Nếu tính năng Conditional MVP chưa ổn định ở Staging vào cuối Ngày 10, tự động dời sang Phase 2 để tập trung 4 ngày cuối cho tích hợp, kiểm thử và đánh bóng demo.

---

## 2. Ma trận phạm vi theo từng Module

### 2.1. Smart Document Intelligence (Owner: M1)
| Hạng mục | MVP Core (Bắt buộc) `[Confirmed]` | MVP Conditional (Feature Flag) `[Assumption]` | Phase 2 | Long-term |
|---|---|---|---|---|
| **Định dạng file** | PDF chứa text layer (`PyMuPDF`), tối đa 20 MB / 100 trang mỗi file. | DOCX (`python-docx`), PPTX (`python-pptx`). | Markdown, Web URL, YouTube transcript, ghi chú viết tay. | Đa phương tiện (audio bài giảng, video bài giảng). |
| **OCR tài liệu scan** | Phát hiện PDF scan (text rỗng/quá ít) và cảnh báo rõ cho người dùng. | OCR cơ bản cho PDF scan ngắn (`<= 15 trang`) qua Gemini Vision hoặc OCR service `[TBD]`. | OCR toàn diện cho bảng biểu, công thức toán học (LaTeX), sơ đồ. | Hiểu trực quan slide & biểu đồ phức tạp đa phương thức. |
| **Phân đoạn & Tri thức** | Trích xuất văn bản theo trang, tự động phát hiện chương/chủ đề (`Topic`), chunking có overlap + metadata (`page_start`, `page_end`), tạo vector embeddings (`pgvector`), tóm tắt cấu trúc (ý chính, khái niệm, thuật ngữ). | Gộp nhiều file cùng môn học vào chung cây chủ đề; chỉnh sửa tên chủ đề thủ công. | Knowledge Graph liên kết khái niệm tiên quyết (prerequisite graph) giữa các chương. | Cross-course knowledge graph cá nhân hóa toàn khóa học. |
| **Truy xuất (RAG)** | Top-k vector search có lọc `user_id` & `subject_id`/`material_id`, trả về `chunk_id` + `page_number`. | Hybrid search (Vector + PostgreSQL Full-Text Search). | Reranking chuyên biệt + query expansion. | Long-term episodic learning memory. |

### 2.2. Adaptive Assessment Engine (Owner: M2)
| Hạng mục | MVP Core (Bắt buộc) `[Confirmed]` | MVP Conditional | Phase 2 | Long-term |
|---|---|---|---|---|
| **Loại câu hỏi** | Trắc nghiệm nhiều lựa chọn (MCQ — 4 đáp án A/B/C/D, 1 đáp án đúng). | Phân mức độ khó cơ bản (`easy`, `medium`, `hard`). | Điền khuyết, Đúng/Sai kèm lý giải, tự luận ngắn chấm theo rubric. | Bài tập tình huống (case study), hỏi đáp vấn đáp (oral exam), bài tập code/toán từng bước. |
| **Sinh câu hỏi & Kiểm định** | Sinh bộ câu hỏi gắn `topic_id` & `source_chunk_id`; bộ validator tự động kiểm tra đủ 4 lựa chọn, không trùng, có answer key hợp lệ và giải thích. | Chế độ Diagnostic Quiz (đầu vào) và Targeted Mini-Test (5 câu cho 1 chủ đề yếu). | Sinh câu hỏi không lặp lại từ ngân hàng câu hỏi cá nhân; tự kiểm tra độ nhiễu (distractor quality). | Adaptive Item Response Theory (IRT) / Computerized Adaptive Testing (CAT) theo từng câu real-time. |
| **Chấm điểm & Phản hồi** | Backend chấm điểm xác định 100% theo `answer_key`; trả về điểm tổng, điểm theo từng chủ đề, giải thích câu đúng/sai kèm trích dẫn trang. | Gắn nhãn dạng lỗi phổ biến (nhầm khái niệm / đọc sót ý). | Chấm tự luận có rubric kiểm chứng + phản hồi từng bước giải. | Đánh giá năng lực chuẩn hóa so với chuẩn đầu ra môn học. |

### 2.3. AI Study Planner (Owner: M3)
| Hạng mục | MVP Core (Bắt buộc) `[Confirmed]` | MVP Conditional | Phase 2 | Long-term |
|---|---|---|---|---|
| **Đầu vào lập lịch** | Mục tiêu điểm, ngày thi/deadline, khung giờ rảnh theo tuần, thời lượng học tối đa/ngày, danh sách chủ đề & trạng thái mastery. | Tùy chỉnh độ ưu tiên thủ công cho từng chương. | Lập lịch đồng thời cho nhiều môn học và nhiều kỳ thi (multi-objective scheduling). | Tối ưu lịch theo nhịp sinh học, lịch sử tập trung và dự báo quên (spaced repetition). |
| **Sinh kế hoạch & Giải thích** | Thuật toán deterministic xếp task vào slot rảnh; LLM bổ sung giải thích ngắn vì sao ưu tiên chủ đề đó. | Xuất lịch ra file `.ics` (fallback nhẹ nếu Google Calendar OAuth chưa bật). | Spaced repetition (SM-2/FSRS) tích hợp trực tiếp vào lịch ôn tập. | Tự động điều phối cả nhóm học tập (study group scheduling). |
| **Theo dõi & Thích ứng** | Trạng thái task: `pending`, `in_progress`, `completed`, `missed`, `skipped`. Đề xuất re-plan (bản nháp `draft_proposed`) khi bỏ lỡ task hoặc có kết quả quiz mới; **bắt buộc người dùng xác nhận** mới kích hoạt. | Lịch sử thay đổi kế hoạch (`StudyPlanRevision`) dạng so sánh trước/sau. | Tự động nhắc nhở qua Email/Push notification trước buổi học. | Chủ động cân bằng tải học kỳ dựa trên lịch trường (LMS). |

### 2.4. AI Tutor & Learning Companion (Owner: M4)
| Hạng mục | MVP Core (Bắt buộc) `[Confirmed]` | MVP Conditional | Phase 2 | Long-term |
|---|---|---|---|---|
| **Hỏi đáp Grounded (RAG)** | Trả lời câu hỏi dựa trên tài liệu đã upload của user, đính kèm trích dẫn (`material_name`, `page_number`, `snippet`). Thông báo rõ khi tài liệu không đủ bằng chứng. | Chuyển đổi chế độ giải thích: `Concise` (ngắn gọn), `Detailed` (chi tiết), `Simple/ELI5` (dễ hiểu). | Hỗ trợ tải ảnh chụp bài tập/đề bài vào khung chat (multimodal vision). | Voice Tutor tương tác thời gian thực + bảng trắng tương tác (interactive whiteboard). |
| **Phương pháp sư phạm** | Hỗ trợ chế độ gợi mở **Socratic** (đặt câu hỏi dẫn dắt thay vì đưa ngay đáp án); đề xuất nút tạo **Mini-Test nhanh** sau khi giải thích xong một chủ đề. | Gợi ý câu hỏi tiếp theo (follow-up chips) gắn với chủ đề đang yếu. | Kịch bản luyện giải bài tập từng bước (guided problem solving) và phát hiện lỗi tư duy (misconception tracking). | Gia sư đồng hành dài hạn thích ứng theo phong cách học tập. |

### 2.5. Learning Analytics & Personalization (Owner: M3)
| Hạng mục | MVP Core (Bắt buộc) `[Confirmed]` | MVP Conditional | Phase 2 | Long-term |
|---|---|---|---|---|
| **Theo dõi dữ liệu** | Lưu toàn bộ `LearningActivity` và `AssessmentAttempt`; hiển thị lịch sử điểm từng lần làm, điểm trung bình, tỷ lệ hoàn thành task. | Biểu đồ xu hướng điểm theo thời gian (line chart đơn giản). | Dashboard phân tích sâu: thời gian học thực tế vs kế hoạch, tỷ lệ tiến bộ theo tuần. | Dự đoán xác suất đạt mục tiêu bằng mô hình thống kê có khoảng tin cậy. |
| **Topic-Level Mastery** | Trạng thái trực quan (`insufficient_data`, `needs_focus`, `developing`, `proficient`, `mastered`) kèm mức độ tin cậy (`none`/`low`/`medium`/`high`); quy tắc **không kết luận mastery từ 1 lần làm bài ít câu**. | Giải thích ngắn cơ sở tính mastery (ví dụ: "Dựa trên 8 câu hỏi qua 2 lần làm bài"). | Mô hình suy giảm trí nhớ (forgetting curve / decay theo thời gian không ôn). | Bản đồ năng lực toàn diện theo chuẩn học thuật (competency portfolio). |

### 2.6. AI Workspace & Integration Hub (Owner: M5)
| Hạng mục | MVP Core (Bắt buộc) `[Confirmed]` | MVP Conditional (Feature Flag) | Phase 2 | Long-term |
|---|---|---|---|---|
| **Unified Workspace** | Web app responsive hợp nhất đủ 10 màn hình: Landing, Auth, Onboarding, Dashboard, Documents, Assessments, Tutor, Planner, Analytics, Settings. | Dark/Light mode hoặc chế độ tập trung (Focus view). | Split-screen Workspace (xem PDF gốc bên trái, chat Tutor/làm bài bên phải). | Mobile App (PWA/Native) & Browser Extension. |
| **External Integrations** | Giao diện Settings quản lý kết nối, hiển thị trạng thái kết nối và đồng bộ (`SyncLog`). | **Google Calendar API (OAuth 2.0):** Đồng bộ 1 chiều (LearnMate -> Calendar) sau khi user cấp quyền và bấm đồng bộ. | **Google Drive** (import PDF), **Notion** (export summary/notes), **Anki** (export flashcards `.apkg`/AnkiConnect), Google Calendar 2 chiều. | LMS đại học (Canvas, Moodle, Google Classroom), Zotero, Slack/Discord bot. |

### 2.7. Central Learning Orchestrator (Owner: M4)
| Hạng mục | MVP Core (Bắt buộc) `[Confirmed]` | MVP Conditional | Phase 2 | Long-term |
|---|---|---|---|---|
| **Workflow điều phối** | Chạy vòng lặp `Perceive -> Reason -> Plan -> Act -> Observe -> Adapt` với tối thiểu 3 workflow chuẩn: (1) Post-Upload Diagnostic Setup, (2) Post-Assessment Diagnose & Re-plan Proposal, (3) Tutor-to-MiniTest Flow. | Workflow phát hiện `task.missed` tự động đề xuất điều chỉnh lịch. | Dynamic multi-step planning tự linh hoạt hơn trên danh mục tool mở rộng. | Proactive autonomous coaching agent với lịch nhắc chủ động (scheduled background triggers). |
| **Kiểm soát an toàn** | `workflow_id`, `idempotency_key`, tool allowlist, `max_steps=8`, timeout, retry giới hạn, kiểm tra kết quả tool, human-in-the-loop confirmation cho ghi đè lịch/mục tiêu. | Bảng xem lịch sử workflow/trace tối giản cho debug và demo. | Agent evaluation dashboard đo tỷ lệ thành công tool, latency và token cost. | Self-optimizing orchestration policies qua dữ liệu phản hồi người dùng. |

---

## 3. Danh sách Explicitly Out-of-Scope trong MVP (Chống Scope Creep) `[Confirmed]`

Để bảo vệ tiến độ 2 tuần, nhóm thống nhất **KHÔNG làm** các tính năng sau trong MVP:
1. ❌ Hệ thống Multi-Agent tự do giao tiếp ngang hàng (chỉ dùng 1 Central Orchestrator gọi deterministic/AI tools).
2. ❌ Voice Tutor, Speech-to-Text, Text-to-Speech hoặc xử lý Video/Audio bài giảng.
3. ❌ Chấm bài tự luận dài / chấm công thức toán viết tay phức tạp.
4. ❌ Thuật toán tối ưu lịch đa môn phức tạp hoặc đồng bộ 2 chiều real-time webhooks với Google Calendar.
5. ❌ Tích hợp Notion, Anki, Google Drive, Moodle/Canvas.
6. ❌ Tính năng mạng xã hội, học nhóm, bảng xếp hạng (leaderboard), gamification phức tạp, hay thanh toán (billing/subscription).
7. ❌ Ứng dụng di động native (iOS/Android) — MVP chỉ cần Web Responsive.
8. ❌ Hệ thống phân quyền tổ chức/giảng viên/admin phức tạp (MVP chỉ có role `learner`).

---

## 4. Cổng quyết định Ngày 10 (Conditional Feature Cut-Line) `[Assumption]`

Vào cuối **Ngày 10** của sprint MVP, Technical Integration Owner đánh giá các tính năng Conditional theo tiêu chí Go/No-Go:

| Tính năng Conditional | Tiêu chí giữ lại (GO) | Phương án Fallback nếu cắt (NO-GO) |
|---|---|---|
| **Google Calendar Sync** | OAuth flow hoạt động trên HTTPS staging, tạo/cập nhật sự kiện thành công, token mã hóa ở backend, không lỗi consent screen. | Ẩn nút OAuth Google Calendar (bật trạng thái "Coming in Phase 2") và cung cấp nút **Export `.ics`** để người dùng tải lịch trực tiếp. |
| **OCR cho PDF scan** | Trích xuất tiếng Việt đạt chất lượng đọc hiểu được trên file test 5 trang trong `< 30s`, không gây OOM trên Render 512MB RAM. | Giữ bộ phát hiện PDF scan và thông báo rõ: *"Tài liệu này là bản scan ảnh chưa có lớp văn bản; MVP hiện hỗ trợ tốt nhất PDF văn bản gốc."* |
| **DOCX / PPTX upload** | Parse thành công cả 2 định dạng tiếng Việt, chia chunk và giữ metadata slide/section. | Chỉ cho phép `.pdf` tại UI uploader và ghi chú hỗ trợ DOCX/PPTX ở Phase 2. |

---

## 5. Lộ trình tổng thể (Roadmap) `[Confirmed]`

| Giai đoạn | Thời lượng dự kiến | Trọng tâm chiến lược | Kết quả bàn giao (Deliverables) |
|---|---|---|---|
| **MVP (v1.0)** | **2 tuần** (Ngày 1–14) | Hoàn thiện Vertical Slice end-to-end & chứng minh năng lực Learning Orchestration. | Public HTTPS Web App (Vercel + Render + Supabase); 6 module liên thông dữ liệu; kịch bản demo 8 bước chạy hoàn chỉnh; đủ 12 tiêu chí nghiệm thu. |
| **Phase 2 (v1.5)** | **4–6 tuần** sau MVP `[Assumption]` | Nâng chất lượng cá nhân hóa, mở rộng định dạng và hệ sinh thái tích hợp. | Adaptive difficulty + đa dạng câu hỏi (fill-in-blank, short answer rubric); OCR đầy đủ + DOCX/PPTX; Hybrid RAG + Reranking; Google Calendar 2 chiều + Google Drive + Notion/Anki export; Spaced Repetition; Analytics nâng cao. |
| **Long-term (v2.0+)** | **3–6 tháng+** `[Assumption]` | Mở rộng nền tảng đa phương thức và hành trình học tập dài hạn. | Voice & Multimodal Tutor; Knowledge Graph liên môn; LMS integrations (Canvas/Moodle); Mobile App; phân tích năng lực dài hạn cho người học tự chủ & tổ chức giáo dục. |


---

# 04 — Functional Requirements & Business Logic — LearnMate AI

> **Document Version:** 1.0  
> **Nguyên tắc thiết kế cốt lõi `[Confirmed]`:** AI đảm nhiệm phân tích ngôn ngữ, trích xuất tri thức, sinh nội dung và đề xuất; **Backend xác định (Deterministic Backend)** chịu trách nhiệm xác thực, phân quyền, kiểm định cấu trúc, chấm điểm, tính toán mastery, xếp lịch chuẩn và bảo toàn tính toàn vẹn dữ liệu.

---

## 1. Danh mục Yêu cầu Chức năng (Functional Requirements)

### 1.1. Authentication & Learner Profile (`FR-AUTH`, `FR-PROF`)
| ID | Yêu cầu chức năng | Tag |
|---|---|---|
| **FR-AUTH-01** | Người dùng đăng ký, đăng nhập, đăng xuất bằng email/password qua Supabase Auth; mọi API backend đều xác thực Bearer JWT. | `[Confirmed]` |
| **FR-AUTH-02** | Mọi tài nguyên (tài liệu, bài kiểm tra, lịch học, hội thoại, tích hợp) đều thuộc quyền sở hữu duy nhất của 1 `user_id` và chỉ chủ sở hữu mới được truy xuất/chỉnh sửa. | `[Confirmed]` |
| **FR-PROF-01** | Lưu trữ hồ sơ người học (`major`, `academic_year`, `preferred_language`, `daily_study_minutes`, `weekly_availability`). | `[Confirmed]` |
| **FR-PROF-02** | Quản lý danh sách môn học (`Subject`) kèm mục tiêu điểm (`target_score`, `score_scale`), `exam_date` và trạng thái hoàn thiện thông tin (`missing_fields`). | `[Confirmed]` |
| **FR-PROF-03** | Hệ thống không bao giờ tự ý sửa `target_score` hoặc `exam_date` của người dùng; chỉ cập nhật khi có yêu cầu trực tiếp từ người dùng. | `[Confirmed]` |

### 1.2. Smart Document Intelligence (`FR-DOC`)
| ID | Yêu cầu chức năng | Tag |
|---|---|---|
| **FR-DOC-01** | Tiếp nhận upload tài liệu PDF (`<= 20 MB`, `<= 100 trang`); hỗ trợ có điều kiện DOCX/PPTX qua feature flag. Lưu file gốc vào Supabase Storage private bucket và metadata vào PostgreSQL. | `[Confirmed]` |
| **FR-DOC-02** | Thực thi pipeline xử lý nền bất đồng bộ: `uploaded -> extracting -> chunking -> embedding -> summarizing -> ready` (hoặc `failed` kèm `error_code` & `error_message`). | `[Confirmed]` |
| **FR-DOC-03** | Trích xuất văn bản có bảo toàn số trang (`page_number`) và cấu trúc tiêu đề/chương; phân đoạn thành `DocumentChunk` kèm vector embeddings lưu vào `pgvector`. | `[Confirmed]` |
| **FR-DOC-04** | Tự động đề xuất danh sách `Topic` (chương/chủ đề) của tài liệu và sinh `MaterialSummary` gồm: tổng quan, ý chính, khái niệm cốt lõi, thuật ngữ kèm `source_chunk_ids` và `page_numbers`. | `[Confirmed]` |
| **FR-DOC-05** | Phát hiện PDF scan (mật độ ký tự trích xuất quá thấp `< 30 ký tự/trang` trung bình). Nếu cờ OCR bật và số trang `<= 15`, chuyển sang OCR service; ngược lại chuyển trạng thái `failed` với mã `ERR_DOC_SCAN_UNSUPPORTED` và hướng dẫn rõ. | `[Assumption]` |
| **FR-DOC-06** | Cung cấp dịch vụ truy xuất RAG theo `user_id`, `subject_id`, tùy chọn `material_ids`/`topic_ids`, trả về top-k chunks có điểm tương đồng và metadata trích dẫn. | `[Confirmed]` |

### 1.3. Adaptive Assessment Engine (`FR-ASM`)
| ID | Yêu cầu chức năng | Tag |
|---|---|---|
| **FR-ASM-01** | Sinh bộ câu hỏi trắc nghiệm MCQ (4 lựa chọn `A/B/C/D`, 1 đáp án đúng) từ các `DocumentChunk` thuộc môn học/chủ đề được chọn. Hỗ trợ 3 chế độ: `diagnostic` (đầu vào), `practice` (luyện tập), `mini_test` (kiểm tra nhanh 5 câu). | `[Confirmed]` |
| **FR-ASM-02** | Mọi câu hỏi sinh ra phải đi qua bộ kiểm định cấu trúc & trích dẫn (`QuestionValidator`) trước khi lưu DB; câu hỏi lỗi bị loại bỏ và sinh bù trong giới hạn retry. | `[Confirmed]` |
| **FR-ASM-03** | Tạo `AssessmentAttempt` khi người dùng bắt đầu làm bài; cho phép nộp danh sách đáp án (`AttemptAnswer`). Chống nộp trùng bằng `idempotency_key` và kiểm tra trạng thái `in_progress -> submitted`. | `[Confirmed]` |
| **FR-ASM-04** | Backend chấm điểm xác định dựa trên `questions.correct_option` (tuyệt đối không gửi sang LLM để chấm MCQ); tính tổng điểm, phần trăm đúng và kết quả chi tiết theo từng `topic_id`. | `[Confirmed]` |
| **FR-ASM-05** | Trả về lời giải thích cho từng câu hỏi kèm `source_chunk_id` và `page_number`; phát sự kiện `assessment.submitted` cho Analytics và Orchestrator. | `[Confirmed]` |

### 1.4. AI Study Planner (`FR-PLAN`)
| ID | Yêu cầu chức năng | Tag |
|---|---|---|
| **FR-PLAN-01** | Sinh bản kế hoạch học tập đề xuất (`StudyPlan` ở trạng thái `draft_proposed`) dựa trên `exam_date`, `target_score`, `weekly_availability`, `daily_study_minutes`, danh sách `Topic` và trạng thái `LearnerMastery`. | `[Confirmed]` |
| **FR-PLAN-02** | Mỗi `StudyTask` chứa: chủ đề, loại hoạt động (`read_summary`, `take_quiz`, `tutor_review`, `review_mistakes`), khung giờ dự kiến (`scheduled_start`, `scheduled_end`), thời lượng, điểm ưu tiên và lời giải thích ưu tiên (`priority_reason`). | `[Confirmed]` |
| **FR-PLAN-03** | Quản lý trạng thái task: `pending`, `in_progress`, `completed`, `missed`, `skipped`. Tự động đánh dấu `missed` đối với task `pending` quá hạn quá `24 giờ` (hoặc khi người dùng/job kiểm tra). | `[Assumption]` |
| **FR-PLAN-04** | Khi phát hiện task `missed` hoặc có kết quả đánh giá mới làm thay đổi thứ tự ưu tiên chủ đề, hệ thống tạo **bản đề xuất điều chỉnh mới** (`draft_proposed`) thay vì tự động ghi đè lịch đang hoạt động (`active`). | `[Confirmed]` |
| **FR-PLAN-05** | Chỉ khi người dùng bấm xác nhận (`POST /plans/{id}/confirm`), bản nháp mới chuyển thành `active`, bản cũ chuyển `superseded`, đồng thời ghi `StudyPlanRevision`. | `[Confirmed]` |

### 1.5. AI Tutor & Learning Companion (`FR-TUT`)
| ID | Yêu cầu chức năng | Tag |
|---|---|---|
| **FR-TUT-01** | Duy trì lịch sử hội thoại (`TutorConversation`, `TutorMessage`) gắn với `subject_id` và bộ lọc tài liệu/chủ đề. | `[Confirmed]` |
| **FR-TUT-02** | Trả lời câu hỏi thông qua RAG trên `DocumentChunk` của user; gắn danh sách trích dẫn (`citations`) chứa `material_id`, `chunk_id`, `page_number`, `excerpt`. | `[Confirmed]` |
| **FR-TUT-03** | Nếu không có chunk nào vượt ngưỡng tương đồng tối thiểu (`cosine_similarity < 0.45` `[Assumption]`) hoặc ngữ cảnh không chứa thông tin trả lời, AI bắt buộc thông báo không đủ bằng chứng từ tài liệu đã tải lên. | `[Confirmed]` |
| **FR-TUT-04** | Hỗ trợ 4 chế độ phản hồi: `standard`, `simple`, `detailed`, `socratic` (hỏi gợi mở dẫn dắt tư duy). | `[Confirmed]` |
| **FR-TUT-05** | Sau khi giải thích một chủ đề cụ thể, AI có thể đính kèm `suggested_action` có cấu trúc (ví dụ `start_mini_test` cho `topic_id`) để UI hiển thị nút bấm 1-click. | `[Confirmed]` |

### 1.6. Learning Analytics & Personalization (`FR-ANA`)
| ID | Yêu cầu chức năng | Tag |
|---|---|---|
| **FR-ANA-01** | Ghi nhận mọi sự kiện học tập vào `LearningActivity` (tải tài liệu, nộp bài kiểm tra, hoàn thành/bỏ lỡ task, hoàn thành phiên Tutor). | `[Confirmed]` |
| **FR-ANA-02** | Cập nhật bảng `LearnerMastery` theo từng cặp `(user_id, topic_id)` sau mỗi lần nộp bài kiểm tra dựa trên công thức Adaptive Mastery xác định. | `[Confirmed]` |
| **FR-ANA-03** | Tổng hợp dữ liệu Dashboard và Analytics: điểm từng lần làm, điểm trung bình, mastery từng chủ đề kèm mức độ tin cậy, tỷ lệ hoàn thành task và danh sách chủ đề cần ưu tiên. | `[Confirmed]` |

### 1.7. Workspace & Integration Hub (`FR-INT`)
| ID | Yêu cầu chức năng | Tag |
|---|---|---|
| **FR-INT-01** | Lưu trữ kết nối dịch vụ ngoài trong `IntegrationConnection` (provider, status, scopes, encrypted tokens, last_synced_at). | `[Confirmed]` |
| **FR-INT-02** | *(Conditional MVP)* Hỗ trợ kết nối OAuth 2.0 với Google Calendar và đồng bộ các `StudyTask` của kế hoạch `active` lên lịch người dùng sau khi được xác nhận. Ghi đầy đủ kết quả vào `SyncLog`. | `[Assumption]` |
| **FR-INT-03** | Cung cấp endpoint xuất file `.ics` chuẩn RFC 5545 từ kế hoạch `active` (luôn khả dụng làm fallback an toàn). | `[Assumption]` |

---

## 2. Đặc tả Business Logic Xác định (Deterministic Rules & Algorithms)

### 2.1. Pipeline Chunking & Grounding (M1) `[Assumption]`
- **Chiến lược phân đoạn:**
  - Trích xuất text theo từng trang (`page_number = 1..N`), làm sạch ký tự điều khiển nhưng giữ nguyên dấu tiếng Việt (UTF-8 NFC).
  - Kích thước chunk mục tiêu: `600–800 tokens` (~2.400–3.200 ký tự tiếng Việt), độ chồng lấp (`overlap`): `100 tokens` (~15%).
  - Ưu tiên cắt tại ranh giới tiêu đề chương/mục hoặc hết đoạn văn; tuyệt đối không cắt giữa câu nếu tránh được.
  - Mỗi chunk lưu `page_start`, `page_end`, `section_title`, `char_count`, `token_count`, `content_hash` (SHA-256) để chống xử lý trùng.
- **Deduplication tài liệu:** Tính SHA-256 của file upload; nếu cùng `user_id` và `subject_id` đã có file cùng hash đang `ready`, cảnh báo người dùng thay vì embed lặp.
- **Trích xuất Topic:** Từ mục lục PDF (bookmarks/outline) nếu có; nếu không có mục lục, gửi danh sách tiêu đề/đoạn đầu các phần cho LLM sinh tối đa `3–12 topics` theo cấu trúc JSON schema rồi ánh xạ mỗi `DocumentChunk` về 1 `topic_id`.

### 2.2. Kiểm định Câu hỏi & Chấm điểm MCQ (M2) `[Confirmed]`
- **Bộ lọc `QuestionValidator` (bắt buộc 100% pass mới lưu DB):**
  1. `question_text` không rỗng (`15 <= length <= 1000`).
  2. `options` có đúng 4 khóa `["A", "B", "C", "D"]`, mỗi lựa chọn không rỗng và **không trùng nội dung** (sau khi chuẩn hóa chữ thường & khoảng trắng).
  3. `correct_option` nằm trong `{"A", "B", "C", "D"}`.
  4. `explanation` không rỗng (`>= 20 ký tự`).
  5. `source_chunk_id` tồn tại trong DB và thuộc đúng `user_id` và `material_id` yêu cầu.
- **Công thức chấm điểm (Backend-only):**
  - Với mỗi câu hỏi $i$ trong tổng $N$ câu: $\text{is\_correct}_i = (\text{selected\_option}_i == \text{correct\_option}_i)$.
  - Điểm phần trăm: $\text{score\_pct} = \text{round}\left(\frac{\sum \text{is\_correct}_i}{N} \times 100, 2\right)$.
  - Điểm quy đổi theo thang điểm của môn (`score_scale`, mặc định 10): $\text{scaled\_score} = \text{round}\left(\frac{\text{score\_pct}}{100} \times \text{score\_scale}, 2\right)$.
  - Điểm theo chủ đề $t$: $\text{topic\_accuracy}_t = \frac{\text{correct}_t}{\text{total}_t}$.

### 2.3. Adaptive Mastery Logic (M3 — Chốt chi tiết mục TBD của Ideation Doc) `[Assumption — Cần Team Confirm trước Day 3]`

> **Nguyên tắc bắt buộc từ Product Idea Document:** Không kết luận năng lực (`mastery`) chỉ từ một lần làm bài duy nhất; phải dùng nhiều quan sát và hiển thị trạng thái `insufficient_data` kèm mức độ tin cậy phù hợp khi thiếu dữ liệu.

#### A. Dữ liệu đầu vào cho mỗi cặp `(user_id, topic_id)`
- $Q$: Tổng số câu hỏi đã trả lời thuộc chủ đề $t$ trên tất cả các `AssessmentAttempt` đã nộp.
- $A$: Số lần làm bài (`distinct attempt_id`) có chứa ít nhất 1 câu thuộc chủ đề $t$.
- Danh sách các quan sát theo thứ tự thời gian $k = 1 \dots A$, mỗi quan sát có số câu $n_k$, số câu đúng $c_k$, và trọng số độ khó trung bình $w_k \in \{0.85\text{ (easy)},\ 1.0\text{ (medium)},\ 1.2\text{ (hard)}\}$.

#### B. Tính Điểm Mastery có trọng số theo độ mới (Recency-Weighted EWMA)
Sử dụng hệ số làm mượt $\alpha = 0.45$ để các lần làm bài gần nhất có ảnh hưởng mạnh hơn nhưng không xóa sạch lịch sử trước đó:
- Quan sát đầu tiên ($k = 1$):
  $$M_1 = \min\left(1.0,\ \frac{c_1}{n_1} \times \text{difficulty\_factor}_1\right)$$
  *(với $\text{difficulty\_factor}_k = 1.0$ trong MVP nếu câu hỏi không phân độ khó, hoặc theo $w_k$ giới hạn $[0.9, 1.1]$)*.
- Các quan sát tiếp theo ($k \ge 2$):
  - Trọng số mẫu của lần thi $k$: $\alpha_k = \min\left(0.60,\ \alpha \times \min\left(1.5, \frac{n_k}{3}\right)\right)$ (bài có nhiều câu hơn cập nhật mạnh hơn bài 1 câu).
  - Cập nhật:
    $$M_k = (1 - \alpha_k) \cdot M_{k-1} + \alpha_k \cdot \left(\frac{c_k}{n_k}\right)$$
- Giá trị cuối: $\text{mastery\_score} = \text{round}(M_A \times 100, 1) \in [0, 100]$.

#### C. Tính Mức độ tin cậy (`confidence_level`)
| Điều kiện quan sát ($Q$ câu, $A$ lần thi) | `confidence_level` | Ý nghĩa hiển thị cho người học |
|---|---|---|
| $Q < 3$ | `none` | Chưa đủ dữ liệu để đánh giá chủ đề này. |
| $Q \ge 3$ và $A = 1$ | `low` | Đánh giá sơ bộ từ 1 lần kiểm tra — nên luyện thêm để xác nhận. |
| ($Q \ge 6$ và $A \ge 2$) hoặc ($Q \ge 10$ và $A = 1$) | `medium` | Dữ liệu tương đối ổn định qua nhiều lượt luyện tập. |
| $Q \ge 12$ và $A \ge 3$ | `high` | Đánh giá tin cậy cao dựa trên nhiều lần luyện tập. |

#### D. Phân loại Trạng thái Mastery (`mastery_status`)
| Điều kiện | `mastery_status` | Nhãn tiếng Việt | Hành động ưu tiên gợi ý |
|---|---|---|---|
| $Q < 3$ | `insufficient_data` | Chưa đủ dữ liệu | Cần làm bài chẩn đoán hoặc mini-test. |
| $Q \ge 3$ và `mastery_score < 50` | `needs_focus` | Cần tập trung | Ưu tiên cao nhất trong Planner; gợi ý học lại tóm tắt & Tutor. |
| $Q \ge 3$ và `50 <= mastery_score < 75` | `developing` | Đang tiến bộ | Luyện tập củng cố và sửa câu sai. |
| $Q \ge 3$ và `75 <= mastery_score < 90` | `proficient` | Khá vững | Ôn nhanh trước ngày thi. |
| `mastery_score >= 90` và `confidence_level IN ('medium', 'high')` | `mastered` | Thành thạo | Chỉ xếp lịch ôn nhẹ giữ trí nhớ. *(Lưu ý: nếu `mastery_score >= 90` nhưng `confidence_level == 'low'` vì mới làm 1 lần, chỉ gán tối đa `proficient` để tránh kết luận sớm!)* |

---

### 2.4. Thuật toán Lập lịch & Điều chỉnh Kế hoạch (AI Study Planner — M3) `[Assumption]`

#### A. Tính điểm ưu tiên cho từng chủ đề (`priority_score`)
Với mỗi chủ đề $t$ thuộc môn học có ngày thi còn $D = \max(1, \text{days\_until\_exam})$ ngày và mục tiêu phần trăm $T = \frac{\text{target\_score}}{\text{score\_scale}} \times 100$:

1. **Khoảng trống năng lực (`mastery_gap`):**
   - Nếu `mastery_status == 'insufficient_data'`: gán mức thăm dò $\text{gap}_t = 0.65$ (ưu tiên đánh giá sớm).
   - Ngược lại: $\text{gap}_t = \max\left(0.10,\ \frac{T - \text{mastery\_score}_t}{100}\right)$.
2. **Hệ số độ khó / dung lượng (`weight_t`):** Tính từ tỷ lệ số chunk của chủ đề $t$ trên tổng số chunk môn học (chuẩn hóa về $[0.8, 1.3]$).
3. **Hệ số khẩn cấp (`urgency`):**
   - $D \le 3$: `1.5` | $4 \le D \le 7$: `1.25` | $8 \le D \le 14$: `1.0` | $D > 14$: `0.85`.
4. **Điểm ưu tiên tổng hợp:**
   $$\text{priority\_score}_t = \text{round}\left(100 \times (0.65 \cdot \text{gap}_t + 0.20 \cdot \text{weight\_norm}_t + 0.15 \cdot \text{missed\_penalty}_t) \times \text{urgency},\ 2\right)$$
   *(trong đó $\text{missed\_penalty}_t = 0.3$ nếu chủ đề $t$ vừa có task `missed` trong 48h gần nhất, ngược lại `0`)*.

#### B. Phân bổ phiên học vào khung giờ rảnh (Deterministic Slot Packing)
1. Xác định các khung giờ rảnh hợp lệ từ `now + 1h` đến `exam_date - 12h` theo `weekly_availability`.
2. Giới hạn mỗi ngày không vượt quá `daily_study_minutes` (mặc định `120 phút` nếu user bỏ trống) và mỗi task dài từ `30` đến `60 phút` (tránh phiên quá dài gây mệt mỏi).
3. Sắp xếp chủ đề theo `priority_score` giảm dần:
   - Chủ đề `insufficient_data`: xếp 1 task `read_summary` (30p) + 1 task `take_quiz` (30p).
   - Chủ đề `needs_focus`: xếp chuỗi `tutor_review` (45p) -> `review_mistakes` (30p) -> `take_quiz` (30p).
   - Chủ đề `developing`: xếp `read_summary` (30p) -> `take_quiz` (30p).
   - Chủ đề `proficient` / `mastered`: xếp 1 task ôn nhanh gần ngày thi (`30p`).
4. Nếu tổng thời lượng cần thiết vượt tổng quỹ giờ rảnh trước ngày thi:
   - Tự động cắt giảm các task của chủ đề `mastered`/`proficient` trước.
   - Gắn cờ cảnh báo `capacity_warning: true` và thông báo rõ số giờ còn thiếu cho người dùng.
5. Sau khi thuật toán deterministic sinh ra danh sách slot hợp lệ 100%, gọi LLM (1 lần duy nhất, cấu trúc JSON) để viết `priority_reason` tự nhiên, ngắn gọn cho từng task/kế hoạch. Nếu LLM timeout, dùng template tiếng Việt mặc định (`fallback_rationale`) — không bao giờ làm hỏng việc tạo lịch!

#### C. Quy tắc Kích hoạt Re-plan (Điều chỉnh kế hoạch)
Hệ thống tạo đề xuất `StudyPlan` mới (`status = draft_proposed`) khi xảy ra một trong các điều kiện sau:
1. Người dùng yêu cầu trực tiếp (*"Lập lại kế hoạch giúp tôi"*).
2. Có `>= 1` task quan trọng (`priority_score >= 60`) hoặc `>= 2` task bất kỳ chuyển trạng thái `missed`.
3. Một `AssessmentAttempt` mới nộp làm thay đổi `mastery_status` của ít nhất 1 chủ đề (ví dụ `insufficient_data -> needs_focus` hoặc `needs_focus -> proficient`) hoặc chênh lệch `mastery_score >= 15 điểm`.
4. Người dùng vừa tải thêm tài liệu mới (`document.processed`) bổ sung chủ đề mới vào môn học.

> **Ràng buộc bất biến `[Confirmed]`:** Mọi bản điều chỉnh tự động đều chỉ dừng ở `draft_proposed`. Các task đã `completed` trong kế hoạch cũ luôn được bảo toàn trong lịch sử; kế hoạch mới chỉ xếp lại các buổi học **từ thời điểm hiện tại trở đi**.
