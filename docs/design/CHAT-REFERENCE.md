# Giao diện chat theo ảnh tham chiếu

Đã chuyển màn hình chính sang bố cục bốn vùng với lavender, rail tối, tin gửi tím và hai panel thông tin/media + thành viên. Giữ theme sáng, tối, theo hệ thống và toàn bộ CSS ứng dụng bằng Tailwind. Font Manrope Variable 5.3.0 được đóng gói cùng app theo OFL.

Chọn **Xem bản mẫu** để xem hội thoại, ảnh và âm thanh minh họa. Preview không gọi API lưu nháp hoặc gửi tin thật. **Về dữ liệu ứng dụng** trở lại SQLite hiện có. Nút **Khám phá với dữ liệu mẫu** giữ chức năng nạp fixture G1 vào SQLite như trước.

Tìm hội thoại, lọc Messenger/Zalo, tìm tin đã tải, lưu nháp bằng nút hoặc Ctrl+Enter, đóng/mở panel, accordion media và hộp xem ảnh đã được triển khai. Chức năng nghe gọi và gửi media thật chờ tích hợp connector.

Các file ui/classes.ts và ui/styles.ts từ lần chuyển đổi CSS tự động đã được thay bằng utilities trực tiếp trong TSX. Báo cáo tailwind-summary.json và script verify-tailwind.mjs chỉ mô tả lần chuyển đổi giao diện trước, không dùng để chứng minh giao diện mới.
