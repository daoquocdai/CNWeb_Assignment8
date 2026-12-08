# CNWeb – Assignment 8: Quản lý người dùng và phân quyền (RBAC)

Sinh viên: **Đào Quốc Đại** – dai.dq235290@sis.hust.edu.vn

## Cấu trúc

```
backend/
  .env.example           Mẫu cấu hình (copy thành .env rồi điền)
  server.js              Khởi tạo Express, CORS, gắn route, xử lý lỗi tập trung
  seed.js                Dữ liệu mẫu
  models/                Permission.js, Role.js, User.js
  middleware/auth.js     authenticate, requirePermission
  routes/auth.js         POST /auth/tokens, GET /me
  routes/users.js        CRUD người dùng, gán/gỡ vai trò
  routes/roles.js        CRUD vai trò, xem/thay bộ quyền
  routes/permissions.js  Danh mục quyền
  utils/http.js          Báo lỗi, phân trang, biểu diễn tài nguyên
  utils/rbac.js          Chống leo thang đặc quyền, super-admin cuối cùng
frontend/index.html  Giao diện React (một file, không cần build)
postman/             Bộ kiểm thử T01–T24
```

## Chạy

```bash
cd backend
npm install
cp .env.example .env   # rồi điền MONGODB_URI (user/pass là MSSV) và JWT_SECRET
npm run seed     # tạo quyền, vai trò và tài khoản mẫu
npm start        # API chạy tại http://localhost:3001/api/v1
```

Mở `frontend/index.html` bằng Live Server (cổng 5500), rồi đăng nhập.

Deploy lên mạng: xem [DEPLOY.md](DEPLOY.md).

## Tài khoản mẫu (mật khẩu chung: `Admin@2026`)

| Email | Vai trò |
|---|---|
| dai.dq235290@sis.hust.edu.vn (Đào Quốc Đại) | super-admin |
| binh.th235276@sis.hust.edu.vn (Trịnh Hải Bình) | user-manager |
| linh.tv235364@sis.hust.edu.vn (Trần Viết Linh) | auditor |
| dung.lc235300@sis.hust.edu.vn (Lê Công Dũng) | member |
| hoang.np2416209@sis.hust.edu.vn (Nguyễn Phi Hoàng) | member + tro-giang (vai trò tự tạo) |

## Quy tắc phân quyền chính

- Mỗi request đọc lại vai trò/quyền từ DB, nên gỡ vai trò có hiệu lực ngay cả với token cũ.
- Không thể trao (hoặc gỡ) quyền mà chính mình không có (`PRIVILEGE_ESCALATION`).
- Không thể tự khóa, tự xóa, tự gỡ vai trò của mình (`SELF_ACTION_FORBIDDEN`).
- Luôn giữ ít nhất một super-admin đang hoạt động (`LAST_SUPER_ADMIN`).
- Vai trò hệ thống không thể xóa hoặc đổi bộ quyền (`SYSTEM_ROLE_PROTECTED`).
- Xóa người dùng là xóa mềm (`status = "deleted"`).
