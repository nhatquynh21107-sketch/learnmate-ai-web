# 03 — User Flows & Screen Specifications — LearnMate AI

> **Document Version:** 1.0  
> **Phạm vi:** Thiết kế luồng trải nghiệm người dùng (User Flows) và đặc tả chi tiết toàn bộ **10 màn hình** của MVP (Owner giao diện: M5, tích hợp backend M1–M4).

---

## 1. Kiến trúc thông tin & Bản đồ điều hướng (Information Architecture) `[Confirmed]`

```mermaid
flowchart TD
    Landing["/ (Landing Page)"] --> Auth["/auth/login & /auth/register"]
    Auth --> CheckProfile{"Đã hoàn tất Onboarding?"}
    CheckProfile -- "Chưa" --> Onboarding["/onboarding"]
    CheckProfile -- "Rồi" --> Dashboard["/dashboard (Learning Dashboard)"]
    Onboarding --> Dashboard

    subgraph AppShell["Unified AI Workspace Shell (Sidebar + Topbar)"]
        Dashboard
        Docs["/documents (Document Workspace)"]
        DocDetail["/documents/[id] (Summary & Topics)"]
        Assess["/assessments (Assessment Workspace)"]
        AssessTake["/assessments/[id]/take"]
        AssessRes["/assessments/[id]/result"]
        Tutor["/tutor (AI Tutor Workspace)"]
        Planner["/planner (Study Planner)"]
        Analytics["/analytics (Learning Analytics)"]
        Settings["/settings (Settings & Integrations)"]
    end

    Dashboard --> Docs
    Dashboard --> Assess
    Dashboard --> Planner
    Dashboard --> Tutor
    Dashboard --> Analytics
    Docs --> DocDetail
    DocDetail -- "Tạo bài kiểm tra đầu vào" --> AssessTake
    DocDetail -- "Hỏi AI Tutor về tài liệu" --> Tutor
    Assess --> AssessTake --> AssessRes
    AssessRes -- "Cập nhật Mastery & Đề xuất lịch" --> Planner
    AssessRes -- "Giải thích câu sai với Tutor" --> Tutor
    Tutor -- "Làm Mini-Test nhanh" --> AssessTake
    Planner -- "Mở tài liệu/Tutor cho task" --> Tutor
    Planner -- "Đồng bộ lịch ngoài" --> Settings
```

---

## 2. Các luồng trải nghiệm cốt lõi (Core User Flows)

### 2.1. Flow 1: Đăng ký, Đăng nhập & Onboarding 4 bước `[Confirmed]`
```mermaid
sequenceDiagram
    actor U as Sinh viên
    participant FE as Next.js Frontend
    participant Auth as Supabase Auth
    participant API as FastAPI Backend

    U->>FE: Truy cập /auth/register, nhập email & mật khẩu
    FE->>Auth: signUp(email, password)
    Auth-->>FE: Session JWT + user_id
    FE->>API: GET /api/v1/profile (Bearer JWT)
    API-->>FE: 200 { onboarding_completed: false }
    FE->>U: Chuyển hướng /onboarding

    Note over U,FE: Bước 1: Thông tin học tập (Ngành, năm học, môn học đầu tiên)
    Note over U,FE: Bước 2: Mục tiêu (Điểm mục tiêu, thang điểm, ngày thi)
    Note over U,FE: Bước 3: Lịch rảnh theo tuần & thời lượng học tối đa/ngày
    Note over U,FE: Bước 4: Xác nhận (Các mục bỏ trống được gắn cờ missing_fields)

    U->>FE: Nhấn "Hoàn tất thiết lập"
    FE->>API: PUT /api/v1/profile/onboarding
    API-->>FE: 200 LearnerProfile + Subject đầu tiên
    FE->>U: Chuyển tới /dashboard (kèm CTA "Tải tài liệu đầu tiên")
```

### 2.2. Flow 2: Luồng học tập End-to-End 8 bước (Kịch bản Demo chính) `[Confirmed]`
```mermaid
flowchart LR
    S1["1. Upload\nTải 4 chương PDF"] --> S2["2. Understand\nExtract, Chunk, Embed,\nTopics & Summary"]
    S2 --> S3["3. Assess\nOrchestrator tạo\nDiagnostic Quiz"]
    S3 --> S4["4. Diagnose\nBackend chấm điểm,\nAnalytics tính Mastery"]
    S4 --> S5["5. Plan\nPlanner đề xuất lịch\n→ User xác nhận"]
    S5 --> S6["6. Learn\nAI Tutor giải thích\n(RAG + Socratic)"]
    S6 --> S7["7. Evaluate\nLàm Mini-Test\ncho chủ đề yếu"]
    S7 --> S8["8. Adapt\nAnalytics cập nhật,\nAgent đề xuất sửa lịch"]
    S8 -. "User duyệt thay đổi" .-> S5
```

### 2.3. Flow 3: Đề xuất, Xác nhận & Điều chỉnh Kế hoạch học tập `[Confirmed]`
1. **Trigger:** Kết quả Diagnostic Quiz mới, kết quả Mini-Test mới, hoặc phát hiện `StudyTask` chuyển trạng thái `missed`.
2. **Orchestrator -> Planner Service:** Sinh bản kế hoạch đề xuất (`status = draft_proposed`) kèm lý do ưu tiên cho từng chủ đề và bảng so sánh khác biệt (diff) so với lịch hiện tại (nếu có).
3. **Human-in-the-Loop Gate:** UI hiển thị banner thông báo *"AI đề xuất điều chỉnh kế hoạch học tập"* tại Dashboard và trang Planner.
4. **Quyết định của người dùng:**
   - **Xác nhận (Approve):** Lịch đề xuất chuyển thành `active`, lịch cũ chuyển `superseded`, lưu bản ghi `StudyPlanRevision`.
   - **Từ chối (Reject):** Giữ nguyên lịch `active` hiện tại, không ghi đè.
   - **Tùy chỉnh nhẹ:** Người dùng tự đánh dấu `completed` / `skipped` hoặc đổi giờ task trong danh sách.

### 2.4. Flow 4: Hỏi đáp AI Tutor & Kích hoạt Mini-Test `[Confirmed]`
1. Người dùng chọn ngữ cảnh (Môn học / Tài liệu / Chủ đề) và chế độ phản hồi (`Standard`, `Simple`, `Detailed`, `Socratic`).
2. Nhập câu hỏi -> Backend thực thi RAG retrieval trên `document_chunks` của chính user.
3. **Nhánh đủ bằng chứng:** Tutor trả lời grounded kèm các chip trích dẫn `[Tên file • Trang X]`. Người dùng bấm vào chip để xem đoạn trích nguồn (`chunk snippet`). Nếu cuộc hội thoại kết thúc phần giải thích một khái niệm, Tutor hiển thị action card: **"Làm Mini-Test 5 câu về chủ đề này?"**.
4. **Nhánh thiếu bằng chứng:** Tutor trả lời rõ *"Tài liệu bạn tải lên hiện chưa đề cập đầy đủ thông tin về nội dung này"*, liệt kê những gì gần nhất có trong tài liệu (nếu có) và gợi ý tải thêm tài liệu.

### 2.5. Flow 5: Kết nối & Đồng bộ Google Calendar (Conditional MVP) `[Assumption]`
1. Người dùng vào `/settings` -> tab **Integrations** -> bấm **"Kết nối Google Calendar"**.
2. Backend tạo OAuth Authorization URL với scope tối thiểu (`calendar.events`) + tham số `state` chống CSRF -> chuyển hướng Google Consent Screen.
3. Callback trả về backend -> đổi lấy tokens -> mã hóa token lưu vào `integration_connections` -> chuyển người dùng về `/settings?connected=google_calendar`.
4. Tại `/planner`, khi kế hoạch đã ở trạng thái `active`, người dùng bấm **"Đồng bộ lên Google Calendar"** -> xem preview số sự kiện sẽ tạo -> xác nhận -> backend thực thi sync và ghi `SyncLog` (`synced` / `partial_failed` / `failed`). Không bao giờ báo "Đã đồng bộ" nếu API Google trả lỗi.

---

## 3. Đặc tả chi tiết 10 Màn hình (Screen Specifications)

### Screen 01: Landing Page (`/`) `[Confirmed]`
- **Mục đích:** Giới thiệu định vị sản phẩm, vòng lặp học tập 6 bước và điểm bắt đầu nhanh.
- **Thành phần UI chính:**
  - Hero section: Tiêu đề giá trị cốt lõi (UVP), nút CTA chính **"Bắt đầu miễn phí"** (`/auth/register`) và nút **"Đăng nhập"** (`/auth/login`).
  - Khối minh họa vòng lặp: *Understand -> Assess -> Plan -> Learn -> Evaluate -> Adapt*.
  - Khối giới thiệu 6 năng lực cốt lõi (Document, Assessment, Planner, Tutor, Analytics, Orchestrator).
  - Footer ghi chú rõ bản MVP và miễn trừ trách nhiệm về mục tiêu điểm số.
- **Trạng thái đặc biệt:** Nếu user đã đăng nhập, nút CTA đổi thành **"Vào Learning Dashboard"**.

### Screen 02: Authentication (`/auth/login`, `/auth/register`) `[Confirmed]`
- **Mục đích:** Đăng ký, đăng nhập và quản lý phiên an toàn qua Supabase Auth.
- **Thành phần UI & Validation:**
  - Form Đăng nhập: Email (format valid), Password (`>= 8` ký tự), nút Submit, link chuyển sang Đăng ký.
  - Form Đăng ký: Họ tên (`full_name`), Email, Password, Xác nhận Password.
