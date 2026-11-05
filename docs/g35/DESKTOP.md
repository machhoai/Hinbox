# Tích hợp desktop G3.5 — 05/11/2026

**Kết quả mới hơn của cùng ngày:** đã giải ID qua API Zalo, đưa bản lịch sử iPhone vào inbox chính và qua lượt sync tự động mới; người dùng xác nhận đúng tin/người/nhóm. Xem [báo cáo hiện tại](IDENTITY.md). Các kết luận ID chưa giải/kho riêng dưới đây là lịch sử trước bước này.

## Sửa luồng theo góp ý tiếp theo cùng ngày

- Đã bỏ nút sync listener trùng chức năng, các nút preview/nhập/tiếp tục bản tải và cửa vào kho nghiên cứu khỏi màn hình tài khoản thông thường. Chỉ giữ một nút **Đồng bộ tin nhắn**, hướng dẫn xác nhận trên điện thoại và nút hủy khi đang chạy. Số liệu kỹ thuật còn ở native diagnostics, không đẩy sang người dùng.
- Luồng mới nhận sync controls trên chính WebSocket của connector đang hoạt động, gọi API pullMobile bằng context của phiên hiện tại. Không login bằng worker thứ hai và không gọi stop/start listener để chuyển phiên. Kết thúc/lỗi/hủy chỉ tháo observer đồng bộ, không dừng tài khoản.
- Native tự chạy chuẩn bị/đối chiếu/nhập sau tải. Importer dùng kết nối SQLite WAL riêng và Vault chỉ tạo khóa media batch mới, tránh giữ mutex của actor nhận tin. Mở kết nối importer không chạy migration/startup repair hoặc đổi trạng thái các tin đang gửi.
- Lượt live iPhone do người dùng xác nhận: tải 22.451.284 byte, Zalo vẫn connected sau tải và sau nhập lại. Tệp có 124.124 dòng nguồn. Đã phát hiện và sửa lỗi proof phình trên 1.000 anchors sau lần nhập trước: writer giới hạn proof ở 64 anchors độc lập, giữ tối thiểu hai anchors đúng; native vẫn xác minh lại từng anchor. Sau sửa, dùng lại tệp đã tải để nhập, không yêu cầu quét/xác nhận điện thoại lại. Lượt này chưa phải một lượt khởi tạo→nhập tự động trơn tru sau bản sửa giới hạn; cần đối chiếu lượt tiếp theo.
- Khảo sát thêm metadata/global ID và public Zalo Web chưa cho ánh xạ tin cậy với phần lớn ID trong bản điện thoại. Vì thế **mục tiêu hiển thị toàn bộ trong chat chính vẫn chưa đạt**. Khi còn dữ liệu chưa đưa được vào inbox, giao diện báo **Chưa đồng bộ đầy đủ tin nhắn từ điện thoại**, không báo hoàn tất toàn bộ.

Kiểm tra sau bản sửa: `pnpm check`, `pnpm g35:check`, 38 Rust library tests qua; có ca WAL writer live xen giữa các lô importer và ca không reset outbox đang gửi. Smoke native xác nhận màn hình chỉ một nút sync, không có nút nhập riêng hay bộ đếm kỹ thuật. [Evidence lượt sửa](phone-flow-fix-evidence.json). Đây là bằng chứng sửa kết nối/UX, chưa phải bằng chứng toàn bộ lịch sử đã vào inbox.

Các đoạn dưới ghi lại lượt triển khai trước; cửa kho riêng và các bước preview thủ công không còn là luồng sản phẩm chấp nhận.

## Phạm vi hiện tại

Người dùng cho phép tạo hội thoại mới khi không trùng, xác nhận yêu cầu đồng bộ trên điện thoại và cho phép thay kho SQLite hỏng bằng bản phục hồi đã kiểm tra. Bản gốc/sidecar được giữ riêng; không đưa dữ liệu riêng vào Git.

Kho gốc có header 525 trang nhưng tệp chỉ còn 254 trang. Bản phục hồi có 404 tin/62 hội thoại; 77 metadata mồ côi được cách ly, không xóa khỏi vùng phục hồi. Đã dựng lại FTS và kiểm tra SQLite/khóa ngoại. Sau mở app, sửa thiếu thiết lập retention mặc định mà không xóa tin.

## Luồng đã triển khai

