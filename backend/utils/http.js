// Tiện ích dùng chung: báo lỗi, kiểm tra dữ liệu, phân trang, biểu diễn tài nguyên.

// Ném ApiError ở bất kỳ đâu; error handler trong server.js trả về { error: { code, message, details? } }.
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const detail = (field, issue, message) => ({ field, issue, message });

const validationError = (details) =>
  new ApiError(400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

const queryError = (details) =>
  new ApiError(400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);

const isObjectId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

// Allow-list: trả về lỗi cho mọi trường không được phép (chống mass assignment).
function notAllowedFields(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return [detail("body", "INVALID_TYPE", "Body phải là đối tượng JSON.")];
  }
  return Object.keys(body)
    .filter((field) => !allowed.includes(field))
    .map((field) => detail(field, "FIELD_NOT_ALLOWED", `Trường '${field}' không được phép gửi lên endpoint này.`));
}

// Đọc page, limit; lỗi được thêm vào mảng details.
function parsePaging(query, details) {
  const readInt = (field, fallback, max) => {
    const raw = query[field];
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || value < 1 || value > max) {
      details.push(detail(field, "OUT_OF_RANGE", `${field} phải là số nguyên từ 1 đến ${max}.`));
      return fallback;
    }
    return value;
  };
  return { page: readInt("page", 1, 1_000_000), limit: readInt("limit", 10, 100) };
}

// "-createdAt,fullName" → { createdAt: -1, fullName: 1, _id: 1 }
function parseSort(raw, allowed, details) {
  const sort = {};
  for (const part of String(raw).split(",").map((s) => s.trim()).filter(Boolean)) {
    const field = part.replace(/^-/, "");
    if (!allowed.includes(field)) {
      details.push(detail("sort", "FIELD_NOT_SORTABLE", `Không sắp xếp được theo '${field}'.`));
      continue;
    }
    sort[field] = part.startsWith("-") ? -1 : 1;
  }
  sort._id = 1; // thứ tự ổn định giữa các trang
  return sort;
}

// Thoát ký tự đặc biệt trước khi đưa vào $regex (tránh lỗi 500 và ReDoS).
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const pageMeta = (page, limit, totalItems) =>
  ({ page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) });

// ----- Biểu diễn tài nguyên: chỉ trả các trường được phép (không lộ passwordHash, _id, __v) -----
const roleSummary = (role) => ({ id: String(role._id), code: role.code, name: role.name });

const userView = (user) => ({
  id: String(user._id),
  email: user.email,
  fullName: user.fullName,
  phone: user.phone,
  status: user.status,
  roles: user.roles.filter((role) => role && role.code).map(roleSummary),
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const roleView = (role, userCount) => ({
  ...roleSummary(role),
  description: role.description,
  isSystem: role.isSystem,
  permissions: [...role.permissions],
  userCount,
  createdAt: role.createdAt,
  updatedAt: role.updatedAt,
});

const permissionView = ({ code, resource, action, description }) => ({ code, resource, action, description });

module.exports = {
  ApiError, detail, validationError, queryError, isObjectId, notAllowedFields,
  parsePaging, parseSort, escapeRegex, pageMeta, roleSummary, userView, roleView, permissionView,
};
