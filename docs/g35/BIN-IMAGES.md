# Ảnh Zalo có đuôi .bin — 05/11/2026

Kiểm tra nội dung tệp ngay trong native app: 30 mẫu ảnh Zalo đã cache đều có MIME `image/jxl` (JPEG XL). Bộ phân loại trước đó chỉ coi PNG/JPEG/WebP/GIF là ảnh, vì vậy ảnh bị xếp thành file, dùng tên dự phòng `[Hình ảnh].bin` và không được tự tải như ảnh.

- Khi xem hội thoại, tự đưa tệp `.bin` đang chờ vào hàng tải media. PDF và file thông thường vẫn tải theo thao tác người dùng.
- Nhận diện bằng nội dung, không đổi đuôi mù. JPEG XL được giải mã cục bộ bằng `jxl-oxide`, xuất PNG để WebView hiển thị bằng cơ chế ảnh hiện có. Tên và MIME được cập nhật theo nội dung thực tế; file nhị phân không phải ảnh vẫn là file.
- Tải mới được chuyển đổi ngoài khóa database; avatar JPEG XL cũng đi qua bộ giải mã. Không gửi ảnh tới dịch vụ khác.
- Khi khởi động, sửa nền các ảnh `.bin` đã cache. Giữ nguyên bản gốc; cập nhật tham chiếu sang bản xem được, không nhập lại tin nhắn hay gửi tin ra ngoài. Tệp lỗi không tự tải lại vô hạn.
- Giải mã tuần tự, tối đa 32 triệu pixel/128 MiB dữ liệu giải mã, giới hạn cấp phát 256 MiB và tệp đầu ra 20 MiB theo giới hạn media hiện có. JPEG XL động hiện chỉ lấy khung đầu.

## Kiểm chứng

Fixture JPEG XL công khai có giấy phép/nguồn kèm trong `tests/g3/fixtures`, chỉ dùng trong test, không bundle làm dữ liệu mẫu của app. Kiểm tra giải mã PNG thật, tải tự động `.bin` qua hàng thao tác và sửa cache giữ nguyên byte gốc, không thêm tin; PDF không tự tải.

`pnpm check` đạt: 91 UI tests cùng các bộ G0/G2/G3 và build. Chạy lại cuối: toàn bộ 58 Rust tests và Clippy đạt, gồm bốn ca giải mã/cache/hàng tải/cache mất tệp. Các số lượng này bao gồm những thay đổi khác đang có trong workspace.

Native đã hoàn thành một lượt sửa nền với 32 tệp được chuyển đổi. Đây là số tệp sửa trong lượt chạy, không phải tổng số ảnh của tài khoản. Lượt khởi động kế tiếp không còn ảnh Zalo JPEG XL trong mẫu `.bin`, chỉ còn hai tệp âm thanh. Một lỗi còn lại là cache trỏ tới tệp không tồn tại: đã sửa để đưa attachment về chờ tải, giữ tin và descriptor tải; lượt native cuối hoàn tất với `failed:0`. Chưa có xác nhận trực quan của người dùng về ảnh sau bản sửa.

Dependency: [jxl-oxide](https://github.com/tirr-c/jxl-oxide), giấy phép MIT/Apache-2.0; fixture từ [libjxl/testdata](https://github.com/libjxl/testdata), giấy phép CC BY 4.0.
