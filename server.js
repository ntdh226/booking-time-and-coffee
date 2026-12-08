/**
 * API Sprint 2: MongoDB + Express; giao diện quản trị Sprint 3: admin.html.
 * API quản trị yêu cầu ADMIN_PIN; HOST mặc định chỉ lắng nghe localhost.
 */
require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const mongoURI =
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cafe_booking";
const ADMIN_PIN = String(process.env.ADMIN_PIN || "").trim();
app.disable("x-powered-by");
app.use(express.json({ limit: "30kb" }));
// Hỗ trợ chạy giao diện qua Live Server 5500 trong khi backend ở port 3000.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && /^http:\/\/(localhost|127\.0\.0\.1):5500$/.test(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    );
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pin");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

const TABLE_TYPES = ["individual", "largeTable", "meetingRoom"];
const STATUSES = ["available", "waiting", "occupied"];
const BOOKING_STATUSES = ["waiting", "checked_in", "cancelled", "completed"];
const tableSchema = new mongoose.Schema(
  {
    seatID: { type: String, required: true, unique: true, trim: true },
    seatName: { type: String, required: true, trim: true },
    floor: { type: Number, required: true, enum: [1, 2] },
    type: { type: String, required: true, enum: TABLE_TYPES },
    capacity: { type: Number, required: true, min: 1, max: 100 },
    position: {
      area: {
        type: String,
        enum: ["left", "right", "center", "meeting"],
        required: true,
      },
      order: { type: Number, default: 1 },
    },
    status: { type: String, enum: STATUSES, default: "available" },
    customerName: { type: String, default: "" },
  },
  { timestamps: true, collection: "tables" },
);
const packageSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    targetGroup: { type: String, required: true, enum: TABLE_TYPES },
    durationHours: { type: Number, required: true, min: 1, max: 24 },
    price: { type: Number, required: true, min: 0 },
    drinkBenefit: { type: String, default: "" },
    extraDrinkFee: { type: Number, min: 0, default: 0 },
    freeServices: {
      type: [String],
      default: ["Ổ cắm điện tại bàn", "Bánh kẹo có giới hạn"],
    },
  },
  { timestamps: true, collection: "packages" },
);
const bookingSchema = new mongoose.Schema(
  {
    bookingCode: { type: String, required: true, unique: true },
    customerName: { type: String, required: true, trim: true },
    customerPhone: { type: String, required: true, match: /^\d{10}$/ },
    tableId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Table",
      required: true,
    },
    packageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Package",
      required: true,
    },
    bookingDate: { type: String, required: true },
    expectedArrivalTime: { type: String, required: true },
    autoCancelAt: { type: Date, required: true },
    drinkAddon: { type: Boolean, default: false },
    totalPrice: { type: Number, min: 0, required: true },
    status: { type: String, enum: BOOKING_STATUSES, default: "waiting" },
  },
  { timestamps: true, collection: "bookings" },
);
bookingSchema.index({ tableId: 1, status: 1 });

const Table = mongoose.model("Table", tableSchema);
const Package = mongoose.model("Package", packageSchema);
const Booking = mongoose.model("Booking", bookingSchema);
const safeAsync = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}
function pinMatches(pin) {
  if (!ADMIN_PIN || typeof pin !== "string") return false;
  const expected = Buffer.from(ADMIN_PIN);
  const supplied = Buffer.from(pin);
  return (
    expected.length === supplied.length &&
    crypto.timingSafeEqual(expected, supplied)
  );
}
function verifyAdmin(req, res, next) {
  if (!pinMatches(req.get("x-admin-pin"))) {
    return res.status(401).json({ error: "Cần đăng nhập quản trị." });
  }
  next();
}
app.post("/api/admin/login", (req, res) => {
  if (!pinMatches(req.body?.pin)) {
    return res.status(401).json({ error: "Mã PIN không đúng." });
  }
  res.json({ success: true });
});
app.use("/api/admin", verifyAdmin);
app.use("/api/staff", verifyAdmin);

const isInt = (n, min = 1, max = 99999) =>
  Number.isInteger(n) && n >= min && n <= max;
const tableSort = {
  floor: 1,
  "position.area": 1,
  "position.order": 1,
  seatID: 1,
};

