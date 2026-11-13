# Kiểm tra hiệu năng — 10/11/2026

## Cập nhật triển khai — index attachment, 10/11/2026

Đã xử lý phần index của mục P1 đầu tiên bằng migration **13 → 14**: partial index `download_history_latest` trên `operations(target_id,created_at DESC,id DESC) WHERE operation='download'`. Hai đường đọc attachment giữ nguyên SQL/kết quả, nay dùng index cho cả lịch sử thành công/thất bại, không còn scan operations hoặc sort tạm trong lookup này. Chưa triển khai batch N+1 hoặc các tối ưu khác trong báo cáo.

Đã sao lưu hồ sơ chính trước migration. Trên **cùng bản sao nhất quán**, lookup giảm từ **2,466 ms xuống 0,006 ms trung vị**, không thay đổi hàng dữ liệu của messages/conversations/attachments/operations/drafts/outbox/contacts/friend_requests. Migration/query plan/latest-result kể cả tie timestamp và retry thành công, mở lại DB và WAL importer schema 14 đều có kiểm thử. 74 Rust tests/Clippy/build đạt.

Đã áp dụng trên app hằng ngày, xác nhận schema 14/index hiện diện, SQLite/khóa ngoại đạt, không mất ID tin/hội thoại/attachment/operation/outbox hoặc thay đổi bản nháp baseline. Backup tại `maintenance-backups/perf-index-20261110-43fe1063` trong hồ sơ chính; cả hai phiên đã connected sau mở lại.

Đo IPC live **cùng cursor và 100 message ID**, 7 lượt/trang:

| Attachment trong trang | Trước (median) | Sau, khi hai phiên connected (median) |
|---|---:|---:|
| 77 | 647,9 ms | 136,4 ms |
| 6 | 105,3 ms | 127,1 ms |
| 22 | 230,1 ms | 131,1 ms |

Trang 77 attachment giảm khoảng **79% trong mẫu live**. Trang nhẹ có lượt sau chậm hơn; các số live chịu ảnh hưởng nền/debug/scheduling. Lượt đầu ngay khi restart vẫn có median 602,7 ms ở trang nặng, nên chưa giải quyết độ trễ khởi động chỉ bằng index. Không suy ra tốc độ toàn app tăng 79%; phép thử SQL trên cùng bản sao mới là phần tách riêng tác động index. [Bằng chứng triển khai](PERFORMANCE-INDEX-2026-11-10.json).

## Báo cáo kiểm tra ban đầu trước tối ưu

Kiểm tra ứng dụng đang chạy trên hồ sơ hằng ngày `dev.unifiedinbox.desktop`. Chỉ đọc mã/DB, đo IPC và WebView, thử index trên bản sao trong RAM; không sửa mã ứng dụng, schema/index của kho chính, không đăng xuất hoặc khởi động lại để đo. Đây là chẩn đoán hiện trạng, chưa phải bản tối ưu.

## Bằng chứng đo được

- Kho có khoảng **128.275 tin, 53.130 attachment và 7.400 operations** tại các thời điểm lấy mẫu. Hội thoại lớn nhất có 32.082 tin. Số đếm có thể tăng khi app nhận tin/tải nền.
- `get_messages`, 5 mẫu mỗi hội thoại, trả 100 tin: hội thoại có 77 attachment đạt **499,4 ms trung vị**, tối đa **1.132,7 ms**; mẫu có 23 attachment đạt **144,3 ms**; mẫu có 6 attachment đạt **84,2 ms**. Đây là các hội thoại khác nhau, nên không xem tương quan này là phép thử chỉ thay số attachment.
- `get_snapshot`, 8 mẫu: **34,8 ms trung vị**, tối đa **421,9 ms**, trả 200 hội thoại. Đọc trạng thái Zalo/Messenger tương ứng 7,7/17 ms trung vị. Thời gian gồm chuyến IPC/đọc/serialize và điều phối, không chỉ SQL.
- Trong **20 giây không có thao tác do bộ đo phát ra**, WebView có **12 long tasks**, tổng 1.236 ms, dài nhất 156 ms; 1.778 bản ghi thay đổi DOM. Renderer dùng 2,128 giây script và 2,497 giây task. Đây là cửa sổ quan sát live; đồng bộ nền hoặc người dùng vẫn có thể ảnh hưởng.
- Trang hiển thị 100 article tin nhắn, khoảng **4.900 phần tử DOM và 478 thẻ img**. JS heap tại mẫu khoảng 38,5 MiB; số này không đủ kết luận rò rỉ bộ nhớ.
- CPU profile tiếp theo 15 giây ghi nhận các hàm tạo JSX dev, `MessageBubble` và `ConversationRow` đứng cao trong self samples phần JS hoạt động. Không suy ra tỷ lệ CPU toàn hệ thống từ sample count.

