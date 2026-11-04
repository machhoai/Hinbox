# UnifiedInbox

Ứng dụng desktop gom hội thoại cá nhân Messenger và Zalo vào một hộp thư chung. Một giao diện đọc, tìm kiếm và trả lời tin; hội thoại có tin mới được đưa lên đầu. Khi mở một hội thoại, app cung cấp các thao tác riêng của nền tảng đó theo khả năng kết nối đã kiểm chứng.

**Trạng thái ngày 04/11/2026: G1 đạt cổng kỹ thuật; G2 đạt cổng cơ bản có ngoại lệ; G3 đạt cổng media cơ bản và có bổ sung chờ đối chiếu live; G3.5 đã lập kế hoạch, chưa triển khai.** Hai adapter đã tích hợp; gửi/nhận thật Messenger cá nhân/nhóm và Zalo cá nhân, history, paging, outbox, draft/unread, notification và reconnect đã có code. Ba ca gửi được người dùng xác nhận. Đã xác minh tự nhận bù mã hóa sau ngắt 317 giây và banner/click Windows; gửi nhóm Zalo bỏ qua theo yêu cầu, không coi đã nghiệm thu. Chưa có installer. Xem [G2](docs/G2.md).

- [Kế hoạch dự án](docs/PLAN.md): mô tả, kiến trúc, công nghệ, giai đoạn, ước lượng và nghiệm thu.
- [Danh sách chức năng](docs/FEATURES.md): phạm vi theo nền tảng và ma trận kiểm chứng.
- [G1 và cách chạy desktop](docs/G1.md): kiến trúc đã triển khai, kiểm thử và giới hạn.
- [G2 đã qua cổng cơ bản](docs/G2.md): hai adapter, bằng chứng kiểm tra và các giới hạn.
- [G3 qua cổng cơ bản theo khả năng](docs/G3.md): media, album, ghi âm, reply/reaction/sửa/thu hồi/sticker; [biên bản/giới hạn](docs/g3/ACCEPTANCE.md), [bằng chứng](docs/g3/evidence.json).
- [G3.5 — Đồng bộ lịch sử Zalo từ điện thoại](docs/G3.5.md): kiểm chứng trước tích hợp, ánh xạ ID/import/dedup; chưa có triển khai hoặc nghiệm thu live.
- [Tiến độ](docs/STATUS.md): tình trạng thực tế, mốc và cách cập nhật.
- [Báo cáo và hướng dẫn G0](docs/G0.md): kết quả thật, nguồn khóa phiên bản, cách chạy và kịch bản còn thiếu.

Mục tiêu là đầy đủ chức năng nhắn tin của từng nền tảng; chưa có cam kết tương đương 100% ứng dụng chính chủ. Mọi khoảng thiếu phải được ghi nhận, không tự loại khỏi yêu cầu. Bản thử cơ bản và bản đạt đầy đủ yêu cầu là hai mốc khác nhau.

G3 bổ sung: menu chuột phải, nhiều cảm xúc Zalo (chờ đối chiếu live), tự nạp trang khi cuộn đầu, gom cụm theo sender, read receipt/prefetch và mặc định lưu media không tự dọn. Lịch sử Zalo đầy đủ chưa có; hướng mobile sync được giao G3.5.

G3 đã có bộ năm loại media được xác nhận ở Messenger cá nhân/nhóm và Zalo cá nhân. Chạy `pnpm g3:check` để kiểm tra offline; kết quả đó không thay nghiệm thu live. Nghe/gọi không thuộc G3; không gửi thử vào nhóm Zalo.

Tài liệu dùng tuần tương đối từ ngày bắt đầu triển khai, không phải lịch đặt sẵn. Dự án đã quản lý bằng Git. Các phép thử gửi live chỉ thực hiện khi người dùng chỉ định đích và nội dung; app không tự trả lời.

Kiểm chứng media 03/11/2026: xem [G0-MEDIA](docs/G0-MEDIA.md); đã thử gửi/tải media thật, còn thiếu một số chiều nhận. Nghe/gọi để sau.

Chạy desktop: `pnpm install --frozen-lockfile --ignore-scripts`, sau đó `pnpm desktop`. Chạy kiểm tra G1: `powershell -ExecutionPolicy Bypass -File scripts/g1/check.ps1`. Xem yêu cầu môi trường trong G1.md.
