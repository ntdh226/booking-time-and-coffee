"use strict";

// ========================================
// 1. CẤU HÌNH VÀ DỮ LIỆU DÙNG CHUNG
// ========================================

const usePort3000 =
  location.protocol === "file:" ||
  (["localhost", "127.0.0.1"].includes(location.hostname) &&
    location.port !== "3000");
const API_ROOT = usePort3000 ? "http://127.0.0.1:3000" : "";
const state = {
  tables: [],
  packages: [],
  bookings: [],
  online: false,
  floor: 1,
  section: "overview",
  selectedId: null,
};
const typeNames = {
  individual: "Bàn cá nhân",
  largeTable: "Bàn lớn",
  meetingRoom: "Phòng họp",
};
const tableStatuses = {
  available: "Đang trống",
  waiting: "Chờ check-in",
  occupied: "Đang sử dụng",
};
const bookingStatuses = {
  waiting: "Chờ check-in",
  checked_in: "Đang sử dụng",
  completed: "Đã hoàn thành",
  cancelled: "Đã hủy",
};
const formatMoney = (n) => `${Number(n || 0).toLocaleString("vi-VN")} đ`;
const $ = (selector) => document.querySelector(selector);

// Escape dữ liệu động trước khi ghép vào innerHTML.
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (s) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        s
      ],
  );

// ========================================
// 2. THÔNG BÁO VÀ GỌI API
// ========================================

let toastTimer;
function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 3000);
}
async function request(url, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  const adminPin = sessionStorage.getItem("adminPin");
  if (adminPin) headers["x-admin-pin"] = adminPin;
  const response = await fetch(API_ROOT + url, { ...options, headers });
  if (response.status === 401) {
    sessionStorage.removeItem("adminPin");
    showAdminLock("Phiên quản trị không còn hợp lệ. Vui lòng đăng nhập lại.");
  }
  if (!response.ok) {
    let data = {};
    try {
      data = await response.json();
    } catch (_) {}
    throw new Error(data.error || `Lỗi HTTP ${response.status}`);
  }
  return response.json();
}
async function validateAdminPin(pin) {
  const response = await fetch(API_ROOT + "/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin }),
  });
  let data = {};
  try {
    data = await response.json();
  } catch (_) {}
  if (!response.ok) {
    throw new Error(data.error || `Lỗi HTTP ${response.status}`);
  }
}
function showAdminLock(message = "") {
  $("#adminLockOverlay").hidden = false;
  $("#adminLoginError").textContent = message;
}
async function unlockAdmin(pin) {
  await validateAdminPin(pin);
  sessionStorage.setItem("adminPin", pin);
  $("#adminLockOverlay").hidden = true;
  $("#adminLoginError").textContent = "";
  await refresh();
}

// ========================================
// 3. TẢI VÀ ĐỒNG BỘ DỮ LIỆU
// ========================================

async function refresh() {
  try {
    const [tables, packages, bookings] = await Promise.all([
      request("/api/admin/tables"),
      request("/api/admin/packages"),
      request("/api/admin/bookings"),
    ]);
    Object.assign(state, { tables, packages, bookings, online: true });
    $("#api-notice").hidden = false;
    $("#api-notice").className = "notice live";
    $("#api-notice").textContent =
      "Đã kết nối MongoDB • Các thay đổi tại trang quản trị sẽ được lưu bằng REST API.";
  } catch (err) {
    state.online = false;
    try {
      const response = await fetch("data/seats.json");
      if (!response.ok) throw new Error("Không tìm thấy file mẫu.");
      state.tables = (await response.json()).map((t) => ({
        ...t,
        _id: t.seatID,
      }));
      const priceRes = await fetch("data/pricing.json");
      const src = await priceRes.json();
      state.packages = Object.entries(src.pricing).flatMap(([type, group]) =>
        group.packages.map((p, i) => ({
          _id: `${type}-${i}`,
          name: `${group.serviceName} ${p.duration} giờ`,
          targetGroup: type,
          durationHours: p.duration,
          price: p.selfServicePrice ?? p.servicePrice ?? 0,
          drinkBenefit:
            type === "individual" ? "Nước tự pha" : "Theo gói dịch vụ",
        })),
      );
    } catch (readError) {
      Object.assign(state, { tables: [], packages: [] });
    }
    state.bookings = [];
    $("#api-notice").hidden = false;
    $("#api-notice").className = "notice";
    $("#api-notice").textContent =
      "CHẾ ĐỘ XEM TRƯỚC: Chưa kết nối backend/MongoDB. Đang hiển thị dữ liệu mẫu từ JSON; không thể thêm, sửa hoặc xóa. Hãy chạy npm install, mongod và npm start, sau đó vào http://127.0.0.1:3000/admin.html.";
  }
  document
    .querySelectorAll("#add-table,#add-package")
    .forEach((btn) => (btn.disabled = !state.online));
  renderAll();
}