- **Trạng thái:**
  - *Loading:* Disable nút submit, hiển thị spinner.
  - *Error:* Hiển thị thông báo lỗi thân thiện (sai mật khẩu, email đã tồn tại, mất kết nối) — không lộ stack trace.

### Screen 03: Onboarding (`/onboarding`) `[Confirmed]`
- **Mục đích:** Thu thập `LearnerProfile` ban đầu, môn học mục tiêu, deadline và khung giờ rảnh.
- **Cấu trúc Wizard 3 bước + 1 bước xác nhận:**
  - **Bước 1 — Học vấn & Môn học:** Ngành học, năm học, tên môn học mục tiêu đầu tiên (ví dụ: *Kinh tế học vi mô*).
  - **Bước 2 — Mục tiêu & Thời hạn:** Điểm mục tiêu (ví dụ `9.5`), thang điểm (`10` hoặc `4.0` hoặc `100`), ngày thi (`exam_date`, bắt buộc lớn hơn ngày hiện tại), mô tả mục tiêu ngắn. Hiển thị disclaimer nhỏ: *"Điểm mục tiêu giúp hệ thống ưu tiên lộ trình, không phải cam kết đảm bảo kết quả thi."*
  - **Bước 3 — Khả năng sắp xếp thời gian:** Lưới chọn khung giờ rảnh theo các ngày trong tuần (Sáng/Chiều/Tối hoặc giờ cụ thể `HH:MM - HH:MM`) và thời lượng học tối đa mỗi ngày (`30`–`480` phút).
- **Xử lý thiếu dữ liệu:** Người dùng có thể bỏ qua một số trường không bắt buộc (ví dụ ngành học/năm học); hệ thống đánh dấu rõ các trường thiếu (`profile_completeness`) để nhắc bổ sung sau thay vì tự suy diễn.

### Screen 04: Learning Dashboard (`/dashboard`) `[Confirmed]`
- **Mục đích:** Trung tâm điều khiển tổng quan: hôm nay cần học gì, tiến độ môn học ra sao, chủ đề nào cần ưu tiên và có đề xuất nào từ AI Orchestrator không.
- **Thành phần UI chính:**
  - **Subject Selector (Topbar):** Chuyển đổi giữa các môn học của user.
  - **AI Orchestrator Action Banner (Top):** Hiển thị đề xuất tiếp theo dựa trên ngữ cảnh thực tế (ví dụ: *"Bạn vừa tải xong 4 chương tài liệu — Bắt đầu bài kiểm tra đầu vào ngay?"* hoặc *"Có đề xuất điều chỉnh lịch học sau kết quả Mini-Test mới"* kèm nút xem & xác nhận).
  - **KPI Summary Cards (4 thẻ):** Đếm ngược ngày thi (`Còn X ngày`), Điểm trung bình luyện tập, Tỷ lệ hoàn thành task tuần này, Số chủ đề đang `needs_focus`.
  - **Today's Study Tasks:** Danh sách nhiệm vụ hôm nay với nút tick `Completed` / `Skip` và nút mở nhanh Tutor hoặc Quiz tương ứng.
  - **Topic Mastery Snapshot:** Danh sách rút gọn các chủ đề của môn học kèm badge trạng thái (`Chưa đủ dữ liệu`, `Cần tập trung`, `Đang tiến bộ`, `Thành thạo`) và độ tin cậy.
  - **Recent Activity & Workflow Status:** Trạng thái tài liệu đang xử lý hoặc workflow AI đang chạy.
- **Empty State:** Khi user chưa có tài liệu nào, hiển thị hướng dẫn 3 bước khởi đầu + nút lớn **"Tải lên tài liệu đầu tiên"**.

### Screen 05: Document Workspace (`/documents`, `/documents/[id]`) `[Confirmed]`
- **Mục đích:** Tải lên, quản lý tài liệu môn học, theo dõi tiến trình xử lý và đọc tóm tắt cấu trúc kèm trích dẫn.
- **Màn hình danh sách (`/documents`):**
  - Dropzone tải file (hỗ trợ kéo thả PDF; hiển thị giới hạn `<= 20 MB`, `<= 100 trang`). Chọn môn học đích trước/khi tải.
  - Bảng/Thẻ danh sách tài liệu: Tên file, dung lượng, số trang, ngày tải, **Status Badge** thân thiện người dùng (`Đã tải lên`, `Đang đọc tài liệu`, `Đang sắp xếp nội dung`, `Đang chuẩn bị tìm kiếm`, `Đang tạo tóm tắt`, `Sẵn sàng`, `Chưa xử lý được` kèm nút `Thử lại`).
  - Tự động polling trạng thái mỗi `3 giây` cho các file chưa ở trạng thái `ready` hoặc `failed`.
- **Màn hình chi tiết (`/documents/[id]`):**
  - **Tab 1 — Tóm tắt cấu trúc:** Tổng quan tài liệu, danh sách chương/chủ đề đã trích xuất, các ý chính, khái niệm & thuật ngữ cốt lõi kèm chip trang nguồn `[Trang X]`.
  - **Tab 2 — Cấu trúc Chủ đề (`Topics`):** Cây chủ đề gắn với tài liệu, trạng thái mastery hiện tại của từng chủ đề.
  - **Tab 3 — Đoạn trích gốc:** Cho phép kiểm tra nhanh các đoạn trích theo số trang để đối chiếu thông tin.
  - **Quick Action Bar:** Nút **"Tạo bài kiểm tra từ tài liệu này"** (gọi Orchestrator/Assessment) và nút **"Hỏi AI Tutor về tài liệu này"**.

### Screen 06: Assessment Workspace (`/assessments`, `/assessments/[id]/take`, `/assessments/[id]/result`) `[Confirmed]`
- **Mục đích:** Tạo bài luyện tập/kiểm tra đầu vào, làm bài trắc nghiệm tập trung, xem điểm chấm từ backend và học từ giải thích câu sai.
- **Trang danh sách & Khởi tạo (`/assessments`):**
  - Nút **"Tạo bài kiểm tra mới"** (Modal chọn: Môn học, loại bài `Diagnostic` / `Practice` / `Mini-Test`, phạm vi Tài liệu/Chủ đề, số câu `5` / `10` / `15`, mức độ khó).
  - Bảng lịch sử bài kiểm tra: Tên bài, loại bài, số câu, điểm số, trạng thái (`Chưa làm`, `Đang làm`, `Đã nộp`), ngày làm.
- **Trang làm bài (`/assessments/[id]/take`):**
  - Thanh tiến độ câu hỏi (`Câu 3/10`), bộ đếm thời gian làm bài (elapsed time, không bắt buộc auto-submit trừ khi bật chế độ thi thử).
  - Nội dung câu hỏi + 4 lựa chọn radio (`A`, `B`, `C`, `D`), nhãn chủ đề (`Topic badge`).
  - Bảng điều hướng nhanh các câu hỏi (đánh dấu câu đã trả lời / chưa trả lời).
  - Nút **"Nộp bài"** có hộp thoại xác nhận nếu còn câu chưa chọn.
- **Trang kết quả (`/assessments/[id]/result`):**
  - Tổng điểm (ví dụ `7.0/10 — 7/10 câu đúng`), thời gian làm bài.
  - **Phân tích theo Chủ đề (Topic Breakdown):** Thanh tiến độ tỷ lệ đúng của từng chủ đề trong bài thi + cập nhật trạng thái mastery mới.
  - **Chi tiết từng câu:** Đáp án người dùng chọn vs Đáp án đúng (`answer_key`), giải thích chi tiết vì sao đúng/sai, và **Trích dẫn nguồn** (`[Chương 2 • Trang 14]` kèm nút mở xem đoạn văn gốc).
  - **Next-Step Action Bar:**
    - Nút **"Hỏi AI Tutor giải thích thêm câu sai này"** (mở Tutor kèm sẵn ngữ cảnh câu hỏi).
    - Banner từ Orchestrator: **"Cập nhật kế hoạch học tập dựa trên kết quả này"** (dẫn tới xem bản nháp lịch mới tại `/planner`).

### Screen 07: AI Tutor Workspace (`/tutor`) `[Confirmed]`
- **Mục đích:** Hỏi đáp grounded theo tài liệu học phần, giảng giải đa mức độ, gợi mở Socratic và kích hoạt luyện tập nhanh.
- **Bố cục 2 cột (Desktop) / Drawer (Mobile):**
  - **Cột trái (Conversation & Context Panel):**
    - Danh sách hội thoại cũ + nút **"+ Cuộc trò chuyện mới"**.
    - Bộ lọc ngữ cảnh tài liệu (chọn Môn học, tất cả tài liệu hoặc chọn cụ thể file/chủ đề).
    - Bộ chọn phong cách giảng dạy: `Cơ bản`, `Dễ hiểu`, `Chi tiết`, `Gợi mở tư duy`.
  - **Cột phải (Chat Stream):**
    - Bong bóng tin nhắn hỗ trợ Markdown (bảng, danh sách, công thức cơ bản).
    - Mỗi câu trả lời của AI kèm **Citations Panel** có thể bấm mở rộng để xem nguyên văn `snippet` và số trang tài liệu.
    - Nếu không đủ bằng chứng: hiển thị callout cảnh báo nhẹ màu vàng *"Không tìm thấy thông tin đầy đủ trong tài liệu đã tải lên"*.
    - **Suggested Action Card:** Nút bấm trực tiếp ngay dưới câu trả lời khi phù hợp (ví dụ: *"Làm Mini-Test 5 câu về Cung - Cầu"*, *"Thêm buổi ôn chủ đề này vào kế hoạch"*).

