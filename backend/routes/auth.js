// Đăng nhập (cấp token) và xem thông tin của chính mình.
const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");
const { ApiError, userView } = require("../utils/http");

const TOKEN_TTL = Number(process.env.ACCESS_TOKEN_TTL || 3600); // giây

// POST /api/v1/auth/tokens  { grantType: "password", email, password }
router.post("/auth/tokens", async (req, res) => {
  const { grantType, email, password } = req.body || {};
  const details = [];
  if (grantType !== "password") details.push({ field: "grantType", issue: "UNSUPPORTED", message: 'grantType phải là "password".' });
  if (typeof email !== "string" || !email.trim()) details.push({ field: "email", issue: "REQUIRED", message: "Thiếu email." });
  if (typeof password !== "string" || !password) details.push({ field: "password", issue: "REQUIRED", message: "Thiếu mật khẩu." });
  if (details.length) throw new ApiError(400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  const user = await User
    .findOne({ email: email.trim().toLowerCase(), status: { $ne: "deleted" } })
    .select("+passwordHash");

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
  }
  if (user.status === "locked") throw new ApiError(403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");

  user.lastLoginAt = new Date();
  await user.save();

  const accessToken = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: TOKEN_TTL,
  });

  res.set("Cache-Control", "no-store");
  res.json({ tokenType: "Bearer", accessToken, expiresIn: TOKEN_TTL });
});

// GET /api/v1/me  → hồ sơ + danh sách quyền hiệu lực
router.get("/me", authenticate, (req, res) => {
  res.json({ ...userView(req.user), permissions: [...req.permissions].sort() });
});

module.exports = router;
