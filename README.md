# UDN Match — App Web Di động Hẹn hò & Kết bạn Sinh viên Đại học Đà Nẵng

Ứng dụng web **ưu tiên điện thoại (Mobile-first)** được xây dựng trên **React 19 + Vite + TypeScript** kết hợp thư viện thành phần giao diện **AffectUI** (`https://github.com/flohoeller/affectui.git`) và backend Node.js lưu trữ dữ liệu cục bộ.

## Thành phần AffectUI đã cài đặt & sử dụng (`src/components/ui/`)
- `SegmentedControl` (chuyển chế độ `Tất cả / Hẹn hò / Tìm bạn`, kiểu `Thẻ / Lưới`, danh mục Kèo ĐHĐN)
- `Dialog` & `AlertDialog` (tự động chuyển thành bottom sheet trên điện thoại cho Onboarding, Bộ lọc, Chi tiết hồ sơ, Tín hiệu đặc biệt, Match Celebration, Hẹn gặp Đà Nẵng, Tạo kèo)
- `Button`, `IconButton`, `Badge`, `Avatar`, `Card`
- `TextField`, `TextArea`, `Select`, `TagInput`, `Switch`
- `NotificationStack`, `ReactionBar`, `ThinkingLoader`, `EmptyState`, `TipsPanel`, `NumberTicker`
- Đồng bộ hệ thống token thương hiệu `--aui-*` hỗ trợ cả **Chế độ sáng & Chế độ tối (Dark Mode)**.

## Cách chạy ứng dụng

```bash
cd "e:\Tran Vu Huy\udn-match"
npm install
npm run build
npm start
```

Mở trình duyệt (trên điện thoại hoặc máy tính) tại: `http://127.0.0.1:3456`
