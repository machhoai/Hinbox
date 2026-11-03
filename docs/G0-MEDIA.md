# G0 mở rộng — media

Cập nhật 03/11/2026. Đã kiểm chứng một phần bằng tài khoản thật; **chưa nghiệm thu toàn bộ media**. Nghe/gọi để sau theo yêu cầu người dùng. Chưa bắt đầu UI Tauri/G1.

## Phạm vi và kết quả

Người dùng cho phép bộ mẫu tự tạo gồm PNG, TXT, PDF, MP4 H.264/AAC hai giây, âm thanh M4A/AAC hai giây tại ba đích đã đối chiếu trong terminal. Zalo nhóm bị loại khỏi phép thử theo yêu cầu; không gửi media vào nhóm Zalo. Không tự gửi lại khi kết quả chưa rõ.

| Đường kết nối | Gửi mẫu | Tải lại mẫu đã gửi | Nhận từ người khác và tải xuống |
|---|---|---|---|
| Messenger cá nhân mã hóa | API chấp nhận đủ 5; người dùng xác nhận mở/phát đúng | Đủ 5 từ archive sau restart, giải mã thành công; SHA-256 khớp nguyên bản | Ảnh đạt; tệp/video/tin thoại chưa đủ mẫu |
| Messenger nhóm thường | API chấp nhận đủ 5; người dùng xác nhận mở/phát đúng | Đủ 5; TXT/PDF/audio khớp SHA-256; ảnh/video được nền tảng xử lý lại | Ảnh, video, tệp đạt; tin thoại chưa có mẫu |
| Zalo cá nhân | API chấp nhận đủ 5; người dùng xác nhận 4 loại đầu; ảnh gửi bổ sung chưa có xác nhận riêng | TXT/PDF/video/audio khớp SHA-256; ảnh chưa hoàn tất tải lại | Một tệp đạt; ảnh/video/tin thoại chưa đủ mẫu |
| Zalo nhóm | Không thử gửi theo yêu cầu | Chưa thử | Chưa thử trong đợt media này |

“Tải lại mẫu” bao gồm self echo hoặc archive, không tính là nhận từ người khác. Có ảnh cũ trong lịch sử nhưng không sử dụng chúng để nhận định mẫu mới đã đạt.

Đã tải 16 bản tệp local: 10 bản ảnh/video/audio được FFmpeg giải mã toàn bộ không lỗi; các bản còn lại là tệp TXT/PDF hoặc container ZIP. Không đọc nội dung tệp cá nhân để đưa vào báo cáo. Tệp người khác gửi không có hash gốc để đối chiếu thì chỉ kết luận tải được và ghi SHA-256 của bản nhận, không khẳng định giống nguyên bản.

## Các vấn đề tìm được

1. Lượt PNG Zalo đầu chưa có `imageMetadataGetter`, probe báo kết quả chưa rõ. Đọc mã upstream xác định thiếu bộ lấy kích thước ảnh. Đã bổ sung reader dành riêng PNG mẫu, xin phép thử lại một ảnh và nhận API accepted lúc 09:27 ngày 03/11/2026 (Asia/Saigon). Không gửi lại TXT/PDF/video/audio.
2. Bộ chặn URL ban đầu thiếu CDN thực tế: tệp dùng `dlfl.vn`, ảnh dùng `zdn.vn`. Chỉ bổ sung các miền quan sát từ upload/echo xác thực. Kiểm tra HTTPS, port, credential và miền ở từng redirect; không ghi URL chứa token vào bằng chứng. Tải TXT/PDF/video/audio Zalo thành công sau sửa. Bản ảnh mới không xuất hiện trong batch lịch sử trả về sau restart; không kết luận ảnh đã tải đạt. Cần kiểm chứng lại khi có mẫu mới thuận tiện.
3. Nhóm Messenger xử lý lại ảnh/video, nên hash khác mẫu dù vẫn giải mã được. Không coi mọi thay đổi hash ảnh/video là lỗi truyền.
4. Thêm sổ đánh dấu lần thử trên đĩa `.g0/media/attempts`, ngăn vô tình gửi lặp sau restart. Upload của thư viện có thể retry ở tầng HTTP; probe không phát lại lệnh gửi sau accepted/unknown.

## Công cụ và bằng chứng

- `pnpm g0:media-fixtures`: tạo bộ mẫu không chứa dữ liệu cá nhân, cần FFmpeg cài sẵn. Không cần tạo lại để chạy report.
- `pnpm g0:media-report`: tạo [bằng chứng media](g0/media-evidence.json). Gate vẫn chưa đạt đầy đủ vì thiếu chiều nhận và xác nhận ảnh Zalo.
- `pnpm g0:media-verify`: kiểm tra định dạng và giải mã local, ghi [kết quả kiểm tra tệp](g0/media-validation.json).
- [Xác nhận và phạm vi](g0/media-attestations.json) chỉ dùng nhãn và alias; không chứa tên người, cookie hoặc PIN.
- Probe: `media-send <alias> image|file|document|video|audio`, `media-download <alias> <message>`; lookup/threads như [G0](G0.md). Lệnh gửi chỉ dành cho operator sau khi có phạm vi được phép; không có gửi tự động khi khởi động.
- Cookie/khóa vẫn lưu DPAPI. URL và khóa media chỉ ở bộ nhớ; binary nhận được nằm trong `.g0/media/received` đã gitignore. Đây là dữ liệu thử local dạng không mã hóa, chưa phải kho lưu trữ sản phẩm. Xóa/giữ dữ liệu theo nhu cầu người dùng; probe không tự xóa.
- Messenger tải media mã hóa qua `DownloadFB`; archive giải mã payload trước khi lấy transport. Không cần Matrix server.
- Bảy bài Go và mười hai bài Node kiểm tra connector/harness, gồm chống URL ngoài CDN, giới hạn tải, giữ bytes và chặn lần thử lặp. Các bài local không thay thế kiểm chứng trên tài khoản thật.

## Chưa kết luận

Chiều nhận còn thiếu theo bảng; người dùng cho biết nhờ thêm người thử Zalo bất tiện nên dừng yêu cầu phối hợp ở đây. Album, GIF/sticker gửi, kích thước lớn, tiến độ/hủy tải, media URL hết hạn, retry/dedup bền vững và media sau mất mạng chưa thử. Tin thoại mẫu hai giây chưa chứng minh chức năng ghi âm từ microphone của ứng dụng. Cuộc gọi và quản trị hội thoại không thuộc đợt này.

Probe là harness G0, không phải UI media của app. Hai probe đã dừng sau phép thử. Kết luận đủ để tiếp tục thiết kế đường media, chưa đủ để cam kết tương đương toàn bộ tính năng nền tảng.