[Bằng chứng tổng hợp](PERFORMANCE-AUDIT-2026-11-10.json).

## P1 — Truy vấn trạng thái tải attachment bị quét toàn bảng

`Database::filtered_message_page` đọc 100 tin rồi gọi `rich_view` và `delivery_state` cho từng tin. `rich_view` còn truy vấn attachment, reaction, người reaction, reply và context. Đây là đường N+1: một trang phát sinh hàng trăm truy vấn thay vì đọc theo lô.

Nặng nhất đã xác minh: subquery lấy lỗi download gần nhất trong `rich_view` và `g3_attachment` lọc `operations` theo `operation/target_id`, sắp xếp `created_at/id`, nhưng thiếu index phù hợp cho toàn lịch sử. `EXPLAIN QUERY PLAN` trả **SCAN operations** và **USE TEMP B-TREE FOR ORDER BY**. Partial index `active_download` chỉ dùng cho queued/sending, không giải quyết truy vấn lịch sử này. Kho đang có hàng nghìn download lỗi/hoàn tất, nên chi phí tăng cùng thời gian sử dụng.

Một lookup trực tiếp trên kho thật khoảng **3,02 ms trung vị**; nó lặp theo attachment. Thử cùng tập operations trong RAM: **0,476 ms → 0,0017 ms** sau index `(target_id,operation,created_at DESC,id DESC)`. Chỉ là microbenchmark, không có nghĩa toàn UI sẽ nhanh tương ứng. Chưa áp dụng index vào kho chính.

Nguồn: [database.rs](../src-tauri/src/database.rs), [rich.rs](../src-tauri/src/rich.rs), [g3.rs](../src-tauri/src/g3.rs), migrations 004/005.

Ưu tiên: index lookup trạng thái download, sau đó batch attachment/reaction/receipt/reply theo trang và đo lại.

## P1 — Polling thay toàn bộ dữ liệu và render lại liên tục

`App` đọc connection/snapshot mỗi 2 giây, thay snapshot dù không thay đổi. `ConversationPane` cũng đọc lại 100 tin/outbox/operations mỗi 2 giây, merge bằng các object JSON mới rồi set state. Nạp thêm trang inbox khiến mỗi lượt poll đọc lại từ trang đầu đến toàn bộ số trang đã nạp.

Không thấy memo hóa `ConversationRow`, `MessageBubble` hoặc virtualization cho các danh sách này. Timeline render toàn bộ `visible.map`; các trang tin cũ được giữ và nối vào state. Mỗi lượt nhận dữ liệu mới còn kích hoạt `useLayoutEffect` đo scrollHeight/gán scrollTop và các effect gắn event theo object `rich`. `useAvatar` tạo observer/timer riêng cho từng component; cache có giảm IPC, nhưng các timer và setSnapshot vẫn chạy khi avatar đang hiện.

Đây là đường phù hợp với long tasks/re-render đo được cả khi không có thao tác từ bộ đo. Khi kéo thêm lịch sử hoặc inbox, chi phí có thể tăng; chưa đo stress scroll kéo dài ở lượt này.

Nguồn: [App.tsx](../src/App.tsx), [api.ts](../src/api.ts), [ConversationPane.tsx](../src/components/ConversationPane.tsx), [useConversationActivity.ts](../src/components/useConversationActivity.ts), [avatar.ts](../src/avatar.ts), [DesignSystem.tsx](../src/components/DesignSystem.tsx).

Ưu tiên: nhận delta/event hoặc kiểm tra revision trước setState, giữ object không đổi, memo hóa row; virtualization timeline/inbox và chỉ cập nhật scroll khi dữ liệu/kích thước thực sự đổi.

## P1 — Tải media chưa ưu tiên vùng nhìn, hàng đợi bị chặn bởi một operation

`useConversationActivity` chuẩn bị media cho toàn bộ tập tin đã nạp, tối đa 1.000 message ID, không kiểm tra ảnh nào đang trong viewport. Thư viện media bên phải lại đọc trang 100 tin và tự prepare ảnh, poll 4 giây. Lazy loading của thẻ img ở thư viện chỉ trì hoãn browser request khi đã có file local; nó không ngăn prepare/download từ connector.

