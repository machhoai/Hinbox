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