### Screen 08: Study Planner (`/planner`) `[Confirmed]`
- **Mục đích:** Xem kế hoạch ôn tập theo ngày/tuần, cập nhật trạng thái nhiệm vụ và duyệt đề xuất điều chỉnh lịch từ AI.
- **Thành phần UI chính:**
  - **Header Controls:** Chuyển đổi góc nhìn `Theo ngày (List)` / `Theo tuần (Calendar Grid)`, nút **"Tạo / Lập lại kế hoạch"**, nút **"Đồng bộ Google Calendar"** (nếu feature flag bật) hoặc **"Xuất .ics"**.
  - **Pending Proposal Banner (khi có `draft_proposed`):**
    - Hiển thị lý do AI đề xuất thay đổi (ví dụ: *"Bạn đã bỏ lỡ 1 buổi ôn Chương 3 và điểm Mini-Test Chương 2 mới đạt 40%"*).
    - Bảng so sánh thay đổi (thêm/dời/ưu tiên task nào).
    - Hai nút rõ ràng: **"Chấp nhận kế hoạch mới"** và **"Giữ kế hoạch hiện tại"**.
  - **Task Cards:** Tiêu đề task, chủ đề liên quan, loại hoạt động (`Ôn tài liệu`, `Làm Quiz`, `Học với Tutor`, `Ôn lại câu sai`), khung giờ dự kiến, thời lượng, **Lý do ưu tiên (Priority Rationale)**, và selector trạng thái (`pending`, `in_progress`, `completed`, `missed`, `skipped`).
  - **Revision History Drawer:** Danh sách các phiên bản kế hoạch trước đó và thời điểm người dùng xác nhận.

### Screen 09: Learning Analytics (`/analytics`) `[Confirmed]`
- **Mục đích:** Theo dõi tiến độ học tập minh bạch theo môn và theo từng chủ đề, hiển thị rõ căn cứ dữ liệu.
- **Thành phần UI chính:**
  - Bộ lọc theo Môn học & khoảng thời gian (`7 ngày`, `30 ngày`, `Tất cả`).
  - **Biểu đồ xu hướng điểm số:** Điểm qua từng lần làm Assessment (`AssessmentAttempt`).
  - **Bảng Topic Mastery Matrix:** Tên chủ đề, Trạng thái mastery (5 mức màu rõ ràng), Độ tin cậy (`Không đủ dữ liệu` / `Thấp` / `Trung bình` / `Cao`), Số câu đã làm & số lần kiểm tra, Lần luyện tập gần nhất, nút hành động nhanh (**"Luyện ngay"** / **"Học với Tutor"**).
  - **Thống kê tuân thủ kế hoạch:** Tỷ lệ task `completed` vs `missed` vs `skipped`.
  - **Activity Timeline:** Dòng thời gian các hoạt động học tập gần đây (`LearningActivity`).
- **Thông điệp minh bạch:** Tooltip giải thích rõ tại sao một chủ đề đang ở trạng thái `insufficient_data` (ví dụ: *"Cần ít nhất 3 câu hỏi qua tối thiểu 2 lần luyện tập để đánh giá độ tin cậy trung bình"*).

### Screen 10: Settings & Integrations (`/settings`) `[Confirmed]`
- **Mục đích:** Quản lý hồ sơ học tập, mục tiêu, khung giờ rảnh, kết nối dịch vụ ngoài và quyền riêng tư dữ liệu.
- **Các Tab chính:**
  - **Tab 1 — Hồ sơ & Mục tiêu học tập:** Chỉnh sửa thông tin từ Onboarding (ngành, năm học, môn học, điểm mục tiêu, ngày thi, khung giờ rảnh). Lưu ý: thay đổi mục tiêu/ngày thi có tùy chọn gợi ý lập lại lịch (không tự ý ghi đè).
  - **Tab 2 — Tích hợp dịch vụ ngoài (Integrations):**
    - Thẻ **Google Calendar:** Trạng thái (`Chưa kết nối` / `Đã kết nối: email@...` / `Lỗi xác thực`), phạm vi quyền đã cấp (`scopes`), thời điểm đồng bộ gần nhất, bảng lịch sử `SyncLog`, nút **Kết nối / Ngắt kết nối**.
    - Thẻ preview Phase 2 (disabled): Google Drive, Notion, Anki.
  - **Tab 3 — Tài khoản & Quyền riêng tư:** Thông tin tài khoản, nút đăng xuất, cảnh báo bảo mật dữ liệu và nút yêu cầu xóa tài liệu/tài khoản (cascade delete).

---

### Screen 04B: Subject Portfolio (`/subjects`, `/subjects/[id]`) `[Confirmed]`
- **Mục đích:** Quản lý độc lập hồ sơ học tập (Portfolio) cho từng môn học của sinh viên; giúp tách biệt rõ tài liệu, mục tiêu điểm, ngày thi, năng lực mastery và kế hoạch của từng môn.
- **Màn hình danh sách (`/subjects`):**
  - Nút **"+ Thêm Portfolio môn mới"** (tên môn, mã môn, điểm mục tiêu, ngày thi).
  - Lưới thẻ từng môn học (có hiệu ứng Aurora Glow khi rê chuột): hiển thị mã môn, tên môn, đếm ngược ngày thi, thanh tiến độ Mastery tổng, mục tiêu điểm, số tài liệu đã tải và điểm trung bình.
- **Màn hình chi tiết Portfolio (`/subjects/[id]`):**
  - Bấm vào 1 môn sẽ kích hoạt ngữ cảnh toàn workspace sang môn đó (đồng bộ với bộ chọn môn ở Topbar/Sidebar) và hiển thị bản đồ năng lực theo từng chương, kho tài liệu riêng của môn và nút đi thẳng vào **Học & Luyện tập**.

---

## 4. Nguyên tắc UX, Responsive, UX Writing & Visual Design System `[Confirmed]`

- **Hệ thống Màu sắc, Font chữ `Geologica` & Hiệu ứng Aurora Glow:** Toàn bộ bảng màu, font chữ tiếng Việt **`Geologica`** + `JetBrains Mono`, điều hướng tinh gọn 4 nhóm lõi (Tổng quan, Hồ sơ môn học, Học & Luyện tập, Kế hoạch & Tiến độ) và hiệu ứng màu chuyển động theo con trỏ chuột được đặc tả chi tiết tại [13-ui-design-system.md](./13-ui-design-system.md).
- **Quy chuẩn UX Writing:** Toàn bộ văn bản hiển thị cho người dùng (nhãn, nút, thông báo lỗi, trạng thái trống, hộp thoại xác nhận) bắt buộc tuân thủ [14-ux-writing-and-copy-guide.md](./14-ux-writing-and-copy-guide.md) — không hiển thị thuật ngữ kỹ thuật như `RAG`, `grounded`, `chunks`, `vector`, `orchestrator` hay tên enum hệ thống lên giao diện.
- **Desktop-first + Mobile-usable:** Sidebar `248px` thu gọn thành drawer trên màn hình `< 1024px`; 4 Quick-Action/KPI cards chuyển từ `4 cột -> 2 cột -> 1 cột`.
- **Feedback tức thì & Chống bấm đúp:** Mọi thao tác kích hoạt AI (sinh quiz, lập lịch, gửi chat, xác nhận lịch) phải có trạng thái loading rõ ràng và gửi kèm `Idempotency-Key` để ngăn tạo trùng dữ liệu.
- **Minh bạch nguồn & trạng thái AI:** Luôn phân biệt rõ dữ liệu đã lưu xác định (điểm số, lịch đã xác nhận) với đề xuất AI (bản nháp lịch `draft_proposed`, câu trả lời có nguồn trích dẫn hoặc cờ `insufficient_evidence`).


---

# 13 — UI Design System & Visual Guidelines — LearnMate AI

> **Document Version:** 1.0  
> **Visual Direction:** **Modern Bright EdTech SaaS** — Tươi sáng, thân thiện học thuật, cấu trúc rõ ràng theo thẻ (card-based), dùng tông **Royal Cobalt Blue** làm trục nhận diện kết hợp hệ **4 màu pastel chức năng** (Blue, Emerald, Purple, Amber) để phân tách nhanh hành động, chỉ số và biểu đồ.  
> **UI Stack:** Next.js (App Router) + Tailwind CSS + `shadcn/ui` + Lucide Icons + Recharts `[Confirmed]`  
> **Owner:** M5 (Frontend & Integration)

---

## 1. Hệ thống Màu sắc (Color Palette & Design Tokens) `[Confirmed]`

