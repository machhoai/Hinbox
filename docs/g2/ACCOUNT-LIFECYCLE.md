# Tự kết nối và trình duyệt đăng nhập — 05/11/2026

Supervisor nhận biết phiên đã lưu ngay khi khởi động. Mất mạng hoặc worker dừng bất thường sẽ được thử lại liên tục với khoảng chờ tăng dần, tối đa 64 giây giữa các lượt. Lỗi hết phiên, checkpoint/xác minh tài khoản, thiếu cookie bắt buộc trên Messenger và lỗi từ chối credential rõ ràng của Zalo chuyển sang yêu cầu đăng nhập. Lỗi timeout/DNS/rate limit không xóa phiên. Phiên DPAPI không đọc được yêu cầu đăng nhập; chỉ thay phiên đó khi người dùng chủ động đăng nhập lại. Không xóa tài khoản, tin nhắn hoặc lịch sử khi phiên bị từ chối.

Người dùng chưa từng đăng nhập nhìn thấy lời nhắc và nút đăng nhập. App không tự bật cửa sổ browser/QR mỗi lần thử lại. Ngắt chủ động giữ nguyên cho tới khi người dùng kết nối lại hoặc mở lại app.

Messenger đọc HTTPS UserChoice/ProgID trong Windows, lấy executable đã đăng ký. Chrome, Edge, Brave, Vivaldi, Opera và các executable Chromium phổ biến dùng Playwright; Firefox dùng selenium-webdriver 4.34.0 (tương thích Node 22 hiện dùng), Selenium Manager quản lý driver. Hồ sơ browser riêng cho đăng nhập, không đọc hồ sơ browser cá nhân. Không thực thi chuỗi command từ registry. Nếu handler không hỗ trợ hoặc không mở được, app yêu cầu kiểm tra browser mặc định và thử lại. Không tự chọn Edge thay thế.

Kiểm chứng:

- `pnpm check`: lint/build, 64 UI, 12 G0, 16 G2 và 13 G3 đều đạt.
- Rust: 45 tests đạt. Kiểm thử mới bao gồm startup hai phiên, worker dừng bất thường, ngắt chủ động, tài khoản mới và phiên bị từ chối không được lặp lại. Ca worker recovery mới được chạy lại riêng và đạt.
- Go Messenger: toàn bộ tests đạt, bổ sung phân biệt lỗi credential với timeout/rate limit; đã build binary mới.
- Native Windows: sau mở lại app, cả Messenger/Zalo tự `connected` với phiên đã lưu; không gọi lệnh connect. Lần lượt dừng worker Zalo và Messenger để mô phỏng sự cố: từng kết nối tự khôi phục, cuối lượt cả hai vẫn `connected`. Trình duyệt mặc định thực tế là Chrome; đã resolve đúng và kiểm tra launch executable thành công.
- Firefox và các browser khác đã có nhánh xử lý và test nhận diện command, chưa có đối chiếu đăng nhập thật trên máy này. Không xóa phiên thật để giả lập hết phiên; ca đó dùng fixture offline.

Không gửi tin nhắn thử ra các hội thoại trong đợt kiểm tra này. Phần đóng gói runtime production vẫn thuộc công việc đóng gói của dự án.
