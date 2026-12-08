require("dotenv").config({ quiet: true });

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { ApiError } = require("./utils/http");

const app = express();

// Chỉ cho phép các origin khai báo trong CORS_ORIGINS (cách nhau bởi dấu phẩy).
const allowedOrigins = (process.env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Authorization", "Content-Type"],
  exposedHeaders: ["Location"], // để frontend đọc được header Location sau 201
}));
app.use(express.json({ limit: "100kb" }));

app.use("/api/v1", require("./routes/auth"));
app.use("/api/v1/users", require("./routes/users"));
app.use("/api/v1/roles", require("./routes/roles"));
app.use("/api/v1/permissions", require("./routes/permissions"));

// Không khớp route nào → 404
app.use((req) => {
  throw new ApiError(404, "ENDPOINT_NOT_FOUND", `Không có endpoint ${req.method} ${req.path}.`);
});

// Xử lý lỗi tập trung: mọi lỗi đều trả về dạng { error: { code, message, details? } }.
// Express 5 tự chuyển lỗi của hàm async tới đây nên các route chỉ cần throw.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  let { status = 500, code = "INTERNAL_ERROR", message = "Đã có lỗi phía server.", details } =
    error instanceof ApiError ? error : {};

  if (error.type === "entity.parse.failed") {
    [status, code, message] = [400, "MALFORMED_JSON", "Body không phải JSON hợp lệ."];
  } else if (error.type === "entity.too.large") {
    [status, code, message] = [413, "PAYLOAD_TOO_LARGE", "Body vượt quá 100 KB."];
  } else if (error.name === "ValidationError") { // lỗi validate của Mongoose
    [status, code, message] = [400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ."];
    details = Object.values(error.errors).map((e) => ({
      field: e.path,
      issue: e.kind === "required" ? "REQUIRED" : "INVALID_VALUE",
      message: e.message,
    }));
  } else if (error.code === 11000) { // trùng unique index
    status = 409;
    if (error.keyPattern?.email) [code, message] = ["EMAIL_ALREADY_EXISTS", "Email đã tồn tại."];
    else if (error.keyPattern?.code) [code, message] = ["ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại."];
    else [code, message] = ["CONFLICT", "Dữ liệu bị trùng."];
  } else if (!(error instanceof ApiError)) {
    console.error(error);
  }

  res.status(status).json({ error: { code, message, ...(details?.length ? { details } : {}) } });
});

async function start() {
  try {
    if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
      throw new Error("Cần khai báo MONGODB_URI và JWT_SECRET trong file .env.");
    }
    await mongoose.connect(process.env.MONGODB_URI);
    const port = Number(process.env.PORT || 3001);
    app.listen(port, () => console.log(`API đang chạy tại http://localhost:${port}/api/v1`));
  } catch (error) {
    console.error("Không khởi động được API:", error.message);
    process.exit(1);
  }
}

start();
