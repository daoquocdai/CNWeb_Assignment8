// /api/v1/users — CRUD người dùng + gán/gỡ vai trò.
const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");
const { authenticate, requirePermission } = require("../middleware/auth");
const { ensureCanGrant, protectLastSuperAdmin } = require("../utils/rbac");
const {
  ApiError, detail, validationError, queryError, isObjectId, notAllowedFields,
  parsePaging, parseSort, escapeRegex, pageMeta, userView, roleSummary,
} = require("../utils/http");

const router = express.Router();
router.use(authenticate); // mọi endpoint dưới đây đều cần đăng nhập

const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

// Nạp user theo :userId (bỏ qua user đã xóa mềm) → req.target
async function loadUser(req, res, next) {
  const { userId } = req.params;
  const user = isObjectId(userId)
    ? await User.findOne({ _id: userId, status: { $ne: "deleted" } }).populate("roles")
    : null;
  if (!user) throw new ApiError(404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  req.target = user;
  next();
}

// Nạp role theo :roleId → req.role
async function loadRole(req, res, next) {
  const { roleId } = req.params;
  const role = isObjectId(roleId) ? await Role.findById(roleId) : null;
  if (!role) throw new ApiError(404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  next();
}

// BR-03: không tự khóa, tự xóa, tự gỡ vai trò của mình
function forbidSelf(req, action) {
  if (String(req.user._id) === String(req.target._id)) {
    throw new ApiError(403, "SELF_ACTION_FORBIDDEN", `Bạn không thể tự ${action}.`);
  }
}

// GET /users?q&status&roleId&sort&page&limit
router.get("/", requirePermission("users:read"), async (req, res) => {
  const query = req.query;
  const details = [];
  const { page, limit } = parsePaging(query, details);
  const sort = parseSort(query.sort ?? "-createdAt", ["fullName", "email", "createdAt", "lastLoginAt"], details);

  if (query.q !== undefined && String(query.q).trim().length < 2) {
    details.push(detail("q", "INVALID_VALUE", "q phải có ít nhất 2 ký tự."));
  }
  if (query.status !== undefined && !["active", "locked"].includes(query.status)) {
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  }
  if (query.roleId !== undefined && !isObjectId(query.roleId)) {
    details.push(detail("roleId", "INVALID_VALUE", "roleId phải là ObjectId hợp lệ."));
  }
  if (details.length) throw queryError(details);

  const filter = { status: query.status ?? { $ne: "deleted" } };
  if (query.roleId) filter.roles = query.roleId; // trường mảng: khớp khi mảng chứa roleId
  if (query.q) {
    const re = { $regex: escapeRegex(String(query.q).trim()), $options: "i" };
    filter.$or = [{ fullName: re }, { email: re }];
  }

  const [users, totalItems] = await Promise.all([
    User.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate("roles"),
    User.countDocuments(filter),
  ]);
  res.json({ data: users.map(userView), meta: pageMeta(page, limit, totalItems) });
});

// POST /users  { email, fullName, phone?, password, roleIds? }
router.post("/", requirePermission("users:create"), async (req, res) => {
  const body = req.body ?? {};
  const details = notAllowedFields(body, ["email", "fullName", "phone", "password", "roleIds"]);

  if (!body.password) {
    details.push(detail("password", "REQUIRED", "Mật khẩu không được để trống."));
  } else if (typeof body.password !== "string" || !PASSWORD_RE.test(body.password)) {
    details.push(detail("password", "WEAK_PASSWORD", "Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt."));
  }
  if (body.roleIds !== undefined && (!Array.isArray(body.roleIds) || !body.roleIds.every(isObjectId))) {
    details.push(detail("roleIds", "INVALID_VALUE", "roleIds phải là mảng ObjectId."));
  }
  if (details.length) throw validationError(details);

  // Có roleIds → cần roles:assign, mọi role phải tồn tại, không vượt quyền người gọi
  const roleIds = [...new Set((body.roleIds ?? []).map((id) => id.toLowerCase()))];
  let roles;
  if (roleIds.length) {
    if (!req.permissions.has("roles:assign")) {
      throw new ApiError(403, "FORBIDDEN", "Gán vai trò khi tạo người dùng cần quyền roles:assign.");
    }
    roles = await Role.find({ _id: { $in: roleIds } });
    if (roles.length !== roleIds.length) {
      throw new ApiError(400, "ROLE_NOT_FOUND", "Có vai trò không tồn tại trong roleIds.");
    }
    ensureCanGrant(req, roles.flatMap((role) => role.permissions));
  } else {
    roles = await Role.find({ code: "member" }); // mặc định
  }

  // Email trùng → 409 do error handler xử lý (unique index, mã lỗi 11000)
  const user = await User.create({
    email: body.email,
    fullName: body.fullName,
    phone: body.phone || null,
    passwordHash: await bcrypt.hash(body.password, 10),
    roles: roles.map((role) => role._id),
  });
  await user.populate("roles");
  res.status(201).location(`${req.baseUrl}/${user._id}`).json(userView(user));
});

// GET /users/:userId
router.get("/:userId", requirePermission("users:read"), loadUser, (req, res) => {
  res.json(userView(req.target));
});

// PATCH /users/:userId  { fullName?, phone?, email?, status? }
router.patch("/:userId", requirePermission("users:update"), loadUser, async (req, res) => {
  const body = req.body ?? {};
  const details = notAllowedFields(body, ["fullName", "phone", "email", "status"]);
  if ("status" in body && !["active", "locked"].includes(body.status)) {
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  }
  if (details.length) throw validationError(details);

  const user = req.target;
  if (body.status === "locked") {
    forbidSelf(req, "khóa tài khoản của mình");
    await protectLastSuperAdmin(user);
  }

  // Chỉ gán trường có trong body; save() chạy lại validator của schema
  for (const field of ["fullName", "phone", "email", "status"]) {
    if (field in body) user[field] = field === "phone" ? body.phone || null : body[field];
  }
  await user.save();
  res.json(userView(user));
});

// DELETE /users/:userId → xóa mềm
router.delete("/:userId", requirePermission("users:delete"), loadUser, async (req, res) => {
  forbidSelf(req, "xóa tài khoản của mình");
  await protectLastSuperAdmin(req.target);

  req.target.status = "deleted";
  await req.target.save();
  res.status(204).end();
});

// GET /users/:userId/roles
router.get("/:userId/roles", requirePermission("users:read"), loadUser, (req, res) => {
  const data = req.target.roles.map(roleSummary);
  res.json({ data, meta: { totalItems: data.length } });
});

// PUT /users/:userId/roles/:roleId → gán (idempotent nhờ $addToSet)
router.put("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => {
  ensureCanGrant(req, req.role.permissions);
  await User.updateOne({ _id: req.target._id }, { $addToSet: { roles: req.role._id } });
  res.status(204).end();
});

// DELETE /users/:userId/roles/:roleId → gỡ (idempotent nhờ $pull)
router.delete("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => {
  forbidSelf(req, "gỡ vai trò của mình");
  ensureCanGrant(req, req.role.permissions);
  if (req.role.code === "super-admin") await protectLastSuperAdmin(req.target);

  await User.updateOne({ _id: req.target._id }, { $pull: { roles: req.role._id } });
  res.status(204).end();
});

module.exports = router;
