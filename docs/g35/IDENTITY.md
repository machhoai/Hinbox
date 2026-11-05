# Lịch sử iPhone vào inbox chính — 05/11/2026

## Kết quả hiện tại

Đã giải quyết điểm chặn ID của lượt trước. Bản đồng bộ iPhone đang kiểm chứng có **124.131 dòng nguồn trong 393 hội thoại** (307 cá nhân, 86 nhóm). App đã đưa **124.130 bản ghi vào đúng hội thoại trong inbox chính**; một tin đã thu hồi có sẵn được giữ nguyên, không phục hồi lại nội dung. Không cần mở kho nghiên cứu để xem lịch sử.

Người dùng đã xác nhận trong lượt này: **đã thấy tin cũ, đúng người/nhóm**, sau khi kiểm tra một chat cá nhân và một nhóm. Đây là xác nhận mẫu thực tế, không coi là đã kiểm tra trực tiếp từng nội dung/định dạng.

## Cách xác minh danh tính

- Tìm thấy API chuyển ID mà Zalo Web dùng: GET `/api/znoise` trên service profile, payload mã hóa gồm `fids`/`gids`. Tham khảo trực tiếp [JavaScript công khai của Zalo Web](https://zalo-chat-static.zadn.vn/v1/lazy/1.c72c0957b455ab70b73c.js), hàm `getNoisedUids`; không dùng dịch vụ bên thứ ba và không gửi cookie ra ngoài Zalo.
- Trích inventory chỉ từ bản đồng bộ đã kiểm tra checksum/SQLite. Gọi bằng context phiên Zalo đang nhận tin. Xác minh ID của chính tài khoản trước, sau đó xác minh thứ tự mỗi batch bằng yêu cầu đảo ngược; response thiếu/0/không phải số/trùng đích không được dùng để dịch vị trí. Batch không đủ được kiểm tra riêng từng ID.
- Đã ánh xạ **788 người gửi/liên hệ, 86 nhóm**, không có ID thiếu trong tập này. Đối chiếu với các message anchors đã có; không ghép tên. Namespace `mobile:` từ lượt import trước không được dùng làm bằng chứng độc lập cho ID web.
- Lấy tên hồ sơ/nhóm theo ID đã xác minh. Zalo trả tên cho 781 hồ sơ và 81 nhóm trong lượt này; phần còn lại giữ ID đúng và dùng nhãn dự phòng, không suy tên từ nội dung hoặc người gửi. Không kết luận các hồ sơ thiếu tên đã bị xóa chỉ từ phản hồi rỗng.
- Importer v3 đọc map DPAPI cùng run, kiểm tra account/method/own ID, một-một, đích và chiều self của từng tin. Mở hội thoại bằng `(account, sourceId, kind)`; đích đã có được dùng lại, đích chưa có có UUID ổn định. Hai người trùng tên vẫn là hai hội thoại khác nhau.

## Tích hợp và luồng người dùng

**Đăng nhập → Đồng bộ tin nhắn → xác nhận trên iPhone → tự tải/ánh xạ/nhập → xem trong chat chính.** Không có bước preview/chọn bản/nhập riêng hoặc bộ đếm kỹ thuật trên màn hình tài khoản.

Nhận sync controls trên socket hiện tại; không tạo listener đăng nhập thứ hai. Tải lại cùng descriptor có giới hạn khi HTTP tạm thời chưa sẵn sàng hoặc lỗi mạng; không tự gửi yêu cầu đồng bộ khác, không retry URL sai/quyền bị từ chối/checksum sai. Có diagnostics đã lọc cho giai đoạn lỗi, không log URL/tin nhắn/khóa.

Native chuẩn bị inventory, yêu cầu mapping trong connector, lấy reference hiện tại rồi tạo plan. Preview và import dùng kết nối SQLite riêng để không giữ khóa actor live. Sao lưu nhất quán trước nhập; lô 100 tin/checkpoint, replay không trùng. Tin lịch sử được đọc local, không tạo notification; giữ unread trước nhập. Preview/thứ tự có thể cập nhật theo tin mới nhất thực có trong lịch sử. Dữ liệu import cũ thiếu sender hoặc placeholder được bổ sung khi đúng ID/thời gian, giữ nguyên sửa/thu hồi hiện có.

Sidebar tự nạp trang khi cuộn gần cuối. Tìm hội thoại tự đọc các trang còn lại, không chỉ tìm trong 200 mục đầu. Timeline vẫn phân trang và tự tải khi cuộn lên.

## Kiểm chứng

1. Trên bản sao nhất quán: nhập 120.368 tin mới; khớp 124.130/124.131 dòng, dòng còn lại đã thu hồi. Sai sender/chiều/thời gian/nội dung chưa sửa = 0; khóa hội thoại trùng = 0; unread cũ không đổi; SQLite `ok`, khóa ngoại 0 lỗi.
2. Trên app thật: cùng kết quả đối chiếu; kho có 124.569 tin tổng và 449 hội thoại tổng tại điểm kiểm tra, gồm dữ liệu hai nền tảng đã có trước. Không cộng 449 vào 393 để tính số hội thoại Zalo được nhập.
3. Lượt mới từ nút native, người dùng xác nhận iPhone: tải 22.453.220 byte → mapping → chuẩn bị → nhập → `complete`, không can thiệp nhập thủ công. Zalo vẫn `connected`. Lượt lặp thêm 0 tin, 124.130 duplicates, một tin thu hồi không nhập lại.
4. Smoke UI trên chat cá nhân và nhóm mới được tạo: tìm thấy ở inbox chính; 100 tin trang mới và 100 tin trang cũ, đầy đủ tên người gửi trong hai mẫu; không qua cửa kho nghiên cứu. Người dùng xác nhận đúng tin cũ/người/nhóm.

Kiểm tra sau khởi động lại phát hiện connector cũ có thể ghi đè caption đã phục hồi bằng placeholder generic khi replay hai bản ghi chưa hỗ trợ renderer. Đã chặn việc hạ nội dung/loại tin và ghi đè sender đã xác minh bằng chuỗi rỗng; import hoàn tất có thể bổ sung lại placeholder theo ID/thời gian mà không nhập trùng hoặc thay đổi sửa/thu hồi. Có kiểm thử hồi quy riêng cho hai hành vi này.

Kiểm tra hoàn tất: `pnpm check` qua (63 UI cùng hồi quy G0/G2/G3), `pnpm g35:check` qua (17 Node/13 Python), 43 Rust library tests qua. Bản native mới đã mở lại với hai tài khoản kết nối. Nhãn truy cập của ô nhập được giữ bằng `aria-label`, không cần đưa lại dòng trạng thái nháp đã được ẩn trong giao diện.

[Evidence tổng hợp](identity-evidence.json) không chứa tên, ID tài khoản, nội dung hoặc URL media thật. Các snapshot/backup/map/ảnh kiểm tra nằm trong vùng ignored và vẫn được giữ.

## Giới hạn còn lại

Đã đạt mục tiêu đưa toàn bộ **bản lịch sử iPhone vừa cung cấp** vào hội thoại chính theo ID đúng. Không suy ra mọi tin từng tồn tại trên iPhone đều được provider xuất: `is_full_transfer=0` trong descriptor và chưa có bộ đếm độc lập từ điện thoại.

Ảnh/video/audio/tệp có descriptor được đưa vào timeline và tải theo luồng media G3 khi xem; URL cũ có thể hết hạn. Một số nội dung riêng/sticker/mã hóa/system chưa có renderer hoặc byte đầy đủ. Dòng không có global message ID bền vững dùng ID local chỉ để đọc/dedup, không dùng làm đích reply/react/recall. Giữ placeholder an toàn cho TTL/control không giải được, không phục hồi nội dung hết hạn. Chưa nghiệm thu toàn bộ media/reply/reaction lịch sử; runtime Python/Node nghiên cứu chưa đóng gói phát hành.

Do đó cổng **lịch sử trong inbox/định danh** đã có bằng chứng live và xác nhận mẫu; không nâng toàn bộ G3.5 thành tương đương hoàn toàn app chính chủ khi các phần trên còn thiếu.