// ========================================
// 4. CHUYỂN MỤC ADMIN VÀ CẬP NHẬT THỐNG KÊ
// ========================================

function setSection(section) {
  state.section = section;
  document
    .querySelectorAll(".panel-section")
    .forEach((node) => (node.hidden = node.id !== `section-${section}`));
  document
    .querySelectorAll("[data-section]")
    .forEach((node) =>
      node.classList.toggle("active", node.dataset.section === section),
    );
}
function renderAll() {
  renderStats();
  renderMap();
  renderTables();
  renderPackages();
  renderBookings();
}
function renderStats() {
  const count = (key) => state.tables.filter((t) => t.status === key).length;
  $("#stat-total").textContent = state.tables.length;
  $("#stat-free").textContent = count("available");
  $("#stat-waiting").textContent = count("waiting");
  $("#stat-occupied").textContent = count("occupied");
}

// ========================================
// 5. HIỂN THỊ SƠ ĐỒ VÀ THÔNG TIN BÀN
// ========================================

function seatCard(table, large = false) {
  return `<button type="button" class="admin-seat ${esc(table.status)} ${large ? "large" : ""}" data-seat="${esc(table._id)}">
    <strong>${esc(table.seatName)}</strong><small>Sức chứa: ${esc(table.capacity)} người</small>
    <em>${esc(tableStatuses[table.status] || table.status)}</em></button>`;
}
function renderMap() {
  const node = $("#admin-seat-map");
  const floorTables = state.tables.filter(
    (t) => Number(t.floor) === state.floor,
  );
  const sorted = (area) =>
    floorTables
      .filter((t) => t.position?.area === area)
      .sort((a, b) => Number(a.position.order) - Number(b.position.order));
  if (state.floor === 1) {
    node.innerHTML = `<div class="admin-floor-one"><div class="admin-seat-column">${sorted(
      "left",
    )
      .map((t) => seatCard(t))
      .join(
        "",
      )}</div><div class="admin-center"><div style="width:100%;display:flex;flex-direction:column;gap:12px">${sorted(
      "center",
    )
      .map((t) => seatCard(t, true))
      .join("")}</div></div><div class="admin-seat-column">${sorted("right")
      .map((t) => seatCard(t))
      .join("")}</div></div>`;
  } else {
    node.innerHTML = `<div class="admin-floor-two">${floorTables
      .sort((a, b) => (a.position?.order || 0) - (b.position?.order || 0))
      .map((t) => seatCard(t))
      .join("")}</div>`;
  }
  if (!floorTables.length)
    node.innerHTML = '<p class="table-empty">Chưa có bàn tại tầng này.</p>';
  document
    .querySelectorAll("[data-floor]")
    .forEach((btn) =>
      btn.classList.toggle("active", Number(btn.dataset.floor) === state.floor),
    );
  renderSeatDetail();
}
function renderSeatDetail() {
  const detail = $("#admin-seat-info");
  const t = state.tables.find(
    (t) => t._id === state.selectedId && Number(t.floor) === state.floor,
  );
  if (!t) {
    detail.innerHTML =
      '<div class="detail-placeholder"><h3>Thông tin bàn</h3><p>Chọn một bàn để xem thông tin.</p></div>';
    return;
  }
  const editDisabled = !state.online || t.status !== "available";
  detail.innerHTML = `<h3>Thông tin bàn</h3><dl>
    <dt>Mã bàn</dt><dd>${esc(t.seatID)}</dd>
    <dt>Tên</dt><dd>${esc(t.seatName)}</dd>
    <dt>Tầng</dt><dd>${esc(t.floor)}</dd>
    <dt>Loại</dt><dd>${esc(typeNames[t.type] || t.type)}</dd>
    <dt>Sức chứa</dt><dd>${esc(t.capacity)} người</dd>
    <dt>Trạng thái</dt><dd><span class="chip ${esc(t.status)}">${esc(tableStatuses[t.status])}</span></dd>
    </dl><button class="btn primary" data-edit-table="${esc(t._id)}" ${editDisabled ? "disabled" : ""}>Chỉnh sửa bàn</button>
    ${t.status !== "available" ? '<p style="color:#9a690a;font-size:12px;line-height:1.5;margin-top:12px">Chỉ sửa được bàn đang trống.</p>' : ""}`;
}

