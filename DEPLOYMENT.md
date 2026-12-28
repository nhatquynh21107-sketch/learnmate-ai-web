# DEPLOYMENT.md — Hướng dẫn chi tiết từ A–Z: Cài API, Chạy Local & Đưa lên Website Public (HTTPS)

Tài liệu này hướng dẫn từng bước thực tế để nhóm bạn **cài đặt API keys**, **chạy phát triển trên máy**, **deploy Production lên Supabase + Render + Vercel** và **chạy kịch bản demo hoàn chỉnh để nộp cho giảng viên**.

---

## Phần 1: Chạy thử trên máy cá nhân trong 3 phút (Local Development)

### Bước 1.1: Chạy Backend FastAPI
Mở Terminal thứ nhất:
```bash
cd learning-ecosystem/backend
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp ../.env.example .env
uvicorn app.main:app --reload --port 8000
```
- Mở `http://localhost:8000/api/v1/health` -> thấy `"status": "ok"` là thành công.
- Mở `http://localhost:8000/docs` để xem tài liệu Swagger UI tự động của toàn bộ API.

### Bước 1.2: Chạy Frontend Next.js
Mở Terminal thứ hai:
```bash
cd learning-ecosystem/frontend
npm install
echo "NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1" > .env.local
npm run dev
```
- Mở trình duyệt vào **`http://localhost:3000`**.
- Tạo tài khoản -> bấm **"Tạo dữ liệu mẫu để trải nghiệm"** (hoặc tải file PDF thật của bạn lên) để kiểm tra trọn bộ 4 khu vực: **Tổng quan**, **Hồ sơ môn học**, **Học & Luyện tập**, **Kế hoạch & Tiến độ**.

---

## Phần 2: Lấy & Cài đặt Gemini API Key (Bắt buộc cho AI thật)

1. Truy cập **Google AI Studio**: `https://aistudio.google.com/apikey` và đăng nhập tài khoản Google.
2. Bấm **"Create API key"** -> copy chuỗi key (`AIza...`).
3. Dán vào file `backend/.env`:
   ```env
   GEMINI_API_KEY=AIza...key_cua_ban...
   GEMINI_MODEL_PRIMARY=gemini-3.5-flash-lite
   GEMINI_EMBEDDING_MODEL=gemini-embedding-001
   ```
4. Khởi động lại `uvicorn` -> kiểm tra `GET http://localhost:8000/api/v1/health`, thấy `"gemini_configured": true` là AI thật đã sẵn sàng!

> **Bảo mật:** Tuyệt đối **KHÔNG** dán `GEMINI_API_KEY` vào `frontend/.env.local` và **KHÔNG** commit file `.env` lên GitHub.

---

## Phần 3: Thiết lập Database Production trên Supabase (Miễn phí)

1. Vào `https://supabase.com` -> tạo Project mới (chọn Region `Southeast Asia (Singapore)` gần Việt Nam).
2. Lưu lại **Database Password** khi tạo project.
3. Vào mục **SQL Editor** -> dán toàn bộ nội dung file `backend/migrations/001_initial_schema.sql` -> bấm **Run** để tạo đủ 21 bảng và bật `pgvector`.
4. Vào **Storage** -> bấm **New Bucket** -> đặt tên `learning-materials` -> để chế độ **Private** (tắt Public).
5. Lấy thông tin kết nối:
   - Vào **Project Settings -> Database -> Connection String (URI)** (chọn **Transaction Pooler**, port `6543`, thay `[YOUR-PASSWORD]` bằng mật khẩu của bạn). Đổi đầu `postgresql://` thành `postgresql+psycopg://` cho SQLAlchemy.
   - Vào **Project Settings -> API** -> lấy `Project URL`, `service_role` key (chỉ để ở Render Backend), `anon` key (để ở Vercel Frontend), và `JWT Secret`.

---

## Phần 4: Đẩy mã nguồn lên GitHub

```bash
cd learning-ecosystem
git init
git add .
git status   # Đảm bảo KHÔNG có file .env hoặc .db nào xuất hiện!
git commit -m "feat: initial LearnMate AI full-stack MVP"
git branch -M main
git remote add origin https://github.com/<username>/learnmate-ai.git
git push -u origin main
```

---

## Phần 5: Deploy Backend FastAPI lên Render (Public HTTPS API)

