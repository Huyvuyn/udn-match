# Hướng dẫn triển khai thật (Production) cho UDN Match

**UDN Match** đã được chuẩn hóa để chạy trực tiếp cho sinh viên 8 trường Đại học Đà Nẵng mà không cần cài thêm database server bên ngoài (sử dụng **SQLite WAL** tích hợp sẵn trong Node.js ≥ 22.5, lưu ảnh đại diện trong database, gửi **OTP email thật**, chat & match **2 chiều thời gian thực qua SSE**, bảo mật rate-limit và xóa tài khoản vĩnh viễn).

---

## 1. Chuẩn bị dịch vụ gửi Email OTP thật (Bắt buộc trước khi công khai)

> **Lưu ý cực kỳ quan trọng cho Render Free:** Gói Render Free **chặn cổng SMTP (25, 465, 587)**, chỉ mở **HTTPS (cổng 443)**. Vì vậy trên Render Free hãy dùng **Brevo API** (miễn phí 300 mail/ngày, không cần mua tên miền riêng) hoặc **Resend API** (nếu có tên miền riêng). Gmail SMTP (`465/587`) chỉ chạy được trên máy cá nhân, VPS hoặc Render gói trả phí.

Chọn **1 trong 3 cách miễn phí** sau:
1. **Brevo API (khuyên dùng nhất cho Render Free — 300 mail/ngày miễn phí, không cần mua tên miền):**
   - Đăng ký tại `https://brevo.com` bằng chính Gmail của bạn → xác nhận địa chỉ người gửi (`Senders`) bằng Gmail đó → tạo API Key (`SMTP & API → API Keys`).
   - Khai báo biến môi trường: `BREVO_API_KEY=xkeysib-...` và `MAIL_FROM="UDN Match <email-cua-ban@gmail.com>"`.
2. **Resend API (100 mail/ngày miễn phí — cần tên miền riêng):**
   - Tạo API Key tại `https://resend.com` → khai báo `RESEND_API_KEY=re_...` và `MAIL_FROM="UDN Match <no-reply@ten-mien-cua-ban.vn>"`.
3. **Gmail App Password (SMTP trực tiếp — dùng trên VPS / máy cá nhân / gói trả phí):**
   - Bật xác minh 2 bước trên Gmail → tạo **App Password** 16 ký tự.
   - Khai báo: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER=...`, `SMTP_PASS=...`, `MAIL_FROM="UDN Match <email@gmail.com>"`.

> **Lưu ý an toàn:** Khi `NODE_ENV=production`, máy chủ **tự động cấm hiển thị `devOtp` trên màn hình** (nếu chưa cấu hình mail sẽ trả lỗi `503` thay vì lộ mã OTP).

---

## 2. Triển khai nhanh bằng Render (1 click với `render.yaml`)

1. Đẩy thư mục `udn-match` lên GitHub.
2. Vào **Render → New → Blueprint** và chọn repo (Render tự đọc file `render.yaml`, tự build `Dockerfile`, tự gắn ổ đĩa bền vững `/data` 2GB ở Singapore).
3. Nhập `RESEND_API_KEY` (hoặc `BREVO_API_KEY` / `SMTP_*`) và `MAIL_FROM` trong phần Environment Variables.
4. Truy cập `https://<ten-app>.onrender.com/api/health` → thấy `{"ok":true,"mode":"production","db":"sqlite-wal"}` là hoàn tất!

---

## 3. Triển khai trên VPS / Docker (Ubuntu, DigitalOcean, Vultr, Vietnix...)

```bash
# 1. Build image
docker build -t udnmatch .

# 2. Chạy container với ổ đĩa bền vững lưu SQLite + ảnh đại diện
docker run -d \
  --name udnmatch \
  --restart unless-stopped \
  -p 3456:3456 \
  -v udnmatch_data:/data \
  -e NODE_ENV=production \
  -e ENABLE_DEMO_PROFILES=false \
  -e ALLOW_DEV_OTP=false \
  -e RESEND_API_KEY=re_xxxxxxxx \
  -e MAIL_FROM="UDN Match <no-reply@udnmatch.vn>" \
  udnmatch
```

Sau đó trỏ Nginx / Caddy (tự động cấp SSL HTTPS Let's Encrypt) về `http://127.0.0.1:3456`. Nhớ bật `proxy_buffering off` cho đường dẫn `/api/events` để SSE hoạt động tức thì:

```nginx
location /api/events {
  proxy_pass http://127.0.0.1:3456;
  proxy_http_version 1.1;
  proxy_set_header Connection "";
  proxy_buffering off;
  proxy_cache off;
}
```
