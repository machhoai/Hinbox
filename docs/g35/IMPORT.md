# G3.5 — Gộp lịch sử vào hội thoại đang có, 04/11/2026

**Báo cáo lịch sử của lượt máy nhà.** Kết quả mới ngày 05/11 đã giải chuyển ID bằng API Zalo và đưa 124.130 bản ghi/393 hội thoại của bản iPhone nhận được vào inbox chính, gồm cả hội thoại mới khi ID không trùng. Xem [trạng thái hiện tại](IDENTITY.md).

## Yêu cầu áp dụng

Người dùng xác nhận trong chat: gộp đúng hội thoại đã có, **không tạo hội thoại mới**, không thêm lại tin đã có. Không yêu cầu người dùng tự đối chiếu 90 người gửi. Hội thoại không có bằng chứng ID đủ chắc được giữ ngoài import; không ghép theo tên.

## Đối soát và kết quả

- Dữ liệu app trên máy có 57 tin Zalo làm nguồn tham chiếu; 54 tin khớp `GlbMsgId`/source ID, thời gian và loại hội thoại với bản điện thoại. Text trong điểm đối soát phải khớp nguyên văn. Mỗi ánh xạ cần ít nhất hai ID tin khác nhau, không có xung đột giữa các hội thoại.
- Khớp được **3 nhóm đã tồn tại**. Chuẩn bị 35.150 dòng có ID bền vững; bỏ ngoài **88.913 dòng chưa ánh xạ hội thoại**, **29 dòng không có ID nguồn bền vững**. [Mapping](mapping-2026-11-04.json).
- Importer Rust kiểm tra lại các điểm đối soát trong DB hiện tại, đúng tài khoản Zalo và đúng conversation ID; chỉ `INSERT messages/attachments`, không tạo/sửa `conversations`.
- Nhập **35.096 tin mới**, bỏ qua **54 tin đã có**. Nhập lặp thêm **0 tin**. Toàn kho: **219 → 35.315 tin**, **56 → 56 hội thoại**. Tin cũ, title/preview/updated_at/unread giữ nguyên; mọi tin mới nhập có `local_read=1`, không phát notification và không cập nhật cursor nền tảng. [Import](import-2026-11-04.json), [nhập lặp](import-repeat-2026-11-04.json), [kiểm tra](import-validation-2026-11-04.json).
- Đã chạy trước trên bản sao dữ liệu thật, chủ động dừng giữa chừng rồi tiếp tục từ checkpoint; sau đó chạy trên kho thật. Có backup SQLite nhất quán trước import ở `.g35/import-before/`, chỉ ở máy này.

Sau import đã kiểm chứng, kho thật từng được quan sát rỗng/schema 6. Người dùng xác nhận không yêu cầu reset và yêu cầu phục hồi. Đã giữ snapshot trạng thái đó, phục hồi DB thử đã kiểm chứng cùng mọi tệp DPAPI mà DB tham chiếu, chạy lại kiểm tra và nhập lặp +0. [Phục hồi](restore-2026-11-04.json). Chưa xác định nguyên nhân reset; không quy kết cho chat giao diện. Sau phục hồi mở bản desktop schema 7, cửa sổ phản hồi và DB vẫn 35.315 tin/56 hội thoại. Đây chưa phải nghiệm thu mọi thao tác UI mobile sync.

## Sender và nội dung

BinNet là các record TLV big-endian `[u32 tag][u32 length][bytes]`, không phải protobuf. Reader kiểm tra ranh giới/kích thước/số field. Đã đọc cấu trúc cả 124.092 dòng. Text `MsgType=0` có 25 điểm đối soát nguyên văn; ảnh `3/4` có 25 điểm theo ID/time/type và file `22` có hai điểm. Voice/video là phân loại từ định dạng payload/descriptor, chưa nghiệm thu phát lại. [Decode](decode-2026-11-04.json).

Sender không có ID dài đáng tin cậy giữ `mobile:<ID gốc>` trong phạm vi tài khoản/hội thoại của app. Không dùng tên để nối hai danh tính. Label chỉ tái sử dụng nếu lấy từ chính tin đã khớp ID; còn lại hiển thị người gửi chưa có tên. Chiều tự gửi dựa vào UID trong descriptor đồng bộ đã gắn với public key/tài khoản tạo yêu cầu. Chưa coi mapping sender sang ID remote đầy đủ đã đạt.