### 1.1. Bảng màu Nền & Bề mặt (Canvas & Surfaces — Light Mode First)
| Token | HEX | Tailwind gợi ý | Mục đích sử dụng |
|---|---|---|---|
| `--bg-canvas` | `#F4F7FC` | `bg-[#F4F7FC]` | Nền tổng thể của workspace (xám-xanh rất dịu giúp thẻ trắng nổi khối). |
| `--bg-surface` | `#FFFFFF` | `bg-white` | Nền Sidebar trái, Topbar, Card nội dung, Modal, Dropdown. |
| `--bg-subtle` | `#F1F5FA` | `bg-[#F1F5FA]` | Nền ô Date Pill (`28 DEC`), ô tìm kiếm phụ, thanh tiến độ track, hover nhẹ. |
| `--border-default` | `#E5ECF6` | `border-[#E5ECF6]` | Viền mỏng `1px` cho các thẻ trắng, thanh tìm kiếm, đường phân tách. |
| `--border-strong` | `#CBD5E1` | `border-slate-300` | Viền input khi focus hoặc viền nút Secondary. |

### 1.2. Màu Thương hiệu Chính (Primary Royal EdTech Blue)
| Token | HEX | Mục đích sử dụng |
|---|---|---|
| `--brand-navy` | `#0F2A6B` | Tiêu đề thương hiệu (`LearnMate AI`), heading chính nổi bật. |
| `--brand-primary` | `#1552D6` | Active item trên Sidebar (pill xanh dương đậm), nút CTA chính, đường line chart chính, thanh progress bar. |
| `--brand-primary-hover` | `#1041AE` | Trạng thái hover của nút CTA chính. |
| `--brand-electric` | `#2563EB` | Điểm nhấn sáng trên gradient Hero Banner, active tab, link văn bản. |
| `--brand-soft` | `#EEF4FF` | Nền thẻ promo góc dưới Sidebar, nền Quick-Action Card #1, nền citation chip hover. |
| `--hero-gradient` | `linear-gradient(135deg, #0D3896 0%, #1956D8 55%, #0E44B8 100%)` | Nền **Hero Welcome Banner** trên Dashboard (kèm hoa văn dot-grid/tech mờ `opacity: 0.12`). |

### 1.3. Hệ 4 Màu Chức năng (4-Color Functional Accents)
Dùng nhất quán trên **4 Quick-Action Cards**, **4 KPI Stat Cards**, và **Biểu đồ** để người học quét thông tin nhanh trong < 2 giây:

| Nhóm chức năng | Solid / Button / Icon | Soft Card Background | Dark Text / Label | Ánh xạ trong LearnMate AI |
|---|---|---|---|---|
| **Blue (Knowledge)** | `#1D5CE5` | `#EEF4FF` | `#123EA3` | Tài liệu (`Documents`), Số bài đã làm, Đường `Score Trend`. |
| **Emerald (Action/Growth)** | `#12B76A` (CTA `#15A359`) | `#ECFDF3` | `#0B6E3B` | Kế hoạch học (`Study Planner`), Điểm trung bình, Trend tăng (`+15%`), Trạng thái `Live / Hôm nay`. |
| **Purple (AI & Insights)** | `#7C3AED` | `#F4F0FF` | `#5B21B6` | Gia sư AI (`AI Tutor`), Kết quả đánh giá, Chỉ số chủ đề đạt chuẩn, Đề xuất Orchestrator. |
| **Amber/Orange (Focus/Eval)** | `#F59E0B` (CTA `#EA8A0C`) | `#FFF6E8` | `#B45309` | Bài kiểm tra (`Assessments`), Analytics, Trạng thái `Sắp tới`, Cảnh báo chú ý. |

### 1.4. Hệ màu Ngữ nghĩa Đặc thù của LearnMate AI
#### A. 5 Trạng thái `LearnerMastery` (dùng trên Badge, Bảng Analytics & Donut Chart)
| `mastery_status` | Nhãn tiếng Việt | Text / Dot Color | Badge Background | Border |
|---|---|---|---|---|
| `insufficient_data` | Chưa đủ dữ liệu | `#475569` | `#F1F5F9` | `#CBD5E1` |
| `needs_focus` | Cần tập trung | `#DC2626` | `#FEF2F2` | `#FECACA` |
| `developing` | Đang tiến bộ | `#D97706` | `#FFFBEB` | `#FDE68A` |
| `proficient` | Khá vững | `#1D5CE5` | `#EFF6FF` | `#BFDBFE` |
| `mastered` | Thành thạo | `#059669` | `#ECFDF3` | `#A7F3D0` |

#### B. Trạng thái Hệ thống, Task & AI Guardrails
| Trạng thái | Màu chữ | Nền badge | Ghi chú sử dụng |
|---|---|---|---|
| Task `completed` / Doc `ready` | `#0B6E3B` | `#DCFCE7` | Hoàn thành / Sẵn sàng học. |
| Task `in_progress` / `today` | `#1552D6` | `#DBEAFE` | Đang thực hiện / Lịch hôm nay. |
| Task `pending` / `upcoming` | `#B45309` | `#FEF3C7` | Sắp diễn ra. |
| Task `missed` / Doc `failed` | `#DC2626` | `#FEE2E2` | Bỏ lỡ / Lỗi cần xử lý hoặc retry. |
| Task `skipped` | `#64748B` | `#F1F5F9` | Đã bỏ qua có chủ đích. |
| AI `insufficient_evidence` | `#92400E` | `#FFFBEB` (viền `#F59E0B`) | Callout trong AI Tutor khi tài liệu không đủ bằng chứng. |
| AI `draft_proposed` Banner | `#4C1D95` | `#F5F3FF` (viền `#8B5CF6`) | Banner đề xuất kế hoạch mới chờ người dùng xác nhận. |

### 1.5. Màu Chữ (Typography Colors)
| Vai trò | HEX | Tỷ lệ tương phản trên `#FFFFFF` |
|---|---|---|
| Heading chính (Brand/Page Title) | `#0F2A6B` | `12.6:1` (AAA) |
| Heading phụ / Card Title | `#0F172A` | `17.9:1` (AAA) |
| Nội dung chính (Body) | `#334155` | `10.1:1` (AAA) |
| Chữ phụ / Mô tả / Label nhỏ | `#64748B` | `4.8:1` (AA) |
| Placeholder input | `#94A3B8` | — |

---

## 2. Hệ thống Font chữ (Typography — Tối ưu Tiếng Việt) `[Confirmed]`

### 2.1. Lựa chọn Font Family (Google Fonts via `next/font/google`)
- **Primary UI & Heading Font:** **`Geologica`** *(Variable Font, 9 styles, Weight `100–900`, hỗ trợ đầy đủ bộ dấu **Tiếng Việt** `vietnamese` subset — nét Sans Serif hình học hiện đại, cân đối, sắc nét trên cả tiêu đề đậm lẫn văn bản học tập).*
- **Monospace / Numeric Utility Font:** **`JetBrains Mono`** *(chỉ dùng cho đồng hồ đếm ngược làm bài `01:29:45` và mã môn `ECO201`).*
- **Quy tắc số liệu:** Toàn bộ số KPI, phần trăm điểm (`85%`, `9.5/10`), ngày giờ và bộ đếm thời gian **bắt buộc** dùng `tabular-nums` (`font-variant-numeric: tabular-nums`) để không giật layout khi cập nhật.

### 2.2. Thang cỡ chữ (Type Scale)
| Cấp độ | Font Size / Line Height | Weight | Tracking | Ví dụ áp dụng |
|---|---|---|---|---|
| **Display / Hero Title** | `26px–28px` / `34px` | `700 (Bold)` | `-0.02em` | *"Chào mừng trở lại, Minh Anh! 👋"* |
| **Page Title** | `22px–24px` / `30px` | `700 (Bold)` | `-0.02em` | *"LearnMate AI"*, *"Document Workspace"* |
| **KPI Metric Value** | `24px–26px` / `32px` | `700 (Bold)` | `-0.01em` | `12`, `85%`, `8.5/10`, `3/4` |
| **Section Heading** | `16px–18px` / `24px` | `600 (SemiBold)` | `-0.01em` | *"Tổng quan hiệu suất"*, *"Xu hướng điểm số"* |
| **Card Title** | `15px` / `22px` | `600 (SemiBold)` | `0` | *"Tải tài liệu"*, *"Hồ sơ người học"* |
| **Body / Nav Item / Button** | `14px` / `20px` | `400` / `500` | `0` | Nội dung câu hỏi MCQ, câu trả lời Tutor, mục Sidebar |
| **Caption / Subtitle / Meta** | `12px–13px` / `18px` | `400` / `500` | `0` | *"Tài liệu thông minh, Lộ trình thích ứng"*, `10:00 - 11:30` |
| **Micro Badge / Pill** | `11px–12px` / `16px` | `600 (SemiBold)` | `+0.01em` | `Hôm nay`, `Sắp tới`, `Cần tập trung`, `[Trang 14]` |

---

## 3. Bo góc, Đổ bóng & Khoảng cách (Spacing, Radius & Elevation) `[Confirmed]`

- **Hệ lưới khoảng cách:** Base `4px` (`gap-4` = `16px`, `gap-5` = `20px`, `gap-6` = `24px`).
- **Padding Card chuẩn:** `20px` (`p-5`) cho thẻ lớn & biểu đồ; `16px` (`p-4`) cho KPI card & Quick-Action card.
- **Border Radius:**
  - Hero Banner & Thẻ chứa lớn (`Card`): `16px` (`rounded-2xl`)
  - Nút bấm (`Button`), Sidebar Active Pill, Search Bar, Date Pill: `10px–12px` (`rounded-xl`)
  - Icon Square Badge (`40×40px` trong KPI card): `12px` (`rounded-xl`)
  - Status Pill / Citation Chip: `9999px` (`rounded-full`) hoặc `8px` (`rounded-lg`)
