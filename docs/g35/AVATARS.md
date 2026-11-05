# Avatar hội thoại và người gửi — 05/11/2026

Đã triển khai avatar thật cho Zalo và Messenger: danh sách hội thoại, tiêu đề, thông tin hội thoại và người gửi ở cuối cụm tin. Cache theo tài khoản + loại đối tượng + ID nguồn. Không ghép bằng tên; nhóm không dùng ảnh nhóm thay ảnh tác giả. Thiếu sender ID trong nhóm giữ fallback. Lịch sử iPhone đã ánh xạ dùng chính ID đã nhập, không quét toàn bộ lịch sử để tải ảnh.

## Luồng và cache

- React chỉ yêu cầu ảnh khi đi vào vùng nhìn, gộp yêu cầu sender, ngừng theo dõi khi unmount/ra ngoài màn hình. Kích thước cố định, `object-cover`, chữ viết tắt khi thiếu/lỗi, badge đúng nền tảng. Bản xem mẫu vẫn ngoại tuyến. Kiểm tra cache đã hoàn thành tối thiểu một phút/lần, trạng thái đang tải hai giây/lần.
- Native `get_avatar` nhận conversation/message ID cục bộ, phân giải danh tính từ SQLite, trả profile/file UUID và trạng thái. Schema 9 thêm `avatar_cache`, giữ dữ liệu lịch sử/draft/unread. Logout giữ cache local theo chính sách dữ liệu hiện có; connector ngắt không tải mới.
- Actor mỗi nền tảng giới hạn bốn lượt tải. Request có UUID riêng; phản hồi của tài khoản khác, request cũ hoặc metadata đã bị thay thế không ghi đè ảnh mới. Mở lại app phục hồi queue dang dở. URL/cookie không xuống frontend hoặc evidence; UI đọc qua protocol `uim` của Tauri.
- Zalo dùng `getUserInfo`/`getGroupInfo` theo ID; ưu tiên avatar nhỏ, fallback ảnh đầy đủ. Sự kiện ảnh nhóm làm mất hiệu lực cache. Không thấy metadata/không còn quyền truy cập nhóm thì dùng fallback.
- Messenger dùng ảnh contact/thread từ schema `messagix` đã pin, tách thread web và JID E2EE. Làm mới contact qua `GetContactsFullTask`, nhóm web qua `FetchAdditionalThreadData`; E2EE có nhánh đọc profile-picture khi URL cũ lỗi. Metadata contact/thread cập nhật làm mất hiệu lực cache. Không dùng personal thread có cùng số JID để tìm ảnh nhóm.
- Metadata ảnh đang xem được kiểm tra lại sau một giờ; lỗi tạm thời thử lại sau tối thiểu năm phút, giữ ảnh cũ. Khi provider xác nhận ảnh bị gỡ, kết quả clear bỏ liên kết ảnh cũ. Lỗi render có fallback và yêu cầu refresh giới hạn.
- HTTPS, kiểm tra host/redirect theo nền tảng, giới hạn 2 MiB/ảnh và timeout; Rust chỉ nhận PNG/JPEG/WebP/GIF. SVG/HTML không được phục vụ như avatar. Kho media G3 giữ chính sách dung lượng/dọn hiện có; dọn cache có thể tải lại.

## Kiểm chứng

- Backup nhất quán trước migration 8 → 9. Không mất message ID/conversation ID cũ, quick_check `ok`, khóa ngoại không lỗi.
- Native: tám mẫu mở ảnh thành công qua protocol cục bộ, gồm conversation/sender × cá nhân/nhóm × Zalo/Messenger. Nhóm lịch sử không trả ảnh dùng fallback, không gán ảnh đối tượng khác.
- Restart: 29/29 file cache giữ nguyên lúc khởi động, cả hai tài khoản tự kết nối. Đã xem ảnh chụp native sáng/tối, badge/fallback và bố cục. Ảnh chụp/dữ liệu định danh chỉ nằm trong thư mục ignored.
- `pnpm check`: 72 UI, 12 G0, 16 G2, 15 G3 đạt. Avatar có test gộp sender, chỉ tải khi nhìn thấy, đổi danh tính không hiện nhầm ảnh và lỗi ảnh có fallback. Tổng UI gồm cả các thay đổi đang được bổ sung đồng thời trong workspace.
- Rust 50 tests, Clippy nghiêm ngặt, Go tests/build đạt. Có test namespace/tên trùng/JID, giới hạn tải, response cũ/sai tài khoản, migration/cache/persistence/dọn cache, lỗi tạm giữ ảnh và gỡ ảnh. `pnpm g35:check`: 17 Node, 13 Python đạt.

Không gửi tin thử hoặc đổi avatar trên tài khoản thật. [Evidence đã lọc](avatar-evidence.json).

## Giới hạn nghiệm thu

Chưa thử thay/gỡ ảnh thật hoặc chờ URL thật hết hạn trên từng nền tảng; đã có contract/fixture và cơ chế refresh, không ghi thành xác nhận live. Listener Zalo đang dùng không có sự kiện đổi avatar cá nhân, nên dùng lần đọc định kỳ. Khi thiếu ảnh/thiếu quyền xem, dùng chữ viết tắt; chưa tái tạo ảnh nhóm ghép tự động nếu provider không cung cấp ảnh nhóm.

Mục avatar đã triển khai và có bằng chứng native hai nền tảng; không dùng kết quả này để đánh dấu toàn bộ G3.5 hoàn tất. Media/định dạng lịch sử và độ đầy đủ của bản xuất iPhone vẫn theo báo cáo G3.5.