Host `live.rs` chỉ có **một inflight send/G3 operation trên mỗi tài khoản**. Download nằm chung hàng đợi với các thao tác khác; thứ tự G3 theo thời gian tạo, chưa ưu tiên ảnh đang nhìn. Ảnh/clip chậm có thể giữ lượt operation hiện tại; fetch Zalo có timeout 60 giây, host cho G3 tới 150 giây. Gửi tin có ưu tiên khi chưa có inflight, nhưng không chen vào một download đang chạy.

Avatar là hàng đợi riêng, tối đa 4 fetching/account nhưng host chỉ claim một mỗi tick 500 ms: tối đa khoảng 2 yêu cầu mới/giây/account. Thêm polling UI 2 giây khiến avatar có thể hiện trễ dù metadata đã xong.

Nguồn: [useConversationActivity.ts](../src/components/useConversationActivity.ts), [SharedMediaGroup.tsx](../src/components/SharedMediaGroup.tsx), [activity.rs](../src-tauri/src/activity.rs), [live.rs](../src-tauri/src/live.rs), [avatars.rs](../src-tauri/src/avatars.rs), [media.mjs](../connectors/protocol/media.mjs).

Ưu tiên: viewport-aware prepare, ưu tiên đích đang xem, tách download khỏi mutation/send với concurrency hữu hạn và cơ chế hủy khi đổi chat. Giữ nguyên các ràng buộc chống gửi trùng khi thay scheduler.

## P1 — Nhiều media đang thất bại, thiếu thông tin chẩn đoán

Snapshot có **6.528 operation download failed**, trong đó **6.521 `download_failed`**, 6 interrupted, 1 context_missing; 6.520 attachment ảnh ở failed. Ở mẫu tiếp theo, 5 phút gần nhất có 63 download failed và 10 accepted. Đây là số theo lượt/attachment, không phải số ảnh mới duy nhất của người dùng.

Lỗi Zalo download gộp nhiều trường hợp vào `download_failed`: HTTP không thành công, URL/host bị từ chối, quá kích thước, network, v.v. Chưa có mã thống kê HTTP/timeout/nguồn hết hạn đủ để xác định tỷ lệ từng nguyên nhân. Không thể kết luận toàn bộ là mạng chậm hoặc URL hết hạn. Chỉ 4 target có nhiều lượt thử trong mẫu thống kê, nên chưa có bằng chứng vòng retry vô hạn cho cả tập lỗi.

Nguồn: DB aggregate trong evidence, [operations.mjs](../connectors/zalo/operations.mjs), [media.mjs](../connectors/protocol/media.mjs).

Ưu tiên: mã lỗi/timing an toàn không chứa URL/token, phân biệt lỗi tạm thời/vĩnh viễn, xác minh khả năng refresh descriptor. Tránh retry ồ ạt các URL đã không còn dùng được.

## P2 — Ảnh gốc, preload và asset handler cùng làm tăng chi phí

`AttachmentCard` dùng ảnh gốc với `loading=eager`, tạo sẵn ảnh trong dialog chưa mở; video/audio dùng `preload=auto`. Ảnh chưa có kích thước/aspect ratio cố định để giữ chỗ. Gallery thu nhỏ vẫn dùng cùng `fileId` ảnh gốc, chưa thấy pipeline thumbnail riêng cho ảnh nhận về. Vì vậy vùng hiển thị nhỏ vẫn cần đọc/giải mã file lớn; ảnh hiện lần lượt có thể làm thay đổi layout/scroll. Không kết luận browser luôn tải gấp đôi chỉ từ hai thẻ img vì còn cơ chế gộp request.

`uim` là protocol handler đồng bộ. Nó giữ **cùng mutex Database** trong lúc kiểm tra quyền, đọc bytes file, tạo response và cập nhật `media_files.last_used`. Response dùng `Cache-Control: no-store`, nên không tận dụng HTTP cache khi asset được yêu cầu lại. Không khẳng định mọi React render đều tải lại ảnh: nếu DOM/src giữ nguyên, browser không nhất thiết tạo request mới.

Nguồn: [AttachmentCard.tsx](../src/components/AttachmentCard.tsx), [SharedMediaGroup.tsx](../src/components/SharedMediaGroup.tsx), [g3.rs](../src-tauri/src/g3.rs), [media_store.rs](../src-tauri/src/media_store.rs).

Ưu tiên: thumbnail, lazy decode/load, chỉ dựng preview khi mở, giữ chỗ ảnh; giảm vùng giữ mutex, chuyển I/O khỏi handler đồng bộ và thiết kế cache asset theo quyền truy cập hiện hành.