Text giữ nguyên Unicode. Đã sửa lỗi PowerShell console encoding trong helper DPAPI; có regression test tiếng Việt, dấu ngoặc kép Unicode, emoji và ký tự phân cách. Các control message đặc biệt, TTL, ID 0/không ổn định và payload không hiểu không được diễn giải thành nội dung đã hỗ trợ.

## Media và tương tác

- BinNet block 6 chứa URL (field 48), thumbnail (49), params (46). URL phải HTTPS và đúng host đã cho phép; không truy cập đường dẫn local từ điện thoại, không tự mở file.
- Kho sau nhập có **26.088 attachment descriptor**, không có byte media được phục hồi trong lượt này. 12 mẫu URL đã thử đều không tải được; không suy ra mọi URL khác đều hết hạn. [Media samples](media-2026-11-04.json).
- Descriptor được DPAPI riêng, hỗ trợ cả tệp cũ từng attachment và container nhiều descriptor theo lô để tránh hàng chục nghìn lần ghi kho. DB chỉ giữ tham chiếu; trạng thái pending chưa có nghĩa tải thành công.
- Không tạo dữ liệu reply/reaction/read receipt remote từ field chưa xác minh. Tin có recall patch đã đến được bỏ qua, tin hiện có không bị ghi đè bởi bản lịch sử cũ. Ngữ cảnh thao tác remote không được chế tạo từ ID local.

## Bền vững và kiểm tra

Schema 7 thêm `mobile_import_jobs` theo account + dataset, gắn hash nội dung plan và offset. Mỗi lô 100 dòng cùng checkpoint là một transaction; unique `(conversation_id,source_id)` xử lý import lặp và tin live xen kẽ. Đổi plan giữa một job bị từ chối. Lỗi lô hoàn tác SQL và các container descriptor vừa ghi; crash sau các lô đã commit có thể tiếp tục. Orphan metadata bảo vệ có thể còn sau crash trước commit, không phải media hợp lệ bị xóa.

5 kiểm thử Rust mới: gộp/idempotency/inbox, xung đột ID/tài khoản, rollback sau ghi descriptor, recall/URL lạ, restart sau 100 dòng với tin live xen kẽ. 5 Node G3.5 và 7 Python G3.5 qua; 33 Rust toàn bộ qua, Clippy warnings denied qua. Hồi quy JS/UI/build qua với các thay đổi giao diện đồng thời trong workspace (53 UI, 14 G2, 12 G0, 13 G3 tại lượt chạy này).

## Chạy bằng công cụ phát triển

```powershell
pnpm g35:prepare
.g35/venv/Scripts/python scripts/g35/app_reference.py <run-id>
.g35/venv/Scripts/python scripts/g35/build_plan.py <run-id>
cargo build --locked --manifest-path src-tauri/Cargo.toml --bin mobile-import
src-tauri/target/debug/mobile-import.exe preview <app-data-dir> <import-plan.dpapi>
src-tauri/target/debug/mobile-import.exe apply <app-data-dir> <import-plan.dpapi>
```

Preview chỉ đọc DB. Apply có migrations, do đó lưu backup nhất quán và dùng phiên bản app tương thích schema 7. Không đưa run folder/plan/backup/cookie/URL/tên/nội dung thật vào Git. Evidence chỉ có aggregate. Các script `restore_verified.py` và `backup_import.py` là công cụ phục hồi của lượt này, không chạy mặc định hoặc tự khôi phục đè kho đang có tin.

## Cổng còn lại

**Cập nhật 05/11:** đoạn dưới là kết luận lượt máy nhà 04/11. Luồng desktop/kho chỉ đọc và yêu cầu cho phép tạo mới khi không trùng đã được cập nhật trong [báo cáo desktop](DESKTOP.md); số liệu hai máy/bản tải không cộng dồn. Cổng toàn bộ vẫn chưa đạt.

Importer đã được kiểm chứng trên phần có ánh xạ và đáp ứng quy tắc không tạo hội thoại/không nhân đôi. **Chưa nghiệm thu toàn bộ G3.5**: 88.913 dòng chưa khớp hội thoại vẫn ngoài import; cá nhân chưa có điểm đối soát, sender remote/reply/reaction/media bytes chưa đầy đủ, lỗi `transfer_error` của luồng điện thoại còn nghiên cứu. Khởi tạo mobile sync/preview/hủy trong UI desktop và đóng gói reader/runtime chưa triển khai; nút sync listener từ thay đổi UI khác không thay cho luồng mobile sync này.
