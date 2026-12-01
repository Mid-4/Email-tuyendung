# Email Tuyển Dụng By 4

App desktop (Electron) gửi mail mời phỏng vấn theo bộ phận qua Gmail công ty bằng 1 click.

- **Trái:** chọn bộ phận · nhập nhiều email ứng viên · chọn ngày + giờ phỏng vấn · nút Gửi.
- **Phải:** xem trước mail của bộ phận đang chọn (biến còn thiếu tô vàng) · tab **Sửa mẫu** để sửa/thêm/xoá bộ phận.
- Mỗi ứng viên nhận **1 thư riêng** (không thấy email người khác). Thư nằm trong mục *Đã gửi* của Gmail.
- Nhiều tài khoản gửi cùng lúc, chọn ở ô **Gửi từ**:
  - **Đăng nhập Google**: Gmail cá nhân + email công ty chạy trên Google Workspace (vd @kozmozstudio.com).
  - **Email khác (SMTP)**: email công ty ở Zoho, Microsoft 365/Outlook, Yahoo, mail hosting (cPanel...). Nhập email + mật khẩu, app tự nhận diện máy chủ và kiểm tra kết nối trước khi lưu. Thư gửi qua SMTP thường **không** tự lưu vào mục Đã gửi của hộp thư.
- App chỉ xin quyền **gửi mail** (`gmail.send`) — không đọc được hộp thư.

## Chạy

```bash
npm install
npm run dev          # chế độ dev
npm run dist:win     # build bộ cài vào release/ (không đăng lên GitHub)
npm run release      # phát hành bản mới cho nhân sự (xem bên dưới)
```

> Chạy từ terminal VSCode: phải `unset ELECTRON_RUN_AS_NODE` (Git Bash) hoặc `Remove-Item Env:ELECTRON_RUN_AS_NODE` (PowerShell) trước, không thì Electron không mở cửa sổ.

## Cài cho nhân sự & tự cập nhật

- Gửi nhân sự file **`Email-Tuyen-Dung-By-4-Setup-x.y.z.exe`** (tải ở [Releases](https://github.com/Mid-4/Email-tuyendung/releases/latest)).
  Bấm đúp là cài xong (không cần quyền admin), có shortcut trên Desktop/Start menu.
- Mỗi lần mở, app kiểm tra bản mới trên GitHub Releases → tải ngầm → hiện thanh tím
  **"Bản mới … đã sẵn sàng"**. Bấm **Khởi động lại & cập nhật**, hoặc cứ tắt app, lần mở sau đã là bản mới.
- Cài đặt, mẫu mail, tài khoản đã đăng nhập được giữ nguyên qua các lần cập nhật.

### Phát hành bản mới (Anh4)

Chuẩn bị 1 lần — tạo GitHub token:
1. <https://github.com/settings/personal-access-tokens/new> (Fine-grained token).
2. Expiration: tuỳ chọn (vd 1 năm) · Repository access: **Only select repositories → Mid-4/Email-tuyendung**.
3. Permissions → Repository permissions → **Contents: Read and write** → Generate token.
4. Tạo file `.gh-token` trong thư mục app, dán token vào (file đã được gitignore, không bị đẩy lên GitHub).

Mỗi lần update: commit code xong rồi chạy

```bash
npm run release            # 0.3.0 -> 0.3.1 (sửa nhỏ)
npm run release -- minor   # 0.3.1 -> 0.4.0 (tính năng mới)
npm run release -- retry   # lần trước lỗi lúc build/đăng: đăng lại đúng version hiện tại
```

Script tự tăng version → commit + tag + push → build bộ cài → đăng lên GitHub Releases.
> Chỉ `git push` code thì nhân sự **không** nhận được bản mới — phải chạy `npm run release`.


## Thiết lập Google (làm 1 lần, ~10 phút)

1. Vào <https://console.cloud.google.com/> → tạo project mới, vd `Email Tuyen Dung`.
2. **APIs & Services → Library** → tìm **Gmail API** → **Enable**.
3. **Google Auth Platform** (OAuth consent screen):
   - **Branding:** App name `Email Tuyển Dụng By 4`, email hỗ trợ.
   - **Audience:** chọn **External** → dùng được **cả mail công ty lẫn Gmail cá nhân**.
     (*Internal* chỉ nhận tài khoản cùng Workspace với project — Gmail cá nhân sẽ bị chặn.)
   - **Data Access → Add scopes:** thêm `.../auth/gmail.send`.
4. **Clients → Create client** → Application type: **Desktop app** → Create.
   - Nếu lỡ tạo loại **Web application**: mở client → **Authorized redirect URIs** → thêm đúng URI hiện trong
     app (**⚙ Cài đặt → Redirect URI**, mặc định `http://127.0.0.1:8765`) → Save. Không thêm sẽ bị lỗi `redirect_uri_mismatch`.
5. Copy **Client ID** và **Client Secret** → mở app → **⚙ Cài đặt** → dán vào → Lưu.
6. Bấm **Đăng nhập Gmail** → chọn tài khoản → Cho phép. Muốn thêm tài khoản thứ 2: ô **Gửi từ → + Thêm tài khoản khác**.

### Chế độ Testing hay Production (mục Audience)

| | Testing (mặc định) | Production (bấm **Publish app**) |
|---|---|---|
| Ai đăng nhập được | Chỉ email có trong **Test users** (tối đa 100) | Mọi tài khoản Google |
| Phiên đăng nhập | **Hết hạn sau 7 ngày**, phải đăng nhập lại | Không tự hết hạn |
| Màn hình cảnh báo | Có ("chưa xác minh") → bấm **Tiếp tục** | Có ("Google chưa xác minh ứng dụng") → **Nâng cao → Đi tới … (không an toàn)** |

Dùng nội bộ vài người: **Testing** + thêm từng email (công ty và cá nhân) vào **Test users** là đủ.
Không muốn đăng nhập lại mỗi tuần: **Publish app** (app chưa xác minh dùng được tối đa 100 người).

> Mail công ty (Google Workspace) bị báo "admin đã chặn ứng dụng": admin vào **Admin console → Security → API controls →
> Manage third-party app access** → thêm Client ID của app vào danh sách **Trusted**.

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

Cấu hình, mẫu mail, các tài khoản đã đăng nhập lưu ở `%APPDATA%/Email Tuyển Dụng By 4/settings.json`
(Client Secret + refresh token mã hoá bằng Windows DPAPI).

Giới hạn Gmail Workspace: ~2.000 thư/ngày/tài khoản.
