# Icon chức năng

Giao diện hiện tại chỉ dùng Ionicons 8.1.0 dạng filled, import từ ionicons/icons. Không import các biến thể Outline hoặc Sharp. Lucide vẫn có trong dependencies để dùng khi có yêu cầu outline, nhưng không được dùng trong UI hiện tại.

src/icons/index.tsx cung cấp adapter React cho SVG chính thức trong package, giữ API size/className để các component dùng chung. Không tự viết lại path icon. Markup chỉ lấy từ thư viện đã cài, không nhận nội dung do người dùng hay provider cung cấp. Icon có aria-hidden, focusable=false; nhãn truy cập giữ ở button hoặc nội dung kế bên. Dùng currentColor để đổi theme và trạng thái; không tải CDN hoặc đăng ký web component.

Avatar, hình phòng họp và thumbnail là nội dung minh họa SVG, không phải icon chức năng; logo ứng dụng cũng là tài sản thương hiệu riêng.

Đã kiểm tra build, lint, 10 test UI/contract và preview Edge ở hai theme: 45 icon hiển thị, tất cả mang variant filled, không còn svg.lucide và không có page error. Không build lại executable đang chạy để tránh khóa file trong phiên tauri dev của người dùng.

Nguồn: https://ionic.io/ionicons/usage và https://github.com/ionic-team/ionicons (MIT). Bản license được giữ cùng component bundle của design system.
