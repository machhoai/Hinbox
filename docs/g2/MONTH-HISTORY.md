# Lịch sử Messenger một tháng và media cuộn tiếp — 05/11/2026

Yêu cầu: sau đăng nhập/khôi phục PIN, tự tải lịch sử trong một tháng gần nhất; Thông tin chat không hiện số lượng media, cuộn để tải thêm.

## Triển khai

- Sau khôi phục secure storage thành công, hoặc khôi phục lại phiên đã có thiết bị lịch sử, lượt catch-up đầu phân trang về mốc `now.AddDate(0,-1,0)`. Không còn giới hạn 20 tin và 50 hội thoại cho lượt này. Áp dụng với các hội thoại connector đã khám phá, gồm web và mã hóa.
- Secure history yêu cầu 100 mục/trang, đi theo cursor do máy chủ trả về, cập nhật epoch/checkpoint từng trang. Dừng khi chạm mốc, hết trang hoặc cursor không tiến; lỗi trả trạng thái một phần. Web history dùng timestamp/message ID của đúng hội thoại để lấy trang trước.
- Khi chạy native đã gặp ảnh lịch sử có descriptor 125.057 byte do thumbnail nhúng, vượt giới hạn 65.536 byte. Đã tạo descriptor tải riêng chỉ chứa integral transport/khóa, MIME và kích thước, bỏ thumbnail nhúng; giữ nguyên dữ liệu gốc. Test kiểm tra descriptor dưới giới hạn, khóa tải không đổi và nguồn không bị sửa.
- Công việc chạy nền, đồng bộ lịch sử được tuần tự hóa; thao tác gửi vẫn được native cấp khi nhận trạng thái tải nền. Mỗi request có timeout, cả lượt có giới hạn 30 phút; mất kết nối/lỗi giữ trạng thái một phần để lượt catch-up sau tiếp tục qua dữ liệu đã dedup. Không tự thử PIN lại, không log PIN.
- Thông tin chat bỏ số lượng và dòng giới hạn 100 tin gần nhất. Mỗi loại có truy vấn riêng vào kho local, 100 **tin có media đúng loại** mỗi trang, cursor theo thời gian/ID và đúng hội thoại. Không quét từng trang tin chữ ở UI, không tính tổng media.
- Chỉ tải mục được mở, cuộn gần cuối thì lấy trang tiếp; gộp theo ID tránh lặp, giữ thứ tự mới nhất trước và vị trí cuộn. Tự lấp khung khi trang quá ngắn; có loading/retry. Ảnh/video/âm thanh/sticker giữ grid, tệp giữ list. Tải ảnh/media đang chờ qua hàng tải sẵn có; làm mới thumbnail sau tải. Có cửa sổ xem media trực tiếp, kể cả tin gốc chưa nằm trong timeline đang mở.

## Kiểm chứng và giới hạn

Go tests/build đạt, gồm kiểm tra cursor secure history lặp/tiến/sai/mốc tháng/hết trang, cursor web đúng hội thoại và chạy web nhiều trang đến mốc tháng. Rust kiểm tra truy vấn media bỏ qua tin chữ, cursor/scope hội thoại và loại không hợp lệ. UI kiểm tra tải tiếp, dedup, bỏ số lượng và retry.

`pnpm check` đạt (98 UI cùng G0/G2/G3), 59 Rust tests và Clippy đạt. Sau phần bổ sung cửa sổ xem media, đã chạy lại build/ESLint và hai test thư viện (gồm mở preview); Go tests/build được chạy lại sau kiểm tra cursor web đứng yên. Đã thay binary connector dùng bởi `pnpm desktop`, đối chiếu hash trùng bản build.

Chưa đối chiếu live đủ một tháng trên tài khoản người dùng sau bản sửa. Không khẳng định đủ tin nếu Meta không cung cấp lịch sử/khóa, hội thoại chưa được khám phá hoặc lượt tải chưa hoàn tất. Cuộn media lấy thêm từ kho đã đồng bộ, không tự khôi phục khóa hay bỏ giới hạn lịch sử của máy chủ.

Bản cuối đã được nạp vào connector, phiên lịch sử đã lưu tự khởi động lượt `history_background_loading` (không yêu cầu nhập lại PIN). Sau bản tách thumbnail, chưa thấy lỗi từ chối rich frame mới trong khoảng theo dõi; chưa nhận trạng thái kết thúc cả lượt. Diagnostics chỉ lưu trạng thái/số hàng lịch sử, không lưu nội dung hay định danh. Không coi số hàng replay là số tin mới.
