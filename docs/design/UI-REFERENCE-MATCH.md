# Hoàn thiện UI theo ảnh trong UI idea

Tham chiếu: `designs/UI idea/image.png` (1383×984). Dùng skill ui-ux-pro-max, truy vấn minimalism/clean workspace và stack html-tailwind cho overflow, phân cấp chữ và khoảng cách. Kết quả Liquid Glass/Spatial UI không phù hợp ứng dụng nhắn tin Windows; giữ bố cục của ảnh, chỉ dùng bề mặt sáng/tối và lavender.

- Danh sách và chat chung một panel bo 28 px; rail tối 92 px, sidebar 280 px với khe 8 px. Giữ cửa sổ không viền và scrollbar đã tùy biến.
- Thanh tìm kiếm ở trên danh sách, avatar 56 px, nhãn nền tảng vẫn được hiển thị. Thêm ghim/bỏ ghim có nhãn truy cập, lưu trên máy; thứ tự được ghim xếp trước. Không đổi dữ liệu hoặc thiết lập của provider.
- Tin nhắn gọn theo độ dài, tên tác giả trong bubble, avatar ở cuối chuỗi mẫu liên tiếp. Ô soạn gọn và vẫn lưu nháp bằng nút hoặc Ctrl+Enter.
- Panel nội dung chia sẻ và thành viên tăng cỡ chữ. Nút đóng thông tin và thu gọn/hiện thành viên hoạt động. Ở cửa sổ hẹp, thông tin mở dạng panel phủ.
- Bản xem mẫu có chín hội thoại tổng hợp, avatar người cách điệu và ảnh phòng họp bằng SVG cục bộ. Không cắt ảnh người thật từ ảnh tham chiếu, không tải ảnh/font từ mạng khi chạy app. Âm thanh mẫu vẫn là tone 2 giây, không phải tin thoại thật.

Kiểm tra: 10 test UI/contract; headless Edge ở 1383×984 và 960×640, cả hai theme, ghim, thu gọn thành viên, tìm tin, hộp xem ảnh, phát/dừng âm thanh, vị trí composer và overflow. Xem `matched-verification.json` cho phạm vi tự động; build Tauri kiểm tra riêng. Những kiểm tra này không xác nhận kết nối Messenger/Zalo.

