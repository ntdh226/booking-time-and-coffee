# CAFE BOOKING — bản bổ sung Admin theo giao diện gốc

**Giữ nguyên** trang sơ đồ bàn `index.html` và trang nhân viên `staff.html`. Trang quản trị và các API vận hành được bảo vệ bằng mã PIN cấu hình ở backend; khách vẫn đặt bàn không cần tài khoản. Không có collection `users`.

## Cách chạy đủ chức năng (MongoDB)

Yêu cầu: Node.js 18+ và MongoDB Community Server đang chạy trên máy.

1. Giải nén thư mục, mở thư mục `booking-time-and-coffee-main` trong VS Code.
2. Mở Terminal trong thư mục, chạy `npm install`.
3. Đảm bảo dịch vụ MongoDB đã chạy (mặc định `mongodb://127.0.0.1:27017`). Nếu chưa có `.env`, sao chép `.env.example` thành `.env`; đặt mã PIN riêng tại `ADMIN_PIN` trước khi sử dụng.
4. Chạy `npm start`.
5. Mở trình duyệt:
   - **Khách:** http://127.0.0.1:3000/index.html
   - **Admin:** http://127.0.0.1:3000/admin.html
   - **Nhân viên:** http://127.0.0.1:3000/staff.html

Lần khởi chạy đầu, backend tự tạo dữ liệu mẫu: **13 bàn/phòng** (tầng 1: 10 bàn thường + bàn lớn; tầng 2: hai phòng họp) và **9 gói dịch vụ** trong MongoDB. Các thay đổi thực hiện trên Admin được lưu trong 3 collection `tables`, `packages`, `bookings`. PIN mẫu `202688` chỉ dùng để chạy thử; hãy đổi sang mã riêng, khó đoán.

Nếu chỉ dùng **VS Code Live Server (port 5500)** mà chưa chạy backend, trang Admin không thể xác thực mã PIN hoặc tải bảng điều khiển. Trang khách cũng chỉ đổi trạng thái tạm trên màn hình, chưa lưu đơn. Muốn chức năng thật, cần chạy backend bằng Node.js và MongoDB.

## Phân theo kế hoạch Sprint

### Sprint 2 — CSDL và API

- Thêm backend trong `server.js`, dùng Express và Mongoose kết nối MongoDB.
- Collection `tables`: thông tin bàn/phòng, trạng thái, vị trí theo tầng.
- Collection `packages`: giờ học, giá, quyền lợi nước.
- Collection `bookings`: khách đặt bàn, giờ hẹn, check-in và trạng thái đơn.
- API Admin:

| Phương thức | Endpoint | Chức năng |
|---|---|---|
| GET / POST | `/api/admin/tables` | Liệt kê / thêm bàn (cần `x-admin-pin`) |
| PUT / DELETE | `/api/admin/tables/:id` | Sửa / xóa bàn trống |
| GET / POST | `/api/admin/packages` | Liệt kê / thêm gói dịch vụ |
| PUT / DELETE | `/api/admin/packages/:id` | Sửa / xóa gói dịch vụ |
| GET | `/api/admin/bookings` | Xem toàn bộ đơn đặt |
| GET | `/api/admin/stats` | Đếm tổng bàn / các trạng thái / tổng đơn |
| POST | `/api/admin/login` | Kiểm tra mã PIN quản trị |
| GET | `/api/tables`, `/api/packages` | Dữ liệu công khai cho trang khách |
| POST | `/api/bookings` | Khách đặt bàn, lưu MongoDB (công khai) |
| PUT | `/api/staff/checkin/:id` | Nhân viên nhận bàn |
| PUT | `/api/staff/release/:id` | Nhân viên trả bàn |
| PUT | `/api/bookings/:id/cancel` | Hủy đơn đang chờ |

Không dùng MongoDB collection `users`. Tên thuộc tính trong collection `tables` như `seatID`, `seatName`, `floor`, `position` được giữ tương thích với `data/seats.json` và giao diện đang có.

### Sprint 3 — Giao diện

- `admin.html`, `css/admin.css`, `js/admin.js`: trang Admin gồm Tổng quan / Quản lý bàn / Gói dịch vụ / Danh sách đặt bàn.
- Sơ đồ tầng 1, tầng 2 theo bố cục trang khách; cùng quy ước màu **xanh = trống, cam = chờ, đỏ = đang sử dụng**.
- Form thêm/sửa/xóa bàn, thêm/sửa/xóa gói giá, tra cứu đơn và thao tác nhận/trả/hủy đơn.
- `js/seats.js`: tự gọi API nếu backend đã chạy; cập nhật danh sách bàn và gói giá. Chế độ Live Server cũ vẫn có fallback xem trước.
- `js/staff.js`: trang nhân viên lấy đơn thật từ API thay cho 3 dòng dữ liệu mẫu.

### Sprint 4 — Kiểm thử / lưu ý

- Có tiến trình quét mỗi phút và tự hủy đơn waiting khi quá giờ hẹn 30 phút.
- Đã kiểm tra cú pháp JavaScript qua `npm run check`. Chưa có kiểm thử tích hợp với MongoDB trong môi trường tạo file này; bạn nên thử một lượt: đặt bàn → chờ → check-in → trả bàn → bàn trống.
- API `/api/admin/*`, `/api/staff/*` và hủy đơn từ phía quán yêu cầu header `x-admin-pin`; API danh sách bàn/gói giá và đặt bàn mới vẫn công khai. Backend mặc định chỉ lắng nghe `127.0.0.1`. Trước khi triển khai, đặt PIN mạnh và cấu hình triển khai an toàn (HTTPS, giới hạn truy cập và chống thử PIN liên tục).

## Cấu trúc mới

```text
booking-time-and-coffee-main/
├─ admin.html            # Giao diện quản trị (mới)
├─ index.html            # Giao diện khách (giữ bố cục cũ)
├─ staff.html            # Giao diện nhân viên (dữ liệu API)
├─ server.js             # CSDL MongoDB + REST API (mới)
├─ package.json          # Lệnh chạy + thư viện (mới)
├─ .env.example          # Ví dụ cấu hình MongoDB (mới)
├─ css/
│  ├─ admin.css          # Giao diện Admin (mới)
│  ├─ seats.css
│  └─ staff.css
├─ js/
│  ├─ admin.js           # Giao diện + API Admin (mới)
│  ├─ seats.js
│  └─ staff.js           # Nhân viên kết nối API (mới)
└─ data/                 # Dữ liệu mẫu nguyên bản
```