- Tài khoản Zalo → Đồng bộ từ điện thoại: worker riêng dùng phiên app đã bảo vệ; yêu cầu xác nhận trên điện thoại, tải/kiểm tra/staging, đọc và preview.
- Lỗi `transfer_error` sát/sau descriptor không tự kết luận thất bại: chờ descriptor trong khoảng ngắn và vẫn kiểm tra tải/checksum. Lỗi thật/hủy/hết hạn dừng luồng.
- Preview tách tin đã khớp, tin đã có và kho chưa ghép. Chỉ import vào inbox khi có ít nhất hai message anchors chính xác và tài khoản đúng. Không suy danh tính từ tên.
- Kho chỉ đọc schema 8 giữ hội thoại chưa ghép; ID nội bộ chỉ phân biệt trong kho, không dùng cho reply/gửi. API chỉ trả nội dung/metadata an toàn và phân trang; URL/descriptor vẫn bảo vệ trong DPAPI. Dòng hết hạn/không giải được giữ dấu vết không hiển thị lại nội dung hết hạn.
- Nhập theo transaction 100 dòng/checkpoint; hủy giữa lô, tiếp tục bản đã tải và nhập lại không tăng trùng. SQLite được sao lưu nhất quán bằng VACUUM INTO trước khi nhập. Không sửa preview/thứ tự/unread hoặc phát notification từ lịch sử.

## Bộ dữ liệu máy hiện tại

Điện thoại cung cấp 22.451.028 byte, 393 nguồn hội thoại (307 cá nhân, 86 nhóm), 124.122 dòng. Bộ chuẩn bị có 57 anchors, ba nhóm khớp, 3.755 tin trong phần inbox; còn 120.367 bản ghi lưu kho riêng. Thực nhập: **3.697 tin mới, 57 tin đã có và một tin đã thu hồi được bỏ qua**; không tạo hội thoại inbox mới. Preview ban đầu tính tin thu hồi vào eligible; đã sửa preview để thống nhất điều kiện loại trừ với importer.

Kiểm chứng native: kho trước nhập có 483 tin, sau nhập 4.180 tin; kho riêng có 120.367 bản ghi/393 nguồn hội thoại. Nhập lại giữ nguyên các số này. 62 hội thoại, title/preview/updated_at/unread có hash đối chiếu không đổi; quick_check `ok`, khóa ngoại 0 lỗi. Không đưa hash hoặc định danh tài khoản thật vào báo cáo.

Đã mở kho bằng giao diện native: trang đầu 50 hội thoại, 100 tin/trang và có trang tiếp; Escape đóng hộp thoại; không có nút gửi trong kho, API không lộ ID nguồn/URL/descriptor. Nội dung mẫu chưa được người dùng đối chiếu lại với điện thoại; không coi kiểm tra UI thay nghiệm thu nội dung.

Khởi động lại bản native schema 8 vẫn có 4.180 tin và 120.367 bản ghi trong kho; SQLite/khóa ngoại và trạng thái inbox không đổi. Preview sau khởi động lại: eligible 0, duplicates 3.754, excluded 1 (đã thu hồi). Số duplicates sau nhập gồm cả các tin vừa thêm, không phải số duplicates ở lần nhập đầu.

Phạm vi kiểm chứng luồng thật: yêu cầu điện thoại/tải mới chạy qua worker riêng dùng phiên được bảo vệ; sau đó đã kiểm tra native resume/preview/apply/reader. Chưa nghiệm thu toàn bộ lượt mới từ nút khởi tạo desktop tới xác nhận điện thoại trong một lần liên tục. Bộ kiểm tra hiện tại: `pnpm check`, `pnpm g35:check` và 37 Rust library tests qua. Kiểm tra format toàn repo trước đó còn các tệp có sẵn ngoài thay đổi này; không coi nó đã qua hoặc sửa đè các chỉnh sửa giao diện đang diễn ra.

Không cộng số liệu này với lượt máy nhà 04/11: đó là kho app/bản tải khác. Không suy ra mọi tin trên điện thoại đã được provider xuất, hoặc đã có byte media.

## Khoảng thiếu trước khi nghiệm thu toàn bộ

- ID điện thoại chưa nối được chắc chắn với ID web cho phần lớn hội thoại/cá nhân và sender. Đã khảo sát metadata bạn bè/nhóm, profile và TLV; chưa có ánh xạ đủ bằng chứng. `getrecentv2` không giải được các ID ngắn đã thử.
- Chưa thể tạo hội thoại gửi/nhận mới mà bảo đảm không trùng; kho chỉ đọc không thay điều kiện này.
- Media còn descriptor/tham chiếu; không khẳng định tải/mở đủ ảnh/video/audio/file cũ. Reply/reaction và tên người gửi chưa đầy đủ.
- Luồng đang dùng runtime/reader nghiên cứu được pin và Python tại `.g35`; chưa đóng gói phát hành. Cần nghiệm thu thêm từ chối/hết hạn/đầy đĩa thực tế và đối chiếu nội dung với app chính chủ.

**G3.5 chưa đạt mục tiêu đồng bộ toàn bộ tin nhắn sử dụng đầy đủ trong inbox.** Tiến bộ hiện tại là luồng tải desktop, import phần đã xác minh và đọc phần chưa ghép mà không làm sai inbox.
