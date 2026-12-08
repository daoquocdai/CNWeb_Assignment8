// /api/v1/permissions — danh mục quyền (chỉ đọc).
const express = require("express");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { detail, queryError, permissionView } = require("../utils/http");

const router = express.Router();

// GET /permissions?resource=users
router.get("/", authenticate, requirePermission("permissions:read"), async (req, res) => {
  const { resource } = req.query;
  if (resource !== undefined && !String(resource).trim()) {
    throw queryError([detail("resource", "INVALID_VALUE", "resource không được rỗng.")]);
  }

  const filter = resource ? { resource: String(resource).trim() } : {};
  const items = await Permission.find(filter).sort({ resource: 1, code: 1 });
  res.json({ data: items.map(permissionView), meta: { totalItems: items.length } });
});

module.exports = router;