// ========================================
// 6. HIỂN THỊ DANH SÁCH BÀN, GÓI VÀ ĐƠN ĐẶT
// ========================================

function statusBadge(status, isBooking = false) {
  const value = isBooking ? bookingStatuses[status] : tableStatuses[status];
  return `<span class="chip ${esc(status)}">${esc(value || status)}</span>`;
}
function renderTables() {
  const floor = $("#table-floor-filter").value;
  const filtered = state.tables.filter(
    (t) => floor === "all" || String(t.floor) === floor,
  );
  $("#table-count").textContent = filtered.length;
  $("#tables-body").innerHTML =
    filtered
      .map(
        (t) => `<tr>
    <td><strong>${esc(t.seatID)}</strong></td><td>${esc(t.seatName)}</td><td>Tầng ${esc(t.floor)}</td>
    <td>${esc(typeNames[t.type] || t.type)}</td><td>${esc(t.capacity)} người</td><td>${statusBadge(t.status)}</td>
    <td><div class="table-actions"><button type="button" class="btn secondary mini" data-edit-table="${esc(t._id)}" ${!state.online || t.status !== "available" ? "disabled" : ""}>Sửa</button>
    <button type="button" class="btn danger mini" data-delete-table="${esc(t._id)}" ${!state.online || t.status !== "available" ? "disabled" : ""}>Xóa</button></div></td></tr>`,
      )
      .join("") ||
    '<tr><td colspan="7" class="table-empty">Không có bàn phù hợp.</td></tr>';
}
function renderPackages() {
  $("#package-count").textContent = state.packages.length;
  $("#packages-body").innerHTML =
    state.packages
      .map(
        (
          p,
        ) => `<tr><td><strong>${esc(p.name)}</strong></td><td>${esc(typeNames[p.targetGroup] || p.targetGroup)}</td>
    <td>${esc(p.durationHours)} giờ</td><td><strong>${formatMoney(p.price)}</strong></td><td>${esc(p.drinkBenefit || "—")}</td>
    <td><div class="table-actions"><button class="btn secondary mini" data-edit-package="${esc(p._id)}" ${!state.online ? "disabled" : ""}>Sửa</button>
    <button class="btn danger mini" data-delete-package="${esc(p._id)}" ${!state.online ? "disabled" : ""}>Xóa</button></div></td></tr>`,
      )
      .join("") ||
    '<tr><td colspan="6" class="table-empty">Chưa có gói dịch vụ.</td></tr>';
}
function renderBookings() {
  const term = $("#booking-search").value.trim().toLowerCase();
  const status = $("#booking-status-filter").value;
  const filtered = state.bookings.filter(
    (b) =>
      (status === "all" || b.status === status) &&
      (!term ||
        [b.customerName, b.customerPhone, b.bookingCode].some((s) =>
          String(s || "")
            .toLowerCase()
            .includes(term),
        )),
  );
  $("#booking-count").textContent = filtered.length;
  $("#bookings-body").innerHTML =
    filtered
      .map((b) => {
        const action = !state.online
          ? "—"
          : b.status === "waiting"
            ? `<button class="btn primary mini" data-booking-action="checkin" data-id="${esc(b._id)}">Check-in</button> <button class="btn danger mini" data-booking-action="cancel" data-id="${esc(b._id)}">Hủy</button>`
            : b.status === "checked_in"
              ? `<button class="btn secondary mini" data-booking-action="release" data-id="${esc(b._id)}">Trả bàn</button>`
              : "—";
        return `<tr><td><strong>${esc(b.bookingCode)}</strong></td><td>${esc(b.tableId?.seatName || "Bàn đã xóa")}</td><td>${esc(b.customerName)}</td>
      <td>${esc(b.customerPhone)}</td><td>${esc(b.bookingDate || "")} ${esc(b.expectedArrivalTime)}</td><td>${formatMoney(b.totalPrice)}</td>
      <td>${statusBadge(b.status, true)}</td><td><div class="table-actions">${action}</div></td></tr>`;
      })
      .join("") ||
    '<tr><td colspan="8" class="table-empty">Chưa có đơn đặt bàn phù hợp.</td></tr>';
}