1. Vào `https://render.com` -> đăng nhập bằng GitHub -> chọn **New + -> Web Service**.
2. Chọn repo `learnmate-ai`.
3. Điền cấu hình:
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1`
   - **Health Check Path:** `/api/v1/health`
   - **Instance Type:** Gói Free để thử nghiệm; khuyến nghị gói **Starter ($7/tháng)** trong tuần báo cáo để tránh ngủ sau 15 phút.
4. Vào mục **Environment** thêm các biến:
   - `APP_ENV` = `production`
   - `APP_SECRET_KEY` = *(chuỗi ngẫu nhiên 64 ký tự)*
   - `DATABASE_URL` = *(URI Supabase `postgresql+psycopg://...?sslmode=require`)*
   - `GEMINI_API_KEY` = *(key Google AI Studio)*
   - `GEMINI_MODEL_PRIMARY` = `gemini-2.5-flash`
   - `GEMINI_EMBEDDING_MODEL` = `gemini-embedding-001`
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
   - `ALLOWED_ORIGINS` = `https://<ten-app-vercel>.vercel.app` *(cập nhật sau Bước 6)*
5. Bấm **Create Web Service**. Đợi 2–3 phút nhận URL dạng `https://learnmate-api.onrender.com`. Kiểm tra `https://learnmate-api.onrender.com/api/v1/health` trả `"status": "ok"`.

---

## Phần 6: Deploy Frontend Next.js lên Vercel (Public HTTPS Website)

1. Vào `https://vercel.com` -> đăng nhập bằng GitHub -> bấm **Add New... -> Project**.
2. Import repo `learnmate-ai`.
3. Cấu hình:
   - **Framework Preset:** Next.js
   - **Root Directory:** bấm Edit -> chọn **`frontend`**
4. Mở mục **Environment Variables**, thêm:
   - `NEXT_PUBLIC_API_BASE_URL` = `https://learnmate-api.onrender.com/api/v1`
   - *(Tùy chọn nếu dùng Supabase Auth UI)* `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. Bấm **Deploy**. Sau ~1–2 phút bạn nhận được public HTTPS URL dạng `https://learnmate-ai.vercel.app`.
6. Quay lại **Render -> Environment** cập nhật `ALLOWED_ORIGINS` = `https://learnmate-ai.vercel.app` rồi bấm Save (Render tự restart).

---

## Phần 7: Kịch bản Diễn tập Demo nộp cho Giảng viên (8 bước)

1. Mở link public HTTPS trên **laptop** và mở thêm trên **điện thoại 4G** (chứng minh tiêu chí AC-01).
2. Đăng ký tài khoản mới -> vào **Hồ sơ môn học** tạo môn *Kinh tế học vi mô* (mục tiêu `9.5/10`, ngày thi sau 7 ngày).
3. Vào **Học & Luyện tập -> Tài liệu & Tóm tắt** -> tải lên file PDF bài giảng -> chỉ rõ trạng thái xử lý và bản tóm tắt có gắn số trang.
4. Vào **Kiểm tra nhanh** -> tạo bài kiểm tra đầu vào 5 câu -> làm và nộp bài -> chỉ rõ điểm chấm tự động, giải thích từng câu và trang tham khảo.
5. Quay lại **Tổng quan** -> chỉ rõ mức độ nắm vững từng chương đã cập nhật (và các chương mới/ít câu vẫn giữ mức *Chưa đủ dữ liệu* / *Sơ bộ*, không kết luận vội).
6. Vào **Kế hoạch & Tiến độ** -> chỉ rõ banner **Gợi ý điều chỉnh lịch học (Chờ bạn xác nhận)** -> bấm **Áp dụng lịch mới** -> bấm **Tải tệp lịch (.ics)**.
7. Vào **Gia sư AI** -> hỏi 1 câu trong tài liệu (hiển thị đúng trang tham khảo) -> hỏi 1 câu ngoài tài liệu (hiển thị rõ *Không tìm thấy thông tin này trong tài liệu của bạn*).
8. Chạy `pytest tests/ -v` trên terminal để chứng minh hệ thống có kiểm thử tự động cho bảo mật phân tách người dùng (IDOR), kiểm định câu hỏi, chống prompt injection và giới hạn đánh giá năng lực.
