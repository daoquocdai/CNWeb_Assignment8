// Tiện ích phân quyền: chống leo thang đặc quyền (BR-02), giữ super-admin cuối cùng (BR-04).
const User = require("../models/User");
const { ApiError } = require("./http");

// Những quyền trong danh sách mà người gọi KHÔNG có.
const missingPermissions = (codes, myPermissions) => [...new Set(codes)].filter((code) => !myPermissions.has(code));

// Chỉ được gán/gỡ/cấp những quyền mà chính mình đang có.
function ensureCanGrant(req, codes) {
  const missing = missingPermissions(codes, req.permissions);
  if (missing.length) {
    throw new ApiError(403, "PRIVILEGE_ESCALATION", `Bạn không có quyền: ${missing.join(", ")}.`);
  }
}

// user (đã populate roles) có phải super-admin active cuối cùng không.
async function isLastSuperAdmin(user) {
  const adminRole = user.roles.find((role) => role.code === "super-admin");
  if (!adminRole || user.status !== "active") return false;
  const others = await User.countDocuments({ _id: { $ne: user._id }, status: "active", roles: adminRole._id });
  return others === 0;
}

async function protectLastSuperAdmin(user) {
  if (await isLastSuperAdmin(user)) {
    throw new ApiError(409, "LAST_SUPER_ADMIN", "Cần giữ ít nhất một super-admin đang hoạt động.");
  }
}

module.exports = { missingPermissions, ensureCanGrant, isLastSuperAdmin, protectLastSuperAdmin };
