## UnifiedInbox

Một không gian nhắn tin chung cho Messenger và Zalo. Nội dung mẫu phải được ghi rõ. Chỉ hiển thị tài khoản đã kết nối khi connector xác nhận.

## Màu và bề mặt

Bố cục tràn cửa sổ, không khung viền trang trí; navigation rail tối, bề mặt lavender nhẹ và panel sáng. Danh sách và phần chat dùng surface; hai panel bên phải dùng surface-raised và selected. Bề mặt phân tách bằng khoảng cách và màu nền, không lặp blur trên từng tin. Tin nhận màu lavender nhạt, tin gửi nền message-self với chữ trắng ở cả hai theme. Theme tối đổi toàn bộ bề mặt và màu chữ.

## Chữ và bố cục

Manrope Variable được đóng gói tại máy, gồm tiếng Việt; fallback Segoe UI và system-ui. Không tải font từ mạng. Tin nhắn 14 px, tên hội thoại 13 px, metadata 10–11 px.

Bốn vùng: rail điều hướng, danh sách hội thoại, khung chat, thông tin hội thoại. Cửa sổ hẹp chuyển thông tin thành panel phủ, mở bằng nút trên header. Các vùng lịch sử, danh sách và thông tin cuộn riêng; ô soạn luôn ở cuối khung chat.

## Thành phần

Avatar, ActionButton, GlassPanel, ThemeSwitcher, ConversationRow và MessageBubble dùng cùng mã React với ứng dụng. Tailwind utilities đặt trực tiếp trong component; tokens.json là nguồn màu, kiểu chữ và theme. Lựa chọn theme được lưu trên máy, hỗ trợ theo hệ thống và reduced motion.

## Tương tác và nội dung

Tìm và lọc hội thoại, tìm trong phần lịch sử đã tải, đóng/mở thông tin, xem ảnh lớn, phát âm thanh minh họa và lưu nháp. Preview có dữ liệu tổng hợp riêng, nháp preview chỉ ở bộ nhớ; ảnh SVG và âm thanh tone được tạo cục bộ. Không dùng ảnh cá nhân giả hay logo từ ảnh tham chiếu. Nút gọi, ghi âm, đính kèm và gửi tin thật bị vô hiệu cho tới khi connector được tích hợp.

Giữ logo ứng dụng gốc. Icon chức năng dùng Ionicons 8.1.0, chỉ biến thể filled mặc định; Lucide chỉ dành cho outline nếu có yêu cầu riêng, giao diện hiện tại không dùng outline. Không suy ra online, danh sách thành viên hoặc tổng media của tài khoản từ dữ liệu chưa đồng bộ.


## Cửa sổ và thanh cuộn

Thanh tiêu đề tích hợp giao diện thay viền hệ điều hành; hỗ trợ kéo, thu nhỏ, phóng to/khôi phục và đóng. Scrollbar mảnh 10px với tay bo tròn, track trong suốt, màu semantic theo theme; forced colors giữ điều khiển dễ phân biệt.


## Bố cục theo ảnh UI idea

Rail tối 92 px; danh sách và chat dùng chung một bề mặt bo 28 px, không có đường chia dọc. Tìm kiếm đặt trên đầu danh sách. Sidebar 280 px gồm media trên nền sáng và thành viên trên nền lavender; có thể đóng panel hoặc thu gọn danh sách. Giữ thanh tiêu đề native tùy biến 28 px và scrollbar bo tròn.

Timeline dùng avatar 56 px, tin nhận lavender nhạt, tin gửi tím với chữ trắng. Một chuỗi tin cùng tác giả chỉ đặt avatar ở cuối cụm. Ảnh và âm thanh minh họa có thể mở/phát tại chỗ, không đi qua provider. Ghim hội thoại là tùy chọn giao diện cục bộ, không đồng bộ lên Messenger/Zalo.


## Bộ lọc nền tảng

Tất cả, Messenger và Zalo nằm ngay dưới ô tìm kiếm trong danh sách hội thoại. Sidebar chỉ điều hướng Tin nhắn/Hệ thống. Nút Tất cả dùng Ionicons apps filled; logo hai nền tảng là SVG tải từ Wikimedia Commons, giữ màu gốc và đóng gói cục bộ. Bộ lọc dùng aria-pressed, kết hợp tìm kiếm và chọn hội thoại thuộc kết quả đang hiển thị. Khi không có kết quả, cung cấp Xóa bộ lọc. Ghi nhận nguồn và giấy phép trong src/assets/platforms/README.md và third-party-notices.txt của bản build.
