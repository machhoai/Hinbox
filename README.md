# UnifiedInbox

Ứng dụng desktop gom hội thoại cá nhân Messenger và Zalo vào một hộp thư chung. Một giao diện đọc, tìm kiếm và trả lời tin; hội thoại có tin mới được đưa lên đầu. Khi mở một hội thoại, app cung cấp các thao tác riêng của nền tảng đó theo khả năng kết nối đã kiểm chứng.

**Trạng thái ngày 03/11/2026: đã có nền tảng G1 chạy trên Windows.** Tauri/React một WebView, IPC có schema, SQLite/migration, kho phiên DPAPI và supervisor đã kiểm tra bằng sidecar ngoại tuyến. G2 đang triển khai: đã có luồng đăng nhập/nhận tin Zalo thật đầu tiên, vẫn giữ dữ liệu mẫu có nhãn; Messenger sản phẩm và gửi/outbox chưa tích hợp. Chưa có installer. G0 đã qua cổng nhắn tin cơ bản và kiểm chứng một phần media.

- [Kế hoạch dự án](docs/PLAN.md): mô tả, kiến trúc, công nghệ, giai đoạn, ước lượng và nghiệm thu.
- [Danh sách chức năng](docs/FEATURES.md): phạm vi theo nền tảng và ma trận kiểm chứng.
- [G1 và cách chạy desktop](docs/G1.md): kiến trúc đã triển khai, kiểm thử và giới hạn.
- [G2 đang triển khai](docs/G2.md): kết nối Zalo đầu tiên, kiểm chứng và phần còn lại.
- [Tiến độ](docs/STATUS.md): tình trạng thực tế, mốc và cách cập nhật.
- [Báo cáo và hướng dẫn G0](docs/G0.md): kết quả thật, nguồn khóa phiên bản, cách chạy và kịch bản còn thiếu.

Mục tiêu là đầy đủ chức năng nhắn tin của từng nền tảng; chưa có cam kết tương đương 100% ứng dụng chính chủ. Mọi khoảng thiếu phải được ghi nhận, không tự loại khỏi yêu cầu. Bản thử cơ bản và bản đạt đầy đủ yêu cầu là hai mốc khác nhau.

Tài liệu dùng tuần tương đối từ ngày bắt đầu triển khai, không phải lịch đặt sẵn. G0 đã cài thư viện và công cụ local; chưa khởi tạo Git, tạo tài khoản mới hoặc triển khai máy chủ. Công cụ chỉ gửi tin khi người dùng chỉ định qua lệnh send, không tự trả lời.

Kiểm chứng media 03/11/2026: xem [G0-MEDIA](docs/G0-MEDIA.md); đã thử gửi/tải media thật, còn thiếu một số chiều nhận. Nghe/gọi để sau.

Chạy desktop: `pnpm install --frozen-lockfile --ignore-scripts`, sau đó `pnpm desktop`. Chạy kiểm tra G1: `powershell -ExecutionPolicy Bypass -File scripts/g1/check.ps1`. Xem yêu cầu môi trường trong G1.md.
