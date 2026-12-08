# Hướng dẫn đưa lên GitHub và deploy

Backend chạy trên **Render (Web Service)**, frontend chạy trên **Render (Static Site)**, database là **MongoDB Atlas**. Tất cả đều có gói miễn phí.

## 1. Đưa code lên GitHub

1. Vào https://github.com/new, tạo repo mới (vd: `cnweb-rbac`). Không tick "Add README".
2. Trong thư mục project (đã có sẵn commit):

```bash
git remote add origin https://github.com/<TEN-GITHUB>/cnweb-rbac.git
git push -u origin main
```

> File `.env` đã nằm trong `.gitignore` nên không bị đẩy lên — đúng yêu cầu nộp bài.

## 2. MongoDB Atlas cho phép Render kết nối

Atlas → **Network Access** → **Add IP Address** → `0.0.0.0/0` (Allow access from anywhere).
Render không có IP cố định nên cần mở như vậy; bảo vệ bằng user/mật khẩu của DB.

## 3. Deploy backend (Render Web Service)

1. https://dashboard.render.com → **New** → **Web Service** → chọn repo `cnweb-rbac`.
2. Cấu hình:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
3. **Environment Variables** (giống file `.env`):

| Key | Value |
|---|---|
| `MONGODB_URI` | chuỗi kết nối Atlas của bạn |
| `JWT_SECRET` | chuỗi ngẫu nhiên dài (khác với máy local cũng được) |
| `ACCESS_TOKEN_TTL` | `3600` |
| `CORS_ORIGINS` | tạm để `http://localhost:5500`, sửa ở bước 5 |

Không cần đặt `PORT`: Render tự cấp và `server.js` đã đọc `process.env.PORT`.

4. Bấm **Create Web Service**. Khi log hiện `API đang chạy…`, mở thử
   `https://<TEN-BACKEND>.onrender.com/api/v1/me` → phải thấy JSON lỗi `UNAUTHENTICATED` (nghĩa là API đã chạy).

Nếu DB trên Atlas còn trống, chạy seed **một lần** từ máy bạn (dùng cùng `MONGODB_URI`): `cd backend && npm run seed`.

## 4. Deploy frontend (Render Static Site)

1. Mở `frontend/index.html`, thay `<TEN-BACKEND>` bằng tên service ở bước 3, rồi commit + push:

```bash
git commit -am "Trỏ frontend tới backend đã deploy"
git push
```

2. Render → **New** → **Static Site** → chọn cùng repo:
   - **Root Directory:** `frontend`
   - **Build Command:** để trống
   - **Publish Directory:** `.`
3. Tạo xong sẽ có địa chỉ dạng `https://<TEN-FRONTEND>.onrender.com`.

## 5. Cho phép frontend gọi backend (CORS)

Vào service backend → **Environment** → sửa `CORS_ORIGINS`:

```
https://<TEN-FRONTEND>.onrender.com,http://127.0.0.1:5500,http://localhost:5500
```

(Không có dấu `/` ở cuối.) Lưu → Render tự khởi động lại backend.

## 6. Kiểm tra

- Mở `https://<TEN-FRONTEND>.onrender.com`, đăng nhập `dai.dq235290@sis.hust.edu.vn` / `Admin@2026`.
- Postman: đổi biến `baseUrl` thành `https://<TEN-BACKEND>.onrender.com/api/v1` rồi chạy T01–T24.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Lần đầu mở rất chậm (~30–50 giây) | Gói Free của Render "ngủ" sau 15 phút không dùng; chờ nó thức dậy |
| "Không kết nối được máy chủ" trên frontend | Sai `CORS_ORIGINS` (thừa `/`, sai tên) hoặc chưa thay `<TEN-BACKEND>` |
| Log backend: `MongoServerSelectionError` | Chưa mở Network Access `0.0.0.0/0` hoặc sai `MONGODB_URI` |
| Đăng nhập báo sai mật khẩu | DB trên Atlas chưa được seed |
