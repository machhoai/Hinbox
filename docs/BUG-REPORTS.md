# Sổ ghi nhận lỗi Hinbox

Tệp này tập hợp các lỗi phát hiện khi dùng thử để xử lý trong một đợt sửa lỗi.

## Lỗi 01 — Vị trí cuộn của danh sách tin nhắn bị giữ khi chuyển sang nhóm

**Ngày ghi nhận** 08/12/2026

**Trạng thái** Chờ xử lý

### Các bước tái hiện

1. Mở **Tất cả tin nhắn**.
2. Cuộn danh sách hội thoại xuống dưới.
3. Chuyển sang một nhóm hội thoại từ thanh điều hướng.

### Kết quả thực tế

Danh sách của nhóm giữ vị trí cuộn từ **Tất cả tin nhắn**. Khi mở nhóm, danh sách vẫn nằm ở đoạn giữa hoặc phía dưới tương ứng với vị trí cuộn trước đó.

### Kết quả mong đợi

Khi chuyển sang nhóm, đưa hội thoại đang mở vào vùng nhìn nếu hội thoại đó thuộc nhóm. Nếu nhóm không chứa hội thoại đang mở, cuộn về đầu danh sách nhóm.

## Lỗi 02 — Ảnh nền hội thoại bị làm mờ phía sau tin nhắn

**Ngày ghi nhận** 08/12/2026

**Trạng thái** Chờ xử lý

### Các bước tái hiện

1. Mở một hội thoại đã đặt ảnh nền.
2. Quan sát ảnh nền phía sau các tin nhắn.

### Kết quả thực tế

Hệ thống làm mờ ảnh nền để tin nhắn dễ đọc hơn, khiến ảnh nền trông kém rõ.

### Kết quả mong đợi

Bỏ hiệu ứng làm mờ tự động để ảnh nền hiển thị rõ như ảnh gốc.

## Lỗi 03 — Trạng thái đã đọc từ điện thoại đồng bộ không nhất quán

**Ngày ghi nhận** 09/12/2026

**Trạng thái** Chờ xử lý

### Các bước tái hiện

1. Khi Hinbox đang chạy, nhận tin mới trong một hội thoại và để hội thoại ở trạng thái chưa đọc trên Hinbox.
2. Mở và đọc tin trên ứng dụng điện thoại bằng cùng tài khoản. Kiểm tra trạng thái hội thoại trong danh sách Hinbox.
3. Lặp lại với một tin mới khác. Lần này, đọc và trả lời tin ngay trên điện thoại, rồi kiểm tra Hinbox sau khi tin trả lời xuất hiện trong khung chat.

### Kết quả thực tế

Sau khi đọc tin trên điện thoại, Hinbox có lúc cập nhật trạng thái đã đọc và có lúc vẫn báo chưa đọc.

### Kết quả mong đợi

- Khi nhận được trạng thái đã đọc từ điện thoại, Hinbox cập nhật dấu chưa đọc và số tin chưa đọc trong danh sách hội thoại.
- Nếu Hinbox nhận được tin trả lời do chính tài khoản đang đăng nhập gửi từ thiết bị khác và đó là tin mới nhất của hội thoại, coi các tin đến trước tin trả lời là đã đọc, kể cả khi sự kiện đã đọc chưa đồng bộ về. Tin đến sau thời điểm trả lời vẫn có thể được đánh dấu chưa đọc.

## Lỗi 04 — Reaction vào tin nhắn của tôi thiếu dấu chưa đọc và bản xem trước

**Ngày ghi nhận** 09/12/2026

**Trạng thái** Chờ xử lý

### Các bước tái hiện

1. Để một hội thoại có tin nhắn do mình gửi ở trạng thái đã đọc.
2. Khi người khác thả biểu cảm vào tin nhắn đó, kiểm tra dòng hội thoại trong danh sách Hinbox.

### Kết quả thực tế

Hội thoại vẫn ở trạng thái đã đọc. Bản xem trước trong danh sách hội thoại không hiển thị tương tác vừa nhận.

### Kết quả mong đợi

Khi người khác thả biểu cảm vào tin nhắn của mình, Hinbox đánh dấu hội thoại là chưa đọc và hiển thị người đã tương tác cùng biểu cảm trong bản xem trước. Ví dụ, bản xem trước có thể ghi “An đã thả ❤️ vào tin nhắn của bạn”.
