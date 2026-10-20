# Email Tuyển Dụng By 4

App desktop (Electron) gửi mail mời phỏng vấn theo bộ phận qua Gmail công ty bằng 1 click.

- **Trái:** chọn bộ phận · nhập nhiều email ứng viên · chọn ngày + giờ phỏng vấn · nút Gửi.
- **Phải:** xem trước mail của bộ phận đang chọn (biến còn thiếu tô vàng) · tab **Sửa mẫu** để sửa/thêm/xoá bộ phận.
- Mỗi ứng viên nhận **1 thư riêng** (không thấy email người khác). Thư nằm trong mục *Đã gửi* của Gmail.
- Đăng nhập Google 1 lần (lưu mã hoá trên máy), có nút **Đổi tài khoản / Đăng xuất**.
- App chỉ xin quyền **gửi mail** (`gmail.send`) — không đọc được hộp thư.

## Chạy

```bash
npm install
npm run dev          # chế độ dev
npm run dist:win     # đóng gói file .exe portable vào release/
```

> Chạy từ terminal VSCode: phải `unset ELECTRON_RUN_AS_NODE` (Git Bash) hoặc `Remove-Item Env:ELECTRON_RUN_AS_NODE` (PowerShell) trước, không thì Electron không mở cửa sổ.

## Thiết lập Google (làm 1 lần, ~10 phút)

Cần tài khoản admin hoặc thành viên Google Workspace của công ty.

1. Vào <https://console.cloud.google.com/> → tạo project mới, vd `Email Tuyen Dung`.
2. **APIs & Services → Library** → tìm **Gmail API** → **Enable**.
3. **Google Auth Platform** (OAuth consent screen):
   - **Branding:** App name `Email Tuyển Dụng By 4`, email hỗ trợ.
   - **Audience:** chọn **Internal** (chỉ tài khoản @công ty dùng được, không cần Google duyệt app).
   - **Data Access → Add scopes:** thêm `.../auth/gmail.send`.
4. **Clients → Create client** → Application type: **Desktop app** → Create.
5. Copy **Client ID** và **Client Secret** → mở app → **⚙ Cài đặt** → dán vào → Lưu.
6. Bấm **Đăng nhập Gmail** → trình duyệt mở ra → chọn tài khoản công ty → Cho phép.

> Nếu chọn *External* thay vì *Internal* (vd dùng Gmail cá nhân), phải thêm email vào **Test users**; phiên đăng nhập của app ở chế độ Testing sẽ hết hạn sau 7 ngày.

## Mẫu mail & biến

Các biến dùng được trong tiêu đề/nội dung (bấm chip trong tab Sửa mẫu để chèn):

| Biến | Lấy từ |
|---|---|
| `{{bo_phan}}` | Tên bộ phận |
| `{{ngay}}` / `{{thu}}` / `{{gio}}` | Ngày (dd/mm/yyyy) / Thứ / Giờ phỏng vấn |
| `{{email}}` | Email của từng ứng viên |
| `{{cong_ty}}` `{{nguoi_gui}}` `{{dia_chi}}` `{{hotline}}` | ⚙ Cài đặt |

App chặn gửi nếu mail còn biến chưa có giá trị.

## Dữ liệu

Cấu hình, mẫu mail, phiên đăng nhập lưu ở `%APPDATA%/Email Tuyển Dụng By 4/settings.json`
(Client Secret + refresh token mã hoá bằng Windows DPAPI).

Giới hạn Gmail Workspace: ~2.000 thư/ngày/tài khoản.
