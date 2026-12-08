// Tạo dữ liệu mẫu: 10 quyền, 5 vai trò, 5 người dùng. Chạy: node seed.js
// Chạy lại nhiều lần không tạo bản ghi trùng (đã có thì bỏ qua).
require("dotenv").config({ quiet: true });

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem vai trò và quyền của vai trò"],
  ["roles:create", "Tạo vai trò"],
  ["roles:update", "Sửa vai trò, thay bộ quyền của vai trò"],
  ["roles:delete", "Xóa vai trò"],
  ["roles:assign", "Gán / gỡ vai trò cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({ code, resource: code.split(":")[0], action: code.split(":")[1], description }));

const READ_ONLY = ["users:read", "roles:read", "permissions:read"];

// Ma trận quyền theo mục II.1.5 + 1 vai trò tự tạo (không phải hệ thống)
const ROLES = [
  { code: "super-admin", name: "Quản trị viên tối cao", isSystem: true, permissions: PERMISSIONS.map((p) => p.code) },
  { code: "user-manager", name: "Quản lý người dùng", isSystem: true,
    permissions: [...READ_ONLY, "users:create", "users:update", "roles:assign"] },
  { code: "auditor", name: "Kiểm toán viên", isSystem: true, permissions: READ_ONLY },
  { code: "member", name: "Thành viên", isSystem: true, permissions: [] },
  { code: "tro-giang", name: "Trợ giảng", description: "Hỗ trợ xem danh sách người dùng",
    isSystem: false, permissions: ["users:read"] },
];

// Dữ liệu tối thiểu (mục 1.11): bản thân đứng đầu là super-admin, thành viên nhóm là
// user-manager và auditor, các bạn xung quanh là member, vai trò tự tạo được gán cho 1 người.
const USERS = [
  { email: "dai.dq235290@sis.hust.edu.vn", fullName: "Đào Quốc Đại", roles: ["super-admin"] },
  { email: "binh.th235276@sis.hust.edu.vn", fullName: "Trịnh Hải Bình", roles: ["user-manager"] },
  { email: "linh.tv235364@sis.hust.edu.vn", fullName: "Trần Viết Linh", roles: ["auditor"] },
  { email: "dung.lc235300@sis.hust.edu.vn", fullName: "Lê Công Dũng", roles: ["member"] },
  { email: "hoang.np2416209@sis.hust.edu.vn", fullName: "Nguyễn Phi Hoàng", roles: ["member", "tro-giang"] },
];
const PASSWORD = "Admin@2026";

async function seed() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    await Promise.all([Permission.init(), Role.init(), User.init()]); // tạo unique index

    for (const permission of PERMISSIONS) {
      if (!(await Permission.exists({ code: permission.code }))) await Permission.create(permission);
    }

    const roleId = {};
    for (const data of ROLES) {
      const role = (await Role.findOne({ code: data.code })) ?? (await Role.create(data));
      roleId[role.code] = role._id;
    }

    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    for (const user of USERS) {
      if (await User.exists({ email: user.email })) continue;
      await User.create({ ...user, passwordHash, roles: user.roles.map((code) => roleId[code]) });
    }

    console.log(`Seed xong: ${PERMISSIONS.length} quyền, ${ROLES.length} vai trò, ${USERS.length} người dùng.`);
  } catch (error) {
    console.error("Seed thất bại:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seed();
