# Sửa đồng bộ khi chạy pnpm desktop — 05/11/2026

Người dùng báo bấm đồng bộ Zalo bị giữ ở “Đang chuẩn bị đồng bộ…” và iPhone không có yêu cầu. Connector dùng `resolve('.g35/runs', run)` theo thư mục làm việc của tiến trình; khi `cargo run` chạy từ `src-tauri`, vị trí này khác thư mục job do Rust tạo ở gốc dự án. Việc lưu khóa/tiến độ thất bại trước bước gọi pullMobile, cả file báo lỗi cũng sai chỗ nên Rust chờ tới timeout dài.

Đã sửa:

- `connectors/zalo/paths.mjs` phân giải thư mục job từ vị trí module, kiểm tra UUID; áp dụng cho tiến độ, lỗi, khóa đồng bộ và ánh xạ danh tính. Worker được khởi chạy với cwd gốc dự án, kể cả bản `pnpm desktop`.
- Tách `requesting_phone` và `waiting_phone`. Chỉ yêu cầu người dùng xác nhận khi API gửi yêu cầu đã trả thành công; không ghi đè trạng thái đang tải nếu thông báo dữ liệu đến trước ACK. Chuẩn bị/gửi yêu cầu có giới hạn 60 giây, lỗi được giải thích là chưa gửi được yêu cầu thay vì đổ cho việc chưa xác nhận trên iPhone.
- Giữ nguyên listener/phiên Zalo đang dùng; không mở phiên đăng nhập phụ và không gửi tin chat để thử.

Kiểm chứng thật trên bản `pnpm desktop`: người dùng đã nhận yêu cầu và xác nhận trên iPhone. Native tải **22.455.076 byte**, ánh xạ, nhập và báo **complete**, `errorCode=null`, xử lý **124.143 bản ghi**. Số xử lý không phải số tin mới; importer vẫn đối soát/dedup theo hợp đồng G3.5. [Evidence](sync-cwd-evidence.json).

Kiểm thử hồi quy khởi chạy Node với cwd `src-tauri` và ghi tiến độ vào đúng job ở gốc dự án đã đạt. `pnpm check` đạt: 85 UI, 12 G0, 16 G2, 18 G3; `pnpm g35:check` đạt: 18 Node, 13 Python. Rust có kiểm thử phân biệt timeout lúc chuẩn bị/gửi với timeout chờ điện thoại; Clippy nghiêm ngặt đạt.

## Avatar còn thiếu

Đã bổ sung URL dự phòng (`avt` → `fullAvt`), metadata `unchanged_profiles`, nâng đường dẫn HTTP cũ lên HTTPS trên host Zalo được phép, giới hạn chờ từng URL và phân loại nguyên nhân thất bại. Schema 11 giữ nguyên ảnh cache và thử lại các kết quả âm cũ một lần. DTO chỉ trả mã lý do và file UUID; tooltip không đưa URL hay lỗi gốc lên giao diện. Messenger worker cũng trả lý do đã lọc.

Chẩn đoán ngay trong tiến trình native đang chạy xác nhận có nhóm Zalo không trả URL ảnh (`no_photo`) và có phản hồi ảnh Messenger bị bộ đọc từ chối (`invalid_image`). Đây là hai trường hợp khác nhau; không coi tất cả là nhóm không có ảnh. Ảnh không được provider cung cấp/không tải được vẫn dùng chữ viết tắt, ảnh cache hợp lệ vẫn giữ, tải lại có giới hạn. Chưa tái tạo ảnh nhóm ghép tự động khi API không có URL nhóm. Báo cáo không cam kết mọi avatar đều đã hiển thị.

Số liệu chẩn đoán chỉ gồm số lượng/loại/trạng thái/lý do, không có tên, ID liên hệ, nội dung hoặc URL thật. Tệp job/khóa và dữ liệu kiểm tra vẫn nằm ngoài Git.