function parseTable(body, update = false) {
  const seatID = String(body.seatID || "")
    .trim()
    .toUpperCase();
  const seatName = String(body.seatName || "").trim();
  const floor = Number(body.floor);
  const type = body.type;
  const capacity = Number(body.capacity);
  const area = body.area || body.position?.area;
  const order = Number(body.order || body.position?.order || 1);
  if (
    !seatID ||
    !/^[\w-]{2,16}$/.test(seatID) ||
    !seatName ||
    seatName.length > 80 ||
    ![1, 2].includes(floor) ||
    !TABLE_TYPES.includes(type) ||
    !isInt(capacity, 1, 100) ||
    !isInt(order, 1, 999)
  ) {
    throw httpError(400, "Thông tin bàn không hợp lệ.");
  }
  if (
    !["left", "right", "center", "meeting"].includes(area) ||
    (floor === 2 && area !== "meeting") ||
    (floor === 1 && area === "meeting")
  ) {
    throw httpError(400, "Vị trí bàn không hợp lệ với tầng đã chọn.");
  }
  return { seatID, seatName, floor, type, capacity, position: { area, order } };
}
function parsePackage(body) {
  const name = String(body.name || "").trim();
  const targetGroup = body.targetGroup;
  const durationHours = Number(body.durationHours);
  const price = Number(body.price);
  const drinkBenefit = String(body.drinkBenefit || "").trim();
  const extraDrinkFee = Number(body.extraDrinkFee || 0);
  if (
    !name ||
    name.length > 100 ||
    !TABLE_TYPES.includes(targetGroup) ||
    !isInt(durationHours, 1, 24) ||
    !Number.isInteger(price) ||
    price < 0 ||
    price > 100000000 ||
    !Number.isInteger(extraDrinkFee) ||
    extraDrinkFee < 0 ||
    extraDrinkFee > 10000000
  ) {
    throw httpError(400, "Thông tin gói dịch vụ không hợp lệ.");
  }
  return {
    name,
    targetGroup,
    durationHours,
    price,
    drinkBenefit,
    extraDrinkFee,
  };
}

// ---------- Danh sách bàn ----------
app.get(
  "/api/tables",
  safeAsync(async (req, res) => {
    const filter = {};
    if (req.query.floor) {
      const f = Number(req.query.floor);
      if (![1, 2].includes(f)) throw httpError(400, "Tầng không hợp lệ.");
      filter.floor = f;
    }
    if (req.query.type) {
      if (!TABLE_TYPES.includes(req.query.type))
        throw httpError(400, "Loại bàn không hợp lệ.");
      filter.type = req.query.type;
    }
    res.json(await Table.find(filter).sort(tableSort).lean());
  }),
);
app.get(
  "/api/admin/tables",
  safeAsync(async (_req, res) =>
    res.json(await Table.find().sort(tableSort).lean()),
  ),
);
app.post(
  "/api/admin/tables",
  safeAsync(async (req, res) => {
    const table = parseTable(req.body);
    const result = await Table.create({ ...table, status: "available" });
    res.status(201).json(result);
  }),
);
app.put(
  "/api/admin/tables/:id",
  safeAsync(async (req, res) => {
    const prev = await Table.findById(req.params.id);
    if (!prev) throw httpError(404, "Không tìm thấy bàn.");
    if (prev.status !== "available")
      throw httpError(409, "Chỉ được sửa bàn đang trống.");
    const result = await Table.findOneAndUpdate(
      { _id: prev._id, status: "available" },
      { $set: parseTable(req.body) },
      { new: true, runValidators: true },
    );
    if (!result)
      throw httpError(409, "Bàn vừa thay đổi trạng thái, hãy thử lại.");
    res.json(result);
  }),
);
app.delete(
  "/api/admin/tables/:id",
  safeAsync(async (req, res) => {
    if (await Booking.exists({ tableId: req.params.id }))
      throw httpError(
        409,
        "Bàn đã có lịch sử đặt chỗ, không thể xóa để tránh mất dữ liệu liên kết.",
      );
    const result = await Table.findOneAndDelete({
      _id: req.params.id,
      status: "available",
    });
    if (!result)
      throw httpError(409, "Không tìm thấy bàn hoặc bàn chưa trống.");
    res.json({ message: "Đã xóa bàn." });
  }),
);

// ---------- Bảng giá / gói dịch vụ ----------
app.get(
  "/api/packages",
  safeAsync(async (_req, res) =>
    res.json(
      await Package.find().sort({ targetGroup: 1, durationHours: 1 }).lean(),
    ),
  ),
);
app.get(
  "/api/admin/packages",
  safeAsync(async (_req, res) =>
    res.json(
      await Package.find().sort({ targetGroup: 1, durationHours: 1 }).lean(),
    ),
  ),
);
app.post(
  "/api/admin/packages",
  safeAsync(async (req, res) =>
    res.status(201).json(await Package.create(parsePackage(req.body))),
  ),
);
app.put(
  "/api/admin/packages/:id",
  safeAsync(async (req, res) => {
    const result = await Package.findByIdAndUpdate(
      req.params.id,
      { $set: parsePackage(req.body) },
      { new: true, runValidators: true },
    );
    if (!result) throw httpError(404, "Không tìm thấy gói dịch vụ.");
    res.json(result);
  }),
);
app.delete(
  "/api/admin/packages/:id",
  safeAsync(async (req, res) => {
    const exists = await Package.exists({ _id: req.params.id });
    if (!exists) throw httpError(404, "Không tìm thấy gói dịch vụ.");
    if (
      await Booking.exists({
        packageId: req.params.id,
        status: { $in: ["waiting", "checked_in"] },
      })
    ) {
      throw httpError(
        409,
        "Không thể xóa gói đang được sử dụng trong đơn chưa hoàn thành.",
      );
    }
    await Package.findByIdAndDelete(req.params.id);
    res.json({ message: "Đã xóa gói dịch vụ." });
  }),
);

