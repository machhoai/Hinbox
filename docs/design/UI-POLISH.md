# Tinh chỉnh giao diện bằng UI/UX Pro Max

Giữ hướng lavender của ảnh tham chiếu; áp dụng bố cục tối giản, phân cấp chữ rõ và điều khiển có nhãn theo các truy vấn style/UX/html-tailwind của skill ui-ux-pro-max.

- Bỏ lớp khung đen, viền, bóng lớn và khoảng lề bên ngoài. Bố cục lấp đầy cửa sổ; rail tối, danh sách sáng và vùng chat tách bằng bề mặt.
- Tắt decorations trong Tauri. Thanh tiêu đề React cho phép kéo/nhấp đúp bằng data-tauri-drag-region; nút thu nhỏ, phóng to/khôi phục và đóng gọi API Tauri. Capability chỉ bổ sung bốn thao tác cửa sổ tương ứng.
- Scrollbar 10px, tay cuộn bo tròn tối thiểu 40px, track trong suốt, bỏ nút mũi tên. Màu theo control-border và brand, hỗ trợ theme và forced colors. Dùng Tailwind @apply cho base pseudo-elements; fallback chuẩn scrollbar-width/color trên engine khác.
- Tăng khoảng cách dòng hội thoại, chuẩn hóa avatar viết hoa, composer chữ 14px và bỏ resize handle. Không thêm dữ liệu hoặc trạng thái kết nối thật.

Đã kiểm tra headless Edge ở 1440×1000 và 960×640, hai theme, cuộn lịch sử, mở ảnh, âm thanh mẫu, tìm tin, panel thông tin và composer. Có thêm test cho các nút cửa sổ và xử lý lỗi native. Kết quả tự động trong polished-verification.json không thay thế kiểm tra desktop thực tế.

Tham chiếu API cửa sổ: https://tauri.app/learn/window-customization/
