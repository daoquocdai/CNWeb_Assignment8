// Middleware xác thực (JWT) và phân quyền (permission).
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { ApiError, isObjectId } = require("../utils/http");

// Đọc Bearer token, kiểm tra chữ ký, nạp user và quyền hiệu lực.
// Quyền được tra lại từ CSDL ở MỖI request (BR-07): gỡ vai trò có hiệu lực ngay.
async function authenticate(req, res, next) {
  const match = (req.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
  if (!match) throw new ApiError(401, "UNAUTHENTICATED", "Thiếu access token. Gửi header Authorization: Bearer <token>.");

  let payload;
  try {
    payload = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new ApiError(401, "TOKEN_EXPIRED", "Access token đã hết hạn. Vui lòng đăng nhập lại.");
    }
    throw new ApiError(401, "INVALID_TOKEN", "Access token không hợp lệ.");
  }

  const user = isObjectId(payload.sub) ? await User.findById(payload.sub).populate("roles") : null;
  if (!user || user.status !== "active") {
    throw new ApiError(401, "INVALID_TOKEN", "Phiên đăng nhập không còn hiệu lực.");
  }

  req.user = user;
  req.permissions = new Set(user.roles.flatMap((role) => role.permissions)); // HỢP quyền của mọi vai trò
  next();
}

// Endpoint khai báo PERMISSION cần có (không so sánh tên vai trò).
function requirePermission(...codes) {
  return (req, res, next) => {
    const missing = codes.filter((code) => !req.permissions.has(code));
    if (missing.length) {
      throw new ApiError(403, "FORBIDDEN", `Bạn không có quyền thực hiện thao tác này (cần: ${missing.join(", ")}).`);
    }
    next();
  };
}

module.exports = { authenticate, requirePermission };
