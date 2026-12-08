// /api/v1/roles — CRUD vai trò + xem/thay bộ quyền.
const express = require("express");
const Role = require("../models/Role");
const User = require("../models/User");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { ensureCanGrant } = require("../utils/rbac");
const {
  ApiError, detail, validationError, queryError, isObjectId, notAllowedFields,
  parsePaging, parseSort, escapeRegex, pageMeta, roleView, permissionView,
} = require("../utils/http");

const router = express.Router();
router.use(authenticate);

// Số người dùng (chưa bị xóa) đang mang vai trò
const countUsers = (roleId) => User.countDocuments({ roles: roleId, status: { $ne: "deleted" } });

async function loadRole(req, res, next) {
  const { roleId } = req.params;
  const role = isObjectId(roleId) ? await Role.findById(roleId) : null;
  if (!role) throw new ApiError(404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  next();
}

// Mảng mã quyền phải đúng kiểu và tồn tại trong danh mục
async function checkPermissionList(permissions) {
  if (!Array.isArray(permissions) || !permissions.every((p) => typeof p === "string")) {
    throw validationError([detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền.")]);
  }
  const unique = [...new Set(permissions)];
  const known = await Permission.find({ code: { $in: unique } }).distinct("code");
  const unknown = unique.filter((code) => !known.includes(code));
  if (unknown.length) {
    throw new ApiError(400, "PERMISSION_NOT_FOUND", "Có mã quyền không tồn tại.",
      unknown.map((code) => detail("permissions", "NOT_FOUND", `Quyền '${code}' không tồn tại.`)));
  }
  return unique;
}

// BR-05: vai trò hệ thống không được xóa, không được đổi bộ quyền
function protectSystemRole(role, action) {
  if (role.isSystem) throw new ApiError(409, "SYSTEM_ROLE_PROTECTED", `Không thể ${action} vai trò hệ thống.`);
}

// GET /roles?q&sort&page&limit
router.get("/", requirePermission("roles:read"), async (req, res) => {
  const details = [];
  const { page, limit } = parsePaging(req.query, details);
  const sort = parseSort(req.query.sort ?? "name", ["name", "code", "createdAt"], details);
  const q = req.query.q;
  if (q !== undefined && !String(q).trim()) details.push(detail("q", "INVALID_VALUE", "q không được rỗng."));
  if (details.length) throw queryError(details);

  const filter = {};
  if (q) {
    const re = { $regex: escapeRegex(String(q).trim()), $options: "i" };
    filter.$or = [{ name: re }, { code: re }];
  }

  const [roles, totalItems] = await Promise.all([
    Role.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
    Role.countDocuments(filter),
  ]);
  const counts = await Promise.all(roles.map((role) => countUsers(role._id)));
  res.json({ data: roles.map((role, i) => roleView(role, counts[i])), meta: pageMeta(page, limit, totalItems) });
});

// POST /roles  { code, name, description?, permissions }
router.post("/", requirePermission("roles:create"), async (req, res) => {
  const body = req.body ?? {};
  const details = notAllowedFields(body, ["code", "name", "description", "permissions"]);
  if (details.length) throw validationError(details);

  const permissions = await checkPermissionList(body.permissions ?? []);
  ensureCanGrant(req, permissions); // chỉ cấp cho vai trò những quyền mình có

  // Trùng code → 409 ROLE_CODE_EXISTS do error handler xử lý
  const role = await Role.create({
    code: body.code,
    name: body.name,
    description: body.description || null,
    permissions,
  });
  res.status(201).location(`${req.baseUrl}/${role._id}`).json(roleView(role, 0));
});

// GET /roles/:roleId
router.get("/:roleId", requirePermission("roles:read"), loadRole, async (req, res) => {
  res.json(roleView(req.role, await countUsers(req.role._id)));
});

// PATCH /roles/:roleId  { name?, description? }
router.patch("/:roleId", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = req.body ?? {};
  const details = notAllowedFields(body, ["name", "description"]);
  if (details.length) throw validationError(details);

  if ("name" in body) req.role.name = body.name;
  if ("description" in body) req.role.description = body.description || null;
  await req.role.save();
  res.json(roleView(req.role, await countUsers(req.role._id)));
});

// DELETE /roles/:roleId
router.delete("/:roleId", requirePermission("roles:delete"), loadRole, async (req, res) => {
  protectSystemRole(req.role, "xóa");
  if (await countUsers(req.role._id)) {
    throw new ApiError(409, "ROLE_IN_USE", "Vai trò đang được gán cho người dùng.");
  }
  await req.role.deleteOne();
  res.status(204).end();
});

// GET /roles/:roleId/permissions
router.get("/:roleId/permissions", requirePermission("roles:read"), loadRole, async (req, res) => {
  const items = await Permission.find({ code: { $in: req.role.permissions } }).sort({ resource: 1, code: 1 });
  res.json({ data: items.map(permissionView), meta: { totalItems: items.length } });
});

// PUT /roles/:roleId/permissions  { permissions: [...] } → thay toàn bộ bộ quyền
router.put("/:roleId/permissions", requirePermission("roles:update"), loadRole, async (req, res) => {
  const role = req.role;
  protectSystemRole(role, "đổi bộ quyền của");

  const body = req.body ?? {};
  const details = notAllowedFields(body, ["permissions"]);
  if (details.length) throw validationError(details);
  const next = await checkPermissionList(body.permissions);

  // Chống leo thang trên phần thay đổi: quyền thêm vào và quyền bị bớt đi
  const added = next.filter((code) => !role.permissions.includes(code));
  const removed = role.permissions.filter((code) => !next.includes(code));
  ensureCanGrant(req, [...added, ...removed]);

  role.permissions = next;
  await role.save();
  res.json(roleView(role, await countUsers(role._id)));
});

module.exports = router;