// ========================================
// 7. TẠO FORM THÊM / CHỈNH SỬA
// ========================================

function formField(
  name,
  label,
  value,
  kind = "text",
  options = null,
  wide = false,
) {
  if (options)
    return `<div class="field ${wide ? "wide" : ""}"><label for="f_${name}">${label}</label><select id="f_${name}" name="${name}" required>${options.map((o) => `<option value="${esc(o[0])}" ${String(value) === String(o[0]) ? "selected" : ""}>${esc(o[1])}</option>`).join("")}</select></div>`;
  const min = kind === "number" ? 'min="0" step="1"' : "";
  return `<div class="field ${wide ? "wide" : ""}"><label for="f_${name}">${label}</label><input id="f_${name}" type="${kind}" name="${name}" value="${esc(value ?? "")}" ${min} required></div>`;
}
function openEditor(entity, item = null) {
  if (!state.online)
    return toast("Hãy kết nối MongoDB và chạy backend trước khi chỉnh sửa.");
  const editing = Boolean(item);
  const form = $("#editor-form");
  form.dataset.entity = entity;
  form.dataset.id = item?._id || "";
  $("#editor-title").textContent =
    `${editing ? "Sửa" : "Thêm"} ${entity === "table" ? "bàn / phòng" : "gói dịch vụ"}`;
  if (entity === "table") {
    const floor = item?.floor || 1;
    const area = item?.position?.area || "left";
    const order =
      item?.position?.order ??
      state.tables.filter((t) => t.floor === floor && t.position?.area === area)
        .length + 1;
    $("#editor-fields").innerHTML =
      formField("seatID", "Mã bàn (VD: B12)", item?.seatID || "", "text") +
      formField("seatName", "Tên bàn / phòng", item?.seatName || "", "text") +
      formField("floor", "Tầng", floor, "select", [
        [1, "Tầng 1"],
        [2, "Tầng 2"],
      ]) +
      formField(
        "type",
        "Loại bàn",
        item?.type || "individual",
        "select",
        Object.entries(typeNames),
      ) +
      formField("capacity", "Sức chứa (người)", item?.capacity || 2, "number") +
      formField("area", "Khu vực trên sơ đồ", area, "select", [
        ["left", "Bên trái"],
        ["right", "Bên phải"],
        ["center", "Chính giữa"],
        ["meeting", "Phòng họp"],
      ]) +
      formField("order", "Thứ tự hiển thị", order, "number");
    $("#editor-fields")
      .querySelector('[name="floor"]')
      .addEventListener("change", (e) => {
        const areaSelect = form.elements.area;
        areaSelect.value = e.target.value === "2" ? "meeting" : "left";
        form.elements.type.value =
          e.target.value === "2" ? "meetingRoom" : "individual";
      });
  } else {
    $("#editor-fields").innerHTML =
      formField(
        "name",
        "Tên gói dịch vụ",
        item?.name || "",
        "text",
        null,
        true,
      ) +
      formField(
        "targetGroup",
        "Áp dụng cho",
        item?.targetGroup || "individual",
        "select",
        Object.entries(typeNames),
      ) +
      formField("durationHours", "Số giờ", item?.durationHours || 3, "number") +
      formField("price", "Giá gói (VNĐ)", item?.price ?? 30000, "number") +
      formField(
        "extraDrinkFee",
        "Phụ thu nước (VNĐ)",
        item?.extraDrinkFee ?? 0,
        "number",
      ) +
      formField(
        "drinkBenefit",
        "Quyền lợi nước",
        item?.drinkBenefit || "Nước tự pha",
        "text",
        null,
        true,
      );
  }
  $("#editor-dialog").showModal();
}

// ========================================
// 8. LƯU, XÓA VÀ CẬP NHẬT TRẠNG THÁI ĐƠN
// ========================================

