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