- **Elevation (Đổ bóng mềm hiện đại):**
  - Default Card: `box-shadow: 0 2px 10px rgba(15, 42, 107, 0.04); border: 1px solid #E5ECF6;`
  - Hover Card: `box-shadow: 0 8px 20px rgba(15, 42, 107, 0.08); transform: translateY(-1px);`
  - Floating Glass Widget trên Hero Banner: `background: rgba(255, 255, 255, 0.94); backdrop-filter: blur(8px); box-shadow: 0 10px 25px rgba(13, 56, 150, 0.22);`

---

## 4. Kiến trúc Bố cục (Layout Blueprint — Ánh xạ trực tiếp cho LearnMate AI) `[Confirmed]`

Cấu trúc App Shell 3 vùng nhất quán trên toàn bộ workspace, đặc biệt tối ưu **Learning Dashboard (`/dashboard`)** theo đúng bố cục trực quan của phong cách EdTech Portal:

```text
┌───────────────────┬───────────────────────────────────────────────────────────────────┐
│   LEFT SIDEBAR    │ TOP BAR: [LearnMate AI + Chọn Môn ▼] [🔍 Tìm kiếm...] [🔔³][⚡][Avatar]
│   (248px fixed)   ├───────────────────────────────────────────────────────────────────┤
│                   │ HERO BANNER (Royal Blue Gradient, rounded-2xl)                    │
│ [Logo LearnMate]  │  Chào mừng trở lại, Minh Anh! 👋          ┌───────────────┐       │
│                   │  Còn 7 ngày tới kỳ thi Kinh tế vi mô.     │ ⏱ Còn 7 ngày  │       │
│ ┏━━━━━━━━━━━━━━━┓ │  [▶ Bắt đầu lộ trình AI  >]               │ Mục tiêu 9.5  │       │
│ ┃ 🏠 Dashboard  ┃ │                                           └───────────────┘       │
│ ┗━━━━━━━━━━━━━━━┛ │                                                ┌───────────────┐  │
│  📄 Tài liệu      │                                                │ ✓ Trung bình  │  │
│  📝 Kiểm tra      │                                                │   8.2/10 ↗    │  │
│  📅 Kế hoạch học  │                                                └───────────────┘  │
│  🤖 AI Tutor      ├──────────────────────────────────────────────┬────────────────────┤
│  📊 Phân tích     │ 4 PASTEL QUICK-ACTION CARDS (grid-cols-4)    │ RIGHT RAIL (320px) │
│  👤 Hồ sơ         │ [Blue: Tài liệu] [Green: Lịch học]           │ ┌────────────────┐ │
│  ⚙️ Cài đặt       │ [Purple: Tutor ] [Orange: Làm đề ]           │ │ Hồ sơ học tập  │ │
│  🚪 Đăng xuất     ├──────────────────────────────────────────────┤ │ Ngành Kinh tế  │ │
│                   │ PERFORMANCE OVERVIEW (4 White KPI Cards)     │ │ Hồ sơ: 80% ━━━ │ │
│ ┌───────────────┐ │ [12 Bài làm] [85% ĐTB] [3/4 Chủ đề] [80%Task]│ └────────────────┘ │
│ │   🎓 🏆       │ ├──────────────────────────┬───────────────────┤ ┌────────────────┐ │
│ │ Học có định   │ │ SCORE TREND (Spline)     │ TOPIC MASTERY     │ │ Lịch học sắp   │ │
│ │ hướng. Thích  │ │ 100 ┤          • 85%     │ (Donut Chart)     │ │ tới   Xem hết  │ │
│ │ ứng mỗi ngày. │ │  50 ┤  •──•──•           │  ╭───╮ • Ch1 85%  │ │ [28] Ôn Ch.2   │ │
│ └───────────────┘ │   0 └──────────────────  │  ╰───╯ • Ch2 40%  │ │ [29] Mini-Test │ │
│                   │                          │        • Ch3 68%  │ └────────────────┘ │
│                   │                          │        • Ch4 90%  │ ┌────────────────┐ │
│                   │                          │                   │ │ ✨ Đề xuất AI  │ │
│                   │                          │                   │ │ Điều chỉnh lịch│ │
│                   │                          │                   │ │ [Xem & Duyệt]  │ │
│                   │                          │                   │ └────────────────┘ │
└───────────────────┴──────────────────────────┴───────────────────┴────────────────────┘
```

### Quy tắc áp dụng cho 9 Màn hình còn lại (Đồng bộ 100% Design System)
- **Sidebar & Topbar:** Giữ nguyên trên tất cả các màn hình sau khi đăng nhập (`/dashboard`, `/documents`, `/assessments`, `/tutor`, `/planner`, `/analytics`, `/settings`), chỉ ngoại trừ `/assessments/[id]/take` (chế độ làm bài tập trung: thu gọn Sidebar để sinh viên không bị phân tâm).
- **Document Workspace (`/documents`):** Header card pastel xanh dương cho Dropzone Upload; bảng danh sách file trên thẻ trắng với Status Pill màu ngữ nghĩa; trang chi tiết dùng Tab pill xanh dương (`Tóm tắt` / `Chủ đề` / `Nguồn gốc`) và chip `[Trang X]` màu `#EEF4FF`.
- **Assessment Workspace (`/assessments/[id]/take`):** Thẻ câu hỏi trắng rộng rãi (`rounded-2xl`), 4 phương án `A/B/C/D` dạng selectable card (chưa chọn viền `#E5ECF6`, đang chọn nền `#EEF4FF` viền `2px #1552D6`); thanh tiến độ xanh dương trên cùng; đồng hồ đếm thời gian `JetBrains Mono` ở góc phải. Trang kết quả dùng đúng 4 màu trạng thái (xanh lá cho câu đúng, đỏ dịu cho câu sai) kèm hộp trích dẫn nguồn.
- **AI Tutor Workspace (`/tutor`):** Khung 2 cột trong thẻ trắng; tin nhắn user màu `#1552D6` chữ trắng (`rounded-2xl rounded-tr-sm`); tin nhắn AI nền `#F8FAFC` viền `#E5ECF6` kèm Citations Chips màu `#EEF4FF` bấm mở rộng; Suggested Mini-Test Card dùng viền & nút tím `#7C3AED` hoặc xanh dương `#1552D6`; khung cảnh báo thiếu bằng chứng dùng nền vàng dịu `#FFFBEB`.
- **Study Planner (`/planner`):** Khi có bản nháp `draft_proposed`, hiển thị **Proposal Banner tím-xanh** nổi bật ngay đầu trang với 2 nút rõ ràng (`Chấp nhận kế hoạch` xanh lá `#12B76A` / `Giữ lịch cũ` viền xám). Task card dùng Date Pill `#F1F5FA` và badge màu theo loại task & trạng thái.
- **Landing Page (`/`) & Auth (`/auth/*`):** Dùng chung Royal Blue Gradient Hero (`#0D3896 -> #1956D8`), nền `#F4F7FC`, thẻ tính năng 4 màu pastel giống Dashboard để tạo sự liền mạch từ trang giới thiệu vào trong app.

---

## 5. Đặc tả Chi tiết Thành phần UI (Component Tokens)

### 5.1. Hero Welcome Banner
- **Nền:** `bg-gradient-to-r from-[#0D3896] via-[#1956D8] to-[#0F47C7]`, `rounded-2xl`, `p-6 md:p-7`, `min-h-[168px]`.
- **Nút CTA trên Banner:** Nền trắng `#FFFFFF`, chữ `#0F2A6B` `font-semibold`, `rounded-xl px-5 py-2.5 shadow-sm hover:bg-[#EEF4FF]`, icon mũi tên `>`.
- **2 Floating Metric Cards bên phải banner (ẩn trên màn hình nhỏ `< md`):** Nền `bg-white/95 backdrop-blur-md rounded-xl p-3.5 shadow-lg`, hiển thị đếm ngược kỳ thi / thời gian phiên học và điểm trung bình gần nhất + mini sparkline xanh lá.

### 5.2. 4 Quick-Action Cards (Pastel Tinted)
- Mỗi thẻ có cấu trúc thống nhất:
  - Nền pastel theo nhóm màu (`#EEF4FF` / `#ECFDF3` / `#F4F0FF` / `#FFF6E8`), `rounded-2xl p-4 border border-white/80`.
  - Hàng trên: Icon minh họa kích thước `44×44px` + Tiêu đề (`15px SemiBold`) + Mô tả 1–2 dòng (`12px text-slate-600`).
  - Hàng dưới: Nút full-width bo góc `rounded-xl py-2 px-3 text-xs font-semibold text-white` với màu solid tương ứng + icon `→`.

### 5.3. Biểu đồ (Recharts Configuration)
- **Score Trend (Area/Line Chart):**
  - `type="monotone"` (đường cong mượt), stroke `#1D5CE5` (`strokeWidth={2.5}`).
  - Gradient fill dưới đường biểu đồ từ `rgba(29, 92, 229, 0.16)` xuống `rgba(29, 92, 229, 0.0)`.
  - Grid ngang đứt nét màu `#E5ECF6`, ẩn trục dọc thô, nhãn trục X/Y màu `#64748B` cỡ `11px`.
  - Tooltip dạng thẻ trắng nổi (`rounded-xl shadow-md border-[#E5ECF6]`) hiện điểm % + ngày làm bài.