async function saveEditor(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const entity = form.dataset.entity;
  const id = form.dataset.id;
  const params = Object.fromEntries(new FormData(form).entries());
  const path = entity === "table" ? "tables" : "packages";
  const base = `/api/admin/${path}${id ? "/" + encodeURIComponent(id) : ""}`;
  try {
    await request(base, {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(params),
    });
    $("#editor-dialog").close();
    toast(id ? "Đã cập nhật dữ liệu." : "Đã thêm thành công.");
    await refresh();
  } catch (err) {
    toast(`Không lưu được: ${err.message}`);
  }
}
async function handleDelete(entity, id) {
  const item = (entity === "table" ? state.tables : state.packages).find(
    (t) => t._id === id,
  );
  if (!item) return;
  if (
    !confirm(
      `Xóa ${entity === "table" ? item.seatName : item.name}? Thao tác này không thể hoàn tác.`,
    )
  )
    return;
  try {
    await request(
      `/api/admin/${entity === "table" ? "tables" : "packages"}/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    toast("Đã xóa thành công.");
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}
async function handleBookingAction(action, id) {
  const map = {
    checkin: `/api/staff/checkin/${id}`,
    release: `/api/staff/release/${id}`,
    cancel: `/api/bookings/${id}/cancel`,
  };
  if (!map[action]) return;
  if (
    !confirm(
      action === "checkin"
        ? "Xác nhận khách đã đến và nhận bàn?"
        : action === "release"
          ? "Xác nhận khách đã trả bàn?"
          : "Hủy đơn đặt bàn này?",
    )
  )
    return;
  try {
    await request(map[action], { method: "PUT" });
    toast("Đã cập nhật trạng thái đơn.");
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}

// ========================================
// 9. GẮN SỰ KIỆN VÀ KHỞI CHẠY TRANG ADMIN
// ========================================

function bindEvents() {
  document
    .querySelectorAll("[data-section]")
    .forEach((btn) =>
      btn.addEventListener("click", () => setSection(btn.dataset.section)),
    );
  document.querySelectorAll("[data-floor]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.floor = Number(btn.dataset.floor);
      state.selectedId = null;
      renderMap();
    }),
  );
  document
    .querySelectorAll("[data-refresh]")
    .forEach((btn) => btn.addEventListener("click", refresh));
  $("#table-floor-filter").addEventListener("change", renderTables);
  $("#booking-search").addEventListener("input", renderBookings);
  $("#booking-status-filter").addEventListener("change", renderBookings);
  $("#add-table").addEventListener("click", () => openEditor("table"));
  $("#add-package").addEventListener("click", () => openEditor("package"));
  $("#editor-form").addEventListener("submit", saveEditor);
  $("#close-dialog").addEventListener("click", () =>
    $("#editor-dialog").close(),
  );
  $("#cancel-dialog").addEventListener("click", () =>
    $("#editor-dialog").close(),
  );
  document.addEventListener("click", (evt) => {
    // Delegation xử lý cả các nút được tạo lại sau mỗi lần render.
    const button = evt.target.closest("button");
    if (!button) return;
    if (button.dataset.seat) {
      state.selectedId = button.dataset.seat;
      renderSeatDetail();
    }
    if (button.dataset.editTable)
      openEditor(
        "table",
        state.tables.find((t) => t._id === button.dataset.editTable),
      );
    if (button.dataset.deleteTable)
      handleDelete("table", button.dataset.deleteTable);
    if (button.dataset.editPackage)
      openEditor(
        "package",
        state.packages.find((t) => t._id === button.dataset.editPackage),
      );
    if (button.dataset.deletePackage)
      handleDelete("package", button.dataset.deletePackage);
    if (button.dataset.bookingAction)
      handleBookingAction(button.dataset.bookingAction, button.dataset.id);
  });
}
bindEvents();
$("#adminLoginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const pin = $("#adminPin").value.trim();
  $("#adminLoginError").textContent = "";
  try {
    await unlockAdmin(pin);
  } catch (err) {
    showAdminLock(err.message);
  }
});
$("#adminLogout").addEventListener("click", () => {
  sessionStorage.removeItem("adminPin");
  location.reload();
});
async function initializeAdmin() {
  const savedPin = sessionStorage.getItem("adminPin");
  if (!savedPin) {
    showAdminLock();
    return;
  }
  try {
    await unlockAdmin(savedPin);
  } catch (err) {
    if (/PIN/i.test(err.message) || /401/.test(err.message)) {
      sessionStorage.removeItem("adminPin");
    }
    showAdminLock(err.message);
  }
}
initializeAdmin();
