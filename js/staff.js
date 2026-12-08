/* Trang nhân viên: sử dụng API thật, không dùng các đơn khách hàng giả. */
"use strict";
const staffAPIBase =
  ["localhost", "127.0.0.1"].includes(location.hostname) &&
  location.port !== "3000"
    ? "http://127.0.0.1:3000"
    : "";
const staffEsc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (s) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        s
      ],
  );
const statusText = {
  waiting: "Đang chờ",
  checked_in: "Đang sử dụng",
  cancelled: "Đã hủy",
  completed: "Đã hoàn thành",
};
let staffBookings = [];
async function staffRequest(path, method = "GET") {
  const headers = { "Content-Type": "application/json" };
  const adminPin = sessionStorage.getItem("adminPin");
  if (adminPin) headers["x-admin-pin"] = adminPin;
  const r = await fetch(staffAPIBase + path, {
    method,
    headers,
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || `Lỗi ${r.status}`);
  return data;
}
async function loadStaffBookings() {
  try {
    staffBookings = await staffRequest("/api/staff/bookings");
    renderStaffBookings();
  } catch (err) {
    document.querySelector("#staff-count").textContent = "Chưa kết nối";
    const message =
      err.message === "Cần đăng nhập quản trị."
        ? "Chưa xác thực. Hãy đăng nhập tại trang Admin rồi mở lại trang nhân viên."
        : "Chưa kết nối MongoDB/API. Hãy chạy npm start và truy cập http://127.0.0.1:3000/staff.html.";
    document.querySelector("#staff-bookings-body").innerHTML =
      `<tr><td colspan="7" style="text-align:center;padding:30px;color:#9b5e0f">${staffEsc(message)}</td></tr>`;
  }
}
function renderStaffBookings() {
  const query = document.querySelector("#searchPhone").value.trim();
  const items = staffBookings.filter(
    (b) => !query || b.customerPhone.includes(query),
  );
  document.querySelector("#staff-count").textContent = `${items.length} đơn`;
  document.querySelector("#staff-bookings-body").innerHTML =
    items
      .map(
        (b, i) => `<tr>
    <td>${i + 1}</td><td><strong>${staffEsc(b.tableId?.seatID || "—")}</strong> - ${staffEsc(b.tableId?.seatName || "Đã xóa")}</td>
    <td>${staffEsc(b.customerName)}</td><td>${staffEsc(b.customerPhone)}</td><td>${staffEsc(b.expectedArrivalTime)}</td>
    <td><span class="status-badge ${b.status === "waiting" ? "status-waiting" : "status-occupied"}">${staffEsc(statusText[b.status] || b.status)}</span></td>
    <td class="col-action">${b.status === "waiting" ? `<button type="button" data-id="${staffEsc(b._id)}" data-act="checkin" class="btn-action btn-checkin">Nhận bàn</button>` : `<button type="button" data-id="${staffEsc(b._id)}" data-act="release" class="btn-action btn-checkout">Trả bàn</button>`}</td>
  </tr>`,
      )
      .join("") ||
    '<tr><td colspan="7" style="text-align:center;padding:30px">Không có đơn đang chờ hoặc đang sử dụng.</td></tr>';
}
document.querySelector(".search-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  renderStaffBookings();
});
document
  .querySelector("#searchPhone")
  .addEventListener("input", renderStaffBookings);
document
  .querySelector("#staff-bookings-body")
  .addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-act]");
    if (!btn) return;
    const isCheckin = btn.dataset.act === "checkin";
    if (
      !confirm(
        isCheckin ? "Xác nhận khách nhận bàn?" : "Xác nhận khách trả bàn?",
      )
    )
      return;
    btn.disabled = true;
    try {
      await staffRequest(
        `/api/staff/${isCheckin ? "checkin" : "release"}/${encodeURIComponent(btn.dataset.id)}`,
        "PUT",
      );
      await loadStaffBookings();
    } catch (err) {
      alert(err.message);
      btn.disabled = false;
    }
  });
loadStaffBookings();