- **Topic Mastery / Subject Performance (Donut Chart):**
  - Inner radius `62%`, outer radius `86%`, `paddingAngle={3}`.
  - Bảng màu phân khúc: `#1D5CE5` (Blue), `#14B8A6` (Teal), `#F59E0B` (Amber), `#7C3AED` (Purple), `#EF4444` (Needs Focus).
  - Legend bố trí bên phải biểu đồ, hiển thị chấm tròn màu + Tên chủ đề + tỷ lệ `%` đậm (`tabular-nums`).

---

## 6. Mã Cấu hình Sẵn cho M5 (`globals.css` & `layout.tsx`) `[Assumption]`

### 4.1. Cấu trúc Điều hướng Tinh gọn (4 Nhóm lõi) & Subject Portfolio `[Confirmed]`
Để tránh dàn trải quá nhiều mục trên Sidebar và tránh trùng lặp thẻ trên Dashboard:
1. **Tổng quan (`/dashboard`):** Hero Banner có hiệu ứng Aurora + 3 thẻ vòng lặp học tập (Tài liệu, Đánh giá/Tutor, Kế hoạch) + Xu hướng điểm số & Năng lực theo chương + Cột phải (Lịch sắp tới & Đề xuất AI).
2. **Portfolio Môn học (`/subjects`, `/subjects/[id]`):** Không gian quản lý độc lập cho **từng môn học** (mỗi môn có mục tiêu điểm, đếm ngược ngày thi, kho tài liệu, bản đồ mastery, lịch ôn tập và AI Tutor riêng) + bộ chuyển nhanh môn học ở Topbar/Sidebar.
3. **Học & Luyện tập (`/study` với 3 sub-tabs):** Hợp nhất **Tài liệu & Tóm tắt** + **Gia sư AI (RAG)** + **Luyện Mini-Test / Đề thi** trong cùng ngữ cảnh của môn đang chọn.
4. **Kế hoạch & Tiến độ (`/planner`):** Kế hoạch ôn tập thích ứng, duyệt bản đề xuất `draft_proposed`, xuất `.ics` / Google Calendar và Ma trận Năng lực (`LearnerMastery`).

### 4.2. Motion & Hiệu ứng Màu Huyền Ảo Chuyển Động khi Rê Chuột (Interactive Aurora & Iridescent Glow) `[Confirmed]`
- **Aurora Hero Banner:** Kết hợp 3 dải màu mờ chuyển động chậm (`auroraDrift` 11s: Royal Blue `#1743B8` -> Violet `#A855F7` -> Cyan `#38BDF8`) cùng lớp **Cursor Spotlight** (`radial-gradient` bám tọa độ chuột `--hx`, `--hy`).
- **Iridescent Glow Cards (Dashboard, Portfolio & Action Cards):** Khi rê chuột qua thẻ, kích hoạt đồng thời:
  - Lớp ánh sáng bề mặt cực nhẹ (`opacity <= 0.16`) chạy theo tọa độ chuột `--mx`, `--my`.
  - Viền phát sáng ánh cực quang (`1.5px` gradient Blue -> Purple -> Cyan dùng CSS `mask-composite: exclude`) chạy dọc theo vị trí con trỏ chuột.
  - Nhấc nhẹ thẻ `translateY(-2px)` với cubic-bezier mượt (`0.22, 1, 0.36, 1`).
- **Shifting Gradient CTA Buttons:** Nút chính dùng `background-size: 200% 200%` trượt gradient từ xanh dương sang tím-cyan khi hover.
- **Quy tắc hiệu năng & Accessibility:** Toàn bộ hiệu ứng chỉ dùng CSS custom properties + GPU-accelerated transforms (`transform`, `opacity`), tuyệt đối tôn trọng `@media (prefers-reduced-motion: reduce)` và **không bao giờ làm giảm độ tương phản văn bản**.

### 6.1. `frontend/app/layout.tsx` (Load Font `Geologica` chuẩn Tiếng Việt)
```tsx
import { Geologica, JetBrains_Mono } from "next/font/google";

const geologica = Geologica({
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-mono",
  display: "swap",
});
```

### 6.2. `frontend/app/globals.css` (Design Tokens CSS Variables)
```css
:root {
  /* Surfaces */
  --bg-canvas: #F4F7FC;
  --bg-surface: #FFFFFF;
  --bg-subtle: #F1F5FA;
  --border-default: #E5ECF6;

  /* Brand Primary */
  --brand-navy: #0F2A6B;
  --brand-primary: #1552D6;
  --brand-primary-hover: #1041AE;
  --brand-electric: #2563EB;
  --brand-soft: #EEF4FF;

  /* Functional 4-Color Accents */
  --accent-blue: #1D5CE5;
  --accent-blue-soft: #EEF4FF;
  --accent-green: #12B76A;
  --accent-green-soft: #ECFDF3;
  --accent-purple: #7C3AED;
  --accent-purple-soft: #F4F0FF;
  --accent-amber: #F59E0B;
  --accent-amber-soft: #FFF6E8;

  /* Semantic Mastery */
  --mastery-insufficient: #64748B;
  --mastery-needs-focus: #DC2626;
  --mastery-developing: #D97706;
  --mastery-proficient: #1D5CE5;
  --mastery-mastered: #059669;

  /* Text */
  --text-heading: #0F2A6B;
  --text-primary: #0F172A;
  --text-body: #334155;
  --text-muted: #64748B;
}

body {
  background-color: var(--bg-canvas);
  color: var(--text-body);
  font-family: var(--font-sans), system-ui, -apple-system, sans-serif;
}
```

---

## 7. Responsive & Accessibility Rules `[Confirmed]`

- **Desktop (`>= 1280px`):** Đủ 3 vùng (Left Sidebar `248px` + Main Content + Right Rail `320px`).
- **Laptop nhỏ / Tablet ngang (`1024px–1279px`):** Sidebar thu gọn hoặc giữ `220px`, Right Rail xếp xuống dưới Main Content thành hàng ngang 3 thẻ.
- **Tablet dọc & Mobile (`< 1024px`):**
  - Sidebar ẩn vào Hamburger Drawer từ cạnh trái.
  - 4 Quick-Action Cards và 4 KPI Cards tự động chuyển `grid-cols-2` (hoặc `grid-cols-1` trên `< 480px`).
  - Hai biểu đồ xếp dọc 1 cột.
- **Accessibility:** Mọi nút bấm đạt kích thước tối thiểu `40×40px`, trạng thái focus có vòng `focus-visible:ring-2 focus-visible:ring-[#1552D6]`, không dùng màu sắc đơn độc để truyền đạt trạng thái mastery (luôn đi kèm nhãn chữ và icon).


---

# 14 — UX Writing Audit & Microcopy Guide — LearnMate AI

> **Document Version:** 1.0  
> **Đối tượng người dùng:** Sinh viên đại học  
> **Phong cách ngôn ngữ:** Tự nhiên, rõ nghĩa, chuyên nghiệp nhưng gần gũi; không lộ thuật ngữ kỹ thuật/AI, không văn phong quảng cáo quá mức, không lạm dụng emoji hoặc dấu chấm than.  
> **Phạm vi giới hạn:** Chỉ chuẩn hóa **nội dung hiển thị cho người dùng (User-facing UI)**. Không thay đổi enum database, mã lỗi kỹ thuật `ERR_*`, API contract, business logic hay system prompt phía backend.

---

## 1. Quy ước Xưng hô & Từ điển Thuật ngữ Sản phẩm (Product Glossary)

- **Xưng hô nhất quán:** Gọi người dùng là **"bạn"**; xưng hệ thống là **"LearnMate AI"** hoặc dùng câu chủ động lược chủ ngữ (ví dụ *"Đã lưu lịch học mới"*, *"Chưa có tài liệu nào"*).
- **Cấm xuất hiện trên giao diện người dùng (UI Blacklist):** `grounded`, `RAG`, `retrieval`, `orchestrator`, `orchestration`, `context window`, `embedding`, `vector`, `chunk`, `token`, `agent execution`, `deterministic`, `backend`, `diff`, `draft_proposed`, `insufficient_evidence`, `mastery` (dạng tiếng Anh thô), `Socratic` (khi không giải thích).

| Khái niệm kỹ thuật (Backend / Spec) | Tên hiển thị chuẩn trên UI Tiếng Việt |
|---|---|
| `Central Learning Orchestrator` | Gợi ý học tập / Trợ lý điều chỉnh lộ trình |
| `Document Intelligence` / `Chunks` / `Embeddings` | Xử lý tài liệu / Đọc & phân mục tài liệu |
| `RAG` / `Grounded response` | Trả lời theo tài liệu của bạn (kèm số trang tham chiếu) |
| `Adaptive Assessment` | Luyện tập & Kiểm tra |
| `Diagnostic Quiz` | Bài kiểm tra đầu vào |
| `Mini-Test` | Kiểm tra nhanh |
| `LearnerMastery` / `Topic Mastery` | Mức độ nắm vững theo chủ đề |
| `Knowledge Gap Detected` | Chủ đề cần ôn thêm |
| `Study Plan (draft_proposed)` | Gợi ý điều chỉnh lịch học (Chờ bạn xác nhận) |
| `Socratic Mode` | Gợi mở tư duy |
| `Subject Portfolio` | Hồ sơ môn học |
| `Insufficient Evidence` / `Context not found` | Không tìm thấy thông tin này trong tài liệu của bạn |