// ---------- Đặt bàn và vận hành ----------
app.post(
  "/api/bookings",
  safeAsync(async (req, res) => {
    const { tableId, packageId, customerName, customerPhone, expectedTime } =
      req.body;
    const name = String(customerName || "").trim();
    const phone = String(customerPhone || "").trim();
    if (
      name.length < 2 ||
      name.length > 100 ||
      !/^\d{10}$/.test(phone) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(expectedTime || "")
    ) {
      throw httpError(400, "Tên, số điện thoại hoặc giờ đến không hợp lệ.");
    }
    const table = await Table.findOne({ seatID: tableId });
    const pkg = await Package.findById(packageId);
    if (!table || !pkg)
      throw httpError(404, "Bàn hoặc gói dịch vụ không tồn tại.");
    if (pkg.targetGroup !== table.type)
      throw httpError(400, "Gói giá không phù hợp với loại bàn.");
    const now = new Date();
    const bookingDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const arrival = new Date(`${bookingDate}T${expectedTime}:00`);
    if (arrival.getTime() < now.getTime() - 60000)
      throw httpError(400, "Giờ hẹn phải từ thời điểm hiện tại trở đi.");
    const autoCancelAt = new Date(arrival.getTime() + 30 * 60 * 1000);
    const drinkAddon =
      table.type === "individual" &&
      req.body.drinkAddonPrice === pkg.extraDrinkFee &&
      pkg.extraDrinkFee > 0;
    const newStatus = await Table.findOneAndUpdate(
      { _id: table._id, status: "available" },
      { $set: { status: "waiting", customerName: name } },
      { new: true },
    );
    if (!newStatus)
      throw httpError(409, "Bàn đã được đặt, vui lòng chọn bàn khác.");
    try {
      const saved = await Booking.create({
        bookingCode: `CF-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        customerName: name,
        customerPhone: phone,
        tableId: table._id,
        packageId: pkg._id,
        bookingDate,
        expectedArrivalTime: expectedTime,
        autoCancelAt,
        drinkAddon,
        totalPrice: pkg.price + (drinkAddon ? pkg.extraDrinkFee : 0),
        status: "waiting",
      });
      res.status(201).json(saved);
    } catch (error) {
      await Table.updateOne(
        { _id: table._id, status: "waiting" },
        { $set: { status: "available", customerName: "" } },
      );
      throw error;
    }
  }),
);
const populatedBookings = () =>
  Booking.find()
    .populate("tableId", "seatID seatName floor")
    .populate("packageId", "name price durationHours")
    .sort({ createdAt: -1 })
    .lean();
app.get(
  "/api/admin/bookings",
  safeAsync(async (_req, res) => res.json(await populatedBookings())),
);
app.get(
  "/api/staff/bookings",
  safeAsync(async (req, res) => {
    const query = { status: { $in: ["waiting", "checked_in"] } };
    if (req.query.phone) query.customerPhone = String(req.query.phone);
    res.json(
      await Booking.find(query)
        .populate("tableId", "seatID seatName floor")
        .sort({ createdAt: -1 })
        .lean(),
    );
  }),
);
async function moveBooking(id, from, to, targetTableStatus) {
  const booking = await Booking.findOneAndUpdate(
    { _id: id, status: from },
    { $set: { status: to } },
    { new: true },
  );
  if (!booking)
    throw httpError(409, "Đơn không tồn tại hoặc trạng thái đã thay đổi.");
  const priorTableStatus = from === "waiting" ? "waiting" : "occupied";
  await Table.updateOne(
    { _id: booking.tableId, status: priorTableStatus },
    {
      $set: {
        status: targetTableStatus,
        customerName:
          targetTableStatus === "available" ? "" : booking.customerName,
      },
    },
  );
  return booking;
}
app.put(
  "/api/staff/checkin/:id",
  safeAsync(async (req, res) =>
    res.json(
      await moveBooking(req.params.id, "waiting", "checked_in", "occupied"),
    ),
  ),
);
app.put(
  "/api/staff/release/:id",
  safeAsync(async (req, res) =>
    res.json(
      await moveBooking(req.params.id, "checked_in", "completed", "available"),
    ),
  ),
);
app.put(
  "/api/bookings/:id/cancel",
  verifyAdmin,
  safeAsync(async (req, res) =>
    res.json(
      await moveBooking(req.params.id, "waiting", "cancelled", "available"),
    ),
  ),
);

app.get(
  "/api/admin/stats",
  safeAsync(async (_req, res) => {
    const [totalTables, available, waiting, occupied, totalBookings] =
      await Promise.all([
        Table.countDocuments(),
        Table.countDocuments({ status: "available" }),
        Table.countDocuments({ status: "waiting" }),
        Table.countDocuments({ status: "occupied" }),
        Booking.countDocuments(),
      ]);
    res.json({ totalTables, available, waiting, occupied, totalBookings });
  }),
);
app.get("/api/health", (_req, res) =>
  res.json({
    status: "ok",
    database:
      mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  }),
);
app.use(express.static(path.resolve(__dirname)));
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "Không tìm thấy API." }),
);
app.use((err, _req, res, _next) => {
  const status =
    err.status ||
    (err.name === "ValidationError" || err.name === "CastError"
      ? 400
      : err.code === 11000
        ? 409
        : 500);
  if (status === 500) console.error("API error:", err);
  res
    .status(status)
    .json({ error: status === 500 ? "Lỗi máy chủ." : err.message });
});

async function seedInitialData() {
  if ((await Table.countDocuments()) === 0) {
    const initial = JSON.parse(
      fs.readFileSync(path.join(__dirname, "data", "seats.json"), "utf-8"),
    );
    await Table.insertMany(initial);
    console.log(`Đã tạo ${initial.length} bàn/phòng mẫu trong MongoDB.`);
  }
  if ((await Package.countDocuments()) === 0) {
    const packages = [
      {
        name: "Cá nhân 3 giờ",
        targetGroup: "individual",
        durationHours: 3,
        price: 30000,
        drinkBenefit: "Nước tự pha hoặc phụ thu nước pha sẵn",
        extraDrinkFee: 10000,
      },
      {
        name: "Cá nhân 4 giờ",
        targetGroup: "individual",
        durationHours: 4,
        price: 40000,
        drinkBenefit: "Nước tự pha",
        extraDrinkFee: 10000,
      },
      {
        name: "Cá nhân 5 giờ",
        targetGroup: "individual",
        durationHours: 5,
        price: 45000,
        drinkBenefit: "Nước tự pha",
        extraDrinkFee: 10000,
      },
      {
        name: "Nhóm 2 giờ",
        targetGroup: "largeTable",
        durationHours: 2,
        price: 75000,
        drinkBenefit: "Theo gói nhóm",
      },
      {
        name: "Nhóm 4 giờ",
        targetGroup: "largeTable",
        durationHours: 4,
        price: 80000,
        drinkBenefit: "Theo gói nhóm",
      },
      {
        name: "Nhóm 5 giờ",
        targetGroup: "largeTable",
        durationHours: 5,
        price: 100000,
        drinkBenefit: "Theo gói nhóm",
      },
      {
        name: "Nhóm 6 giờ",
        targetGroup: "largeTable",
        durationHours: 6,
        price: 79000,
        drinkBenefit: "Theo gói nhóm",
      },
      {
        name: "Nhóm 7 giờ",
        targetGroup: "largeTable",
        durationHours: 7,
        price: 100000,
        drinkBenefit: "Theo gói nhóm",
      },
      {
        name: "Phòng họp 2 giờ",
        targetGroup: "meetingRoom",
        durationHours: 2,
        price: 200000,
        drinkBenefit: "Kèm nước suối",
      },
    ];
    await Package.insertMany(packages);
    console.log(`Đã tạo ${packages.length} gói giá mẫu trong MongoDB.`);
  }
}
// Chạy quét quá hạn mỗi phút (Sprint 4). Chỉ hủy đơn waiting, mở lại bàn.
async function expirePendingBookings() {
  const oldBookings = await Booking.find({
    status: "waiting",
    autoCancelAt: { $lt: new Date() },
  });
  for (const booking of oldBookings) {
    try {
      await moveBooking(booking._id, "waiting", "cancelled", "available");
    } catch (err) {
      if (err.status !== 409) console.error("Auto cancel:", err);
    }
  }
}
(async () => {
  try {
    await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 5000 });
    await seedInitialData();
    const timer = setInterval(
      () => expirePendingBookings().catch(console.error),
      60000,
    );
    timer.unref();
    app.listen(PORT, HOST, () =>
      console.log(`Cafe Booking: http://${HOST}:${PORT}/admin.html`),
    );
  } catch (err) {
    console.error("Không thể kết nối MongoDB:", err.message);
    process.exitCode = 1;
  }
})();