## P2 — Đăng nhập/khôi phục phiên ghép với ingest và tải lịch sử

Messenger chạy tuần tự `LoadMessagesPage` → checkpoint/account → `h.open(data,true)` → khởi tạo E2EE → phát trạng thái connected. `h.open` phát inventory và commit các message; mỗi commit chờ ACK sau host xử lý. Metadata ingest còn checkpoint DPAPI/sync file và nhiều SQL trong lúc giữ các khóa DB/vault. Cùng một thread của Go nhận metadata mới có thể phát lại cả inventory khi có thay đổi thread/contact.

Lần đầu `catchUp` trong mỗi process dùng cờ RAM `monthStarted`, duyệt các thread và tải lịch sử một tháng; cờ này không phải checkpoint bền qua mọi lần mở app. Deadline 30 phút là giới hạn, không phải khẳng định mọi lần đăng nhập mất 30 phút. Luồng nền vẫn tranh DB/I/O với đọc UI.

`Vault.revision` còn đọc, giải mã và parse toàn session khi hỏi connection; session Messenger hiện khoảng 345 KB, phép đo IPC connection khoảng 17 ms. Có thể cache trạng thái/phiên hợp lệ để giảm việc lặp này. Cleanup media chạy trong `Database::open` rồi interval nền tick lần đầu ngay; mỗi lượt có kiểm tra tệp/query DB theo file. Kho có khoảng 992 file cache tại mẫu. `repair_message_senders` scan messages lúc mở: đo khoảng 30 ms, 0 row cần sửa. **Không gán nguyên nhân chậm hiện tại cho repair own-message Zalo toàn bộ:** marker `zalo_self_repaired_v5` đã có và hàm này return sớm.

Nguồn: [product.go](../connectors/messenger-probe/product.go), [live.rs](../src-tauri/src/live.rs), [rich.rs](../src-tauri/src/rich.rs), [vault.rs](../src-tauri/src/vault.rs), [lib.rs](../src-tauri/src/lib.rs), [media_store.rs](../src-tauri/src/media_store.rs).

Cấu trúc trên xác nhận có việc nặng trong đường đăng nhập/khôi phục; lượt này không đăng xuất hoặc cold-start để đo riêng từng stage. Cần timing stage và lock-wait/queue-depth trước khi gán thời lượng cụ thể cho login. Ưu tiên tách trạng thái xác thực khỏi backfill, persist tiến độ và giảm ghi/commit lại metadata không đổi.

## P2 — Bản đang chạy là development, tài nguyên đầu vào lớn

Xác nhận WebView có Vite, React dùng StrictMode và JSX dev. CPU profile cho thấy `jsxDEV`, `MessageBubble`, `ConversationRow` là các self samples JS đáng kể. Overhead dev ảnh hưởng trải nghiệm hiện tại và phải tách khỏi số đo release.

Emoji JSON/sprite được import trực tiếp vào cây UI: resource dev của emoji data khoảng **8,49 MB**, sprite **4,51 MB**. Build hiện có JS entry **1,83 MB** (gzip 267 KB) và sprite 4,51 MB. `decodedBodySize` là kích thước body resource, không phải lượng RAM ảnh sau giải mã. Các số dev và release không được coi là cùng định dạng tài nguyên.

Nguồn: [main.tsx](../src/main.tsx), [Emoji.tsx](../src/components/Emoji.tsx), [emoji.ts](../src/emoji.ts), build log và CPU profile trong evidence.

Ưu tiên: có bản release để so sánh, lazy-load picker/dữ liệu ít dùng và thu nhỏ/chia tài nguyên emoji. Release không tự giải quyết query scan, hàng đợi và tải ảnh chưa ưu tiên vùng nhìn.

## Thứ tự xử lý đề xuất

1. Sửa index/N+1 và đo lại trang 100 tin nhiều ảnh.
2. Ngừng render lại toàn bộ dữ liệu không đổi; giảm polling và virtualization.
3. Tách/ưu tiên download theo viewport, hạn chế tải nền tranh lượt thao tác.
4. Chẩn đoán và xử lý tập media download_failed; thumbnail/asset handler.
5. Tách backfill khỏi đường sẵn sàng đăng nhập, giảm công việc lặp; so sánh release trên cùng dữ liệu.

Chưa đặt cam kết ms/FPS sau sửa từ những mẫu hiện tại. Cần đo cùng tập chat trên dev/release và ghi p50/p95, long tasks, lock wait, queue wait, network/download/decode riêng để xác nhận cải thiện.