---

## 2. Bảng Rà soát & Chỉnh sửa Thực tế (UX Writing Audit Table)

| # | File & Vị trí | Nội dung hiện tại | Nội dung đề xuất | Lý do chỉnh sửa |
|---|---|---|---|---|
| 1 | `learnmate-ui-demo.html` — Topbar notice | `LearnMate AI v2 • Rê chuột lên Banner & các Card để trải nghiệm hiệu ứng Aurora Glow` | `Bản xem thử giao diện • Font: Geologica` | Bỏ ngôn ngữ dev (`v2`, tên kỹ thuật hiệu ứng) và giải thích dài dòng. |
| 2 | `learnmate-ui-demo.html` — Brand subtitle | `Learning Orchestrator` | `Không gian học tập cá nhân` | Loại bỏ thuật ngữ kỹ thuật `Orchestrator`; nêu rõ giá trị cho sinh viên. |
| 3 | `learnmate-ui-demo.html` — Hero badge | `AI Orchestrator • Kinh tế học vi mô` | `Gợi ý hôm nay • Kinh tế học vi mô` | Tự nhiên, đúng ngữ cảnh hành động sinh viên cần làm. |
| 4 | `learnmate-ui-demo.html` — Hero heading | `Chào Minh Anh, sẵn sàng bứt phá hôm nay?` | `Chào Minh Anh, hôm nay ôn Chương 2 nhé` | Bỏ câu động viên sáo rỗng ("bứt phá"); đi thẳng vào việc cần làm. |
| 5 | `learnmate-ui-demo.html` — Hero buttons | `Làm Mini-Test ngay` / `Hỏi Gia sư AI (RAG)` | `Kiểm tra nhanh` / `Hỏi Gia sư AI` | Loại bỏ từ khóa kỹ thuật `(RAG)` và thống nhất tiếng Việt tự nhiên. |
| 6 | `learnmate-ui-demo.html` — KPI Card 1 subtext | `Đã tách 95 chunks vector • Trích dẫn số trang chuẩn` | `4 tài liệu đã sẵn sàng tra cứu và tóm tắt theo trang` | Loại bỏ `chunks vector`; chuyển thành lợi ích sinh viên hiểu ngay. |
| 7 | `learnmate-ui-demo.html` — KPI Card 3 | `Lộ trình ôn tập thích ứng` / `1 đề xuất điều chỉnh mới từ AI đang chờ duyệt` | `Kế hoạch ôn tập` / `Có 1 gợi ý điều chỉnh lịch học đang chờ bạn xem` | Giảm cảm giác máy móc ("từ AI", "thích ứng"). |
| 8 | `learnmate-ui-demo.html` — Dashboard AI Card | `Đề xuất điều chỉnh từ AI` / `Xem diff & Xác nhận` | `Gợi ý cập nhật lịch học` / `Xem thay đổi` | Bỏ từ developer `diff`; ngắn gọn, rõ hành động. |
| 9 | `learnmate-ui-demo.html` — Sidebar & Portfolio | `Portfolio Môn học` / `Tiến độ Mastery tổng` | `Hồ sơ môn học` / `Mức độ nắm vững` | Thống nhất tiếng Việt tự nhiên, bỏ từ `Mastery` pha trộn. |
| 10 | `learnmate-ui-demo.html` — Study sub-tabs | `Gia sư AI (RAG)` / `Luyện Mini-Test` | `Gia sư AI` / `Kiểm tra nhanh` | Bỏ `(RAG)` và giảm tiếng Anh pha trộn không cần thiết. |
| 11 | `learnmate-ui-demo.html` — Document meta & badge | `18 trang • 24 chunks` / `RAG Ready` | `18 trang • Đã tóm tắt` / `Sẵn sàng` | Tuyệt đối không hiển thị `chunks` hay `RAG Ready` cho sinh viên. |
| 12 | `learnmate-ui-demo.html` — AI Tutor helper | `Chỉ trả lời grounded theo tài liệu của môn này; báo rõ khi thiếu bằng chứng.` | `Trả lời dựa trên tài liệu bạn đã tải lên và đính kèm số trang để dễ đối chiếu.` | Bỏ từ `grounded` và giọng văn giống system prompt. |
| 13 | `learnmate-ui-demo.html` — Tutor mode & test btn | `Socratic` / `Thử hỏi câu ngoài tài liệu (Insufficient Evidence)` | `Gợi mở tư duy` / `Thử hỏi nội dung ngoài tài liệu` | Chuyển thuật ngữ chuyên môn/lập trình thành hành động dễ hiểu. |
| 14 | `learnmate-ui-demo.html` — Tutor fallback | `Không đủ bằng chứng trong tài liệu (insufficient_evidence = true)` | `Không tìm thấy thông tin này trong tài liệu của bạn` | Bỏ chuỗi code `insufficient_evidence = true` khỏi giao diện. |
| 15 | `learnmate-ui-demo.html` — Quiz header & result | `Backend Deterministic Grading` / `✓ Chính xác! (Chấm xác định tại Backend)` | `Chấm điểm theo đáp án chuẩn` / `Chính xác.` | Không phơi bày kiến trúc `Backend Deterministic` lên màn hình làm bài. |
| 16 | `learnmate-ui-demo.html` — Planner proposal | `Đề xuất điều chỉnh kế hoạch (Draft Proposed — Chờ xác nhận)` / `✓ Đã kích hoạt kế hoạch mới (active)...!` | `Gợi ý điều chỉnh lịch học` (nhãn `Chờ bạn xác nhận`) / `Đã áp dụng lịch học mới. Phiên bản cũ vẫn được lưu trong lịch sử.` | Bỏ trạng thái enum `(Draft Proposed)`, `(active)` và bỏ dấu chấm than thừa. |
| 17 | `learnmate-ui-demo.html` — Mastery section | `Ma trận Năng lực (Adaptive Mastery)` / `Không kết luận thành thạo từ 1 lần làm bài ít câu.` | `Mức độ nắm vững theo chủ đề` / `Đánh giá được cập nhật qua nhiều lần luyện tập để phản ánh đúng mức độ hiểu bài.` | Thân thiện, rõ ý nghĩa thay vì viết như rule kỹ thuật. |
| 18 | `03-user-flows-and-screen-specs.md` — Doc Statuses | `Đang trích xuất`, `Đang phân đoạn`, `Đang tạo vector`, `Chunks & Nguồn` | `Đang đọc tài liệu`, `Đang sắp xếp nội dung`, `Đang chuẩn bị tìm kiếm`, `Đoạn trích gốc` | Loại bỏ hoàn toàn từ `phân đoạn`, `vector`, `chunks` trên giao diện người dùng. |
| 19 | `10-security-safety-and-error-handling.md` — Error copy | `Tài liệu PDF không chứa lớp văn bản và vượt giới hạn OCR.` | `Tệp PDF này là bản quét dạng ảnh nên hiện chưa đọc được nội dung. Hãy thử tải bản PDF có thể chọn chữ.` | Dễ hiểu với sinh viên không chuyên kỹ thuật, vẫn giữ đúng giới hạn thực tế. |

---

## 3. Thư viện Nội dung Giao diện Chuẩn cho 17 Khu vực (Microcopy Library)

### 3.1. Dashboard (Tổng quan)
- **Tiêu đề trang:** `Tổng quan học tập`
- **Chào mừng ngữ cảnh:** `Chào [Tên], hôm nay tập trung ôn [Chủ đề yếu nhất] nhé`
- **Thẻ gợi ý cập nhật lịch:** `Gợi ý cập nhật lịch học` — *"Dựa trên kết quả bài làm gần nhất, bạn nên dành thêm 45 phút cho Chương 2 vào tối nay."* — Nút: `Xem thay đổi`
- **Chú thích mục tiêu điểm:** `Điểm mục tiêu giúp sắp xếp mức độ ưu tiên ôn tập, không phải cam kết kết quả thi.`

### 3.2. Document Upload (Tải tài liệu)
- **Vùng kéo thả:** `Kéo thả tệp PDF vào đây hoặc chọn từ máy tính`
- **Ghi chú định dạng:** `Hỗ trợ tệp PDF văn bản, dung lượng tối đa 20 MB và không quá 100 trang.`
- **Trạng thái xử lý thân thiện (ánh xạ từ DB enum):**
  - `uploaded` -> `Đã tải lên`
  - `extracting` -> `Đang đọc tài liệu`
  - `chunking` -> `Đang sắp xếp nội dung`
  - `embedding` -> `Đang chuẩn bị tìm kiếm`
  - `summarizing` -> `Đang tạo tóm tắt`
  - `ready` -> `Sẵn sàng`
  - `failed` -> `Chưa xử lý được`

### 3.3. Document Summary (Tóm tắt tài liệu)
- **Các tab:** `Tóm tắt chính` • `Danh sách chủ đề` • `Đoạn trích gốc`
- **Nhãn trích dẫn:** `Trang 14` (tooltip: `Xem đoạn gốc trong tài liệu`)
- **Nút hành động:** `Tạo bài kiểm tra từ tài liệu này` • `Hỏi Gia sư AI`

### 3.4. AI Tutor (Gia sư AI)
- **Mô tả ngắn:** `Trả lời dựa trên tài liệu bạn đã tải lên và đính kèm số trang để dễ đối chiếu.`
- **Chế độ giải thích:** `Cơ bản` (`standard`) • `Dễ hiểu` (`simple`) • `Chi tiết` (`detailed`) • `Gợi mở tư duy` (`socratic`)
- **Placeholder ô nhập:** `Đặt câu hỏi về khái niệm hoặc phần bài bạn chưa rõ...`
- **Khi không tìm thấy trong tài liệu:**
  - Tiêu đề: `Không tìm thấy thông tin này trong tài liệu của bạn`
  - Nội dung: `Các tài liệu của môn này hiện chưa đề cập đến nội dung bạn vừa hỏi. Bạn có thể tải thêm tài liệu liên quan hoặc đặt câu hỏi trong phạm vi các chương đã có.`
- **Gợi ý sau khi giải thích:** `Bạn muốn làm nhanh 5 câu hỏi để kiểm tra lại phần này không?` — Nút: `Làm bài kiểm tra nhanh`

### 3.5. Assessment (Kiểm tra & Luyện tập)
- **Các loại bài:** `Kiểm tra đầu vào` (`diagnostic`) • `Luyện tập theo chủ đề` (`practice`) • `Kiểm tra nhanh` (`mini_test`)
- **Thanh phụ đề khi làm bài:** `Chấm điểm theo đáp án chuẩn`
- **Kết quả đúng/sai:** `Chính xác.` / `Chưa chính xác. Đáp án đúng là C.`
- **Nguồn giải thích:** `Tham khảo: [Tên tệp], trang [X]`

### 3.6. Study Planner (Kế hoạch học tập)
- **Banner đề xuất lịch mới:**
  - Tiêu đề: `Gợi ý điều chỉnh lịch học` • Nhãn: `Chờ bạn xác nhận`
  - Ghi chú: `Lịch hiện tại sẽ không bị thay đổi cho đến khi bạn đồng ý.`
  - Nút: `Áp dụng lịch mới` / `Giữ lịch hiện tại`
- **Trạng thái buổi học:** `Sắp tới` (`pending`) • `Đang học` (`in_progress`) • `Hoàn thành` (`completed`) • `Đã bỏ lỡ` (`missed`) • `Bỏ qua` (`skipped`)
- **Xuất lịch:** `Tải tệp lịch (.ics)` • `Đồng bộ Google Calendar`

### 3.7. Learning Analytics (Phân tích tiến độ)
- **Tiêu đề khối:** `Mức độ nắm vững theo chủ đề`
- **Mô tả ngắn:** `Đánh giá được cập nhật qua nhiều lần luyện tập để phản ánh đúng mức độ hiểu bài.`
- **5 nhãn trạng thái:** `Chưa đủ dữ liệu` • `Cần tập trung` • `Đang tiến bộ` • `Khá vững` • `Thành thạo`
- **4 mức độ tin cậy:** `Chưa có dữ liệu` • `Sơ bộ` • `Khá ổn định` • `Tin cậy cao`

### 3.8. User Profile & Subject Portfolio (Hồ sơ người học & Hồ sơ môn học)
- **Tiêu đề:** `Hồ sơ môn học` • `Hồ sơ học tập`
- **Ghi chú thiếu thông tin:** `Bổ sung ngày thi và khung giờ rảnh để hệ thống sắp xếp lịch ôn sát thực tế hơn.`

### 3.9. Notifications (Thông báo)
- `Tài liệu "[Tên tệp]" đã sẵn sàng để tóm tắt và luyện tập.`
- `Có gợi ý cập nhật lịch học cho môn [Tên môn] sau bài kiểm tra vừa rồi.`
- `Bạn có 1 buổi học bị bỏ lỡ hôm qua. Xem gợi ý sắp xếp lại lịch.`

### 3.10. Empty States (Trạng thái trống)
- **Chưa có môn học:** `Chưa có môn học nào` — *"Tạo hồ sơ môn học đầu tiên với ngày thi và mục tiêu điểm để bắt đầu."* — Nút: `Thêm môn học`
- **Chưa có tài liệu:** `Chưa có tài liệu cho môn này` — *"Tải lên giáo trình hoặc slide PDF để tạo tóm tắt, câu hỏi luyện tập và hỏi đáp."* — Nút: `Tải tài liệu PDF`
- **Chưa có bài kiểm tra:** `Chưa có lịch sử luyện tập` — *"Làm bài kiểm tra đầu vào để biết chương nào cần ưu tiên ôn trước."* — Nút: `Tạo bài kiểm tra đầu vào`
- **Chưa có kế hoạch:** `Chưa có lịch ôn tập` — *"Cập nhật ngày thi và khung giờ rảnh để tạo lịch học phù hợp."* — Nút: `Tạo lịch học`

### 3.11. Error Messages (Thông báo lỗi thân thiện)
- **Sai định dạng tệp (`ERR_DOC_UNSUPPORTED_TYPE`):** `Định dạng tệp chưa được hỗ trợ. Vui lòng chọn tệp PDF.`
- **Tệp quá lớn (`ERR_DOC_TOO_LARGE`):** `Tệp vượt quá giới hạn 20 MB hoặc 100 trang. Hãy thử chia nhỏ theo từng chương rồi tải lên.`
- **PDF scan ảnh (`ERR_DOC_SCAN_UNSUPPORTED`):** `Tệp PDF này là bản quét dạng ảnh nên hiện chưa đọc được chữ. Hãy thử tải bản PDF văn bản gốc.`
- **Hết phiên đăng nhập (`ERR_AUTH_UNAUTHORIZED`):** `Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.`
- **Dịch vụ AI bận/timeout (`ERR_AI_UPSTREAM_TIMEOUT`):** `Hệ thống đang phản hồi chậm hơn bình thường. Nội dung của bạn vẫn được giữ nguyên, hãy thử lại sau vài giây.`
- **Đồng bộ Calendar lỗi (`ERR_INTEGRATION_TOKEN_EXPIRED`):** `Kết nối Google Calendar đã hết hạn. Hãy kết nối lại hoặc tải tệp lịch (.ics) để nhập thủ công.`

### 3.12. Loading States (Trạng thái đang tải)
- **Đang đọc tài liệu:** `Đang đọc và tóm tắt tài liệu... Việc này thường mất khoảng 15–45 giây.`
- **Đang tạo đề:** `Đang soạn câu hỏi từ tài liệu của bạn...`
- **Đang xếp lịch:** `Đang sắp xếp lịch ôn tập theo khung giờ rảnh...`
- **Máy chủ khởi động lại (Cold start):** `Hệ thống đang khởi động, vui lòng chờ trong giây lát...`

### 3.13. Tooltips (Ghi chú nổi)
- **Trên nhãn `Chưa đủ dữ liệu`:** `Cần hoàn thành ít nhất 3 câu hỏi của chủ đề này để bắt đầu đánh giá.`
- **Trên nhãn `Sơ bộ`:** `Kết quả mới dựa trên 1 lần kiểm tra. Hãy luyện thêm để đánh giá chính xác hơn.`
- **Trên chip `Trang 14`:** `Bấm để mở đoạn văn gốc tại trang 14.`

### 3.14. Buttons (Nút hành động ngắn gọn, bắt đầu bằng động từ)
- Chính: `Tải tài liệu` • `Tạo bài kiểm tra` • `Nộp bài` • `Áp dụng lịch mới` • `Thêm môn học` • `Lưu thay đổi`
- Phụ: `Xem thay đổi` • `Giữ lịch hiện tại` • `Thử lại` • `Hủy` • `Tải tệp lịch (.ics)`

### 3.15. Labels (Nhãn trường nhập & cột bảng)
- `Tên môn học` • `Điểm mục tiêu` • `Ngày thi` • `Khung giờ rảnh mỗi tuần` • `Thời lượng học mỗi ngày` • `Chủ đề` • `Mức độ nắm vững` • `Độ tin cậy` • `Cơ sở đánh giá`

### 3.16. Helper Text (Chú thích dưới ô nhập)
- Dưới `Điểm mục tiêu`: `Ví dụ: 8.5 hoặc 9.5 trên thang điểm 10.`
- Dưới `Thời lượng học mỗi ngày`: `Nên chọn từ 60 đến 180 phút để duy trì đều đặn.`
- Dưới `Google Calendar`: `LearnMate AI chỉ tạo sự kiện lịch ôn tập khi bạn bấm đồng bộ.`

### 3.17. Confirmation Dialogs (Hộp thoại xác nhận)
- **Nộp bài còn câu bỏ trống:**
  - Tiêu đề: `Vẫn còn [X] câu chưa trả lời`
  - Nội dung: `Bạn có chắc muốn nộp bài ngay bây giờ không? Các câu bỏ trống sẽ không được tính điểm.`
  - Nút: `Quay lại làm tiếp` / `Nộp bài`
- **Áp dụng lịch học mới:**
  - Tiêu đề: `Áp dụng lịch ôn tập mới?`
  - Nội dung: `Các buổi học đã hoàn thành trước đây vẫn được giữ nguyên. Lịch mới sẽ áp dụng từ hôm nay trở đi.`
  - Nút: `Hủy` / `Áp dụng lịch mới`
- **Xóa tài liệu:**
  - Tiêu đề: `Xóa tài liệu "[Tên tệp]"?`
  - Nội dung: `Tệp gốc và bản tóm tắt liên quan sẽ bị xóa vĩnh viễn. Lịch sử điểm các bài bạn đã làm vẫn được giữ lại.`
  - Nút: `Hủy` / `Xóa tài liệu`
