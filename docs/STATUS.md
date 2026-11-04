# Tiến độ UnifiedInbox

Cập nhật: 04/11/2026. G0 đạt cổng cơ bản có giới hạn; G1 đạt cổng kỹ thuật. G2 đã hoàn thiện các phần kỹ thuật bổ sung, gửi thật Messenger cá nhân/nhóm và Zalo cá nhân được xác nhận, có history, resume hai phiên và kiểm tra native. **G2 đã đạt cổng cơ bản có giới hạn**: nhận bù mã hóa sau 317 giây và thông báo/click đã xác nhận. Gửi nhóm Zalo được bỏ qua theo yêu cầu người dùng; không ghi ca đó đã đạt. Xem [G2](G2.md), [nghiệm thu](g2/ACCEPTANCE.md) và [audit ban đầu](g2/audit-2026-11-04.json).

Đợt media 03/11: API chấp nhận bộ PNG/TXT/PDF/video/audio tại Messenger cá nhân/nhóm và Zalo cá nhân; đã tải/giải mã nhiều mẫu. Chiều nhận còn thiếu và ảnh Zalo chưa xác nhận riêng; chưa nghiệm thu media đầy đủ. Xem [G0-MEDIA](G0-MEDIA.md). Không gửi media vào nhóm Zalo. Hai probe đã dừng.

G3 ngày 04/11 **đạt cổng media/tương tác cơ bản theo capability**, có ngoại lệ người dùng và giới hạn. Bộ năm loại media tại Messenger cá nhân/nhóm và Zalo cá nhân, album ở hai nền tảng, sticker Messenger, micro thật và sửa/❤️ mã hóa đã được đối chiếu với người dùng. Có download round-trip, peer media Messenger, quote/tombstone native, UI sáng/tối và bộ kiểm tra offline. Không coi đã phủ mọi tổ hợp peer hoặc đạt toàn bộ FEATURES; xem [G3](G3.md), [biên bản](g3/ACCEPTANCE.md), [evidence](g3/evidence.json).

G3 bổ sung theo góp ý 04/11: đã triển khai trải nghiệm cuộn/read receipt/media, mặc định không tự dọn và bỏ quota tổng. Đã qua bộ kiểm tra G3 và smoke native; đang chờ đối chiếu trải nghiệm mới từ người dùng. Đã bổ sung tiêu chí vào PLAN; nghiệm thu media trước đó không thay xác nhận các hành vi mới. Xem [G3](G3.md#bổ-sung-trải-nghiệm-hội-thoại-04112026).

G3.5 ngày 04/11/2026: **đã kiểm chứng importer trên phần ánh xạ được, chưa nghiệm thu toàn bộ**. Sau tải/checksum/giải mã 393 DB/124.092 dòng, dùng 54 tin nguồn để khớp 3 nhóm đang có, nhập **35.096 tin mới**, bỏ qua 54 tin đã có; nhập lại thêm 0 tin. Toàn kho 219 → 35.315 tin, 56 → 56 hội thoại, giữ nguyên preview/thứ tự/unread/tin cũ. 88.913 dòng chưa khớp và 29 dòng ID không bền vững chưa nhập. Theo yêu cầu mới: không tạo hội thoại mới, không đối chiếu 90 mục thủ công. Xem [importer/evidence](g35/IMPORT.md). Lịch giữ nguyên; UI mobile sync, cá nhân, sender remote và media bytes còn thiếu.

## Tổng quan

| Hạng mục | Trạng thái thực tế | Ghi chú |
|---|---|---|
| Tạo thư mục và bộ kế hoạch | Đạt | README, PLAN, FEATURES, STATUS |
| Kiểm chứng Messenger | Đạt cổng cơ bản | Cá nhân mã hóa + nhóm thường; gửi được xác nhận, nhận từ người khác, nhận bù và archive 20 tin/trang đầu |
| Kiểm chứng Zalo | Đạt cổng cơ bản | Gửi/nhận cá nhân/nhóm, resume và nhận bù qua lịch sử; có giới hạn cạnh tranh web listener |
| Tài khoản thử nghiệm | Đã đăng nhập | Người dùng xác thực trực tiếp; cookie/session lưu DPAPI |
| Mã ứng dụng và installer | Có app G2 đã qua cổng cơ bản; chưa có installer | UI native + Rust + lưu trữ + hai adapter/outbox; giới hạn nghiệm thu ghi ở G2.md |
| Ngày bắt đầu G0 | 02/11/2026 | Chưa chốt lại lịch các giai đoạn sau |

## Các giai đoạn

| Mốc | Trạng thái | Đầu ra đã có | Đầu ra còn thiếu |
|---|---|---|---|
| G0 | Đạt cổng cơ bản, có giới hạn | Hai spike, bằng chứng live, test suite, quyết định sidecar trực tiếp; xem G0.md | L08 media một phần, L09 chưa đủ mọi client, L10 gọi chưa có tích hợp; chưa đạt tương đương đầy đủ |
| G1 | Đạt cổng kỹ thuật | App Windows Tauri/React; schema/migration/FTS5; IPC v1; DPAPI checkpoint ACK; supervisor; check script; kiểm tra native | Tích hợp provider/outbox/cursor thật chuyển G2 đúng kế hoạch; installer G6 |
| G2 | Đạt cổng cơ bản có ngoại lệ theo người dùng | Hai adapter, 3 tin gửi được xác nhận + echo, history/paging, schema 3/tên người gửi, unknown/late echo, notification identity/preview, checkpoint/resume/backoff | Gửi nhóm Zalo chưa nghiệm thu theo yêu cầu; history sâu có giới hạn; installer/closed-app activation và ổn định dài để G6 |
| G3 | Đạt cổng media cơ bản; bổ sung đã triển khai, một số ca chờ đối chiếu live | Bộ 5 media × 3 đích/album/sticker/micro/quote/sửa; schema 6; read receipt, prefetch, lưu media không quota tổng, context menu, Zalo nhiều cảm xúc, tự nạp trang và gom cụm; 51 UI/28 Rust ở lượt gần nhất | Zalo cộng dồn/gỡ từng loại chưa nghiệm thu live; chưa mọi peer/media; không album Messenger mã hóa/sửa Zalo; catalog/GIF/forward còn G4 |
| G3.5 | Importer kiểm chứng trên phần khớp; cổng toàn bộ chưa đạt | 54 điểm đối soát/3 nhóm, 35.096 tin mới, nhập lặp +0; schema 7/checkpoint/rollback, namespace sender gốc, TLV/media descriptor; 5 Rust importer/5 Node/7 Python | 88.913 dòng chưa ánh xạ, cá nhân/sender remote/media bytes/reply/reaction; UI mobile sync và đóng gói reader; transfer_error và các ca từ chối/hủy/đầy đĩa live |
| G4 | Chưa bắt đầu | Phạm vi chức năng riêng | Triển khai và nghiệm thu |
| G5 | Chưa bắt đầu | Các điểm nghiên cứu khó | Kết quả gọi, mã hóa và khoảng thiếu |
| G6 | Chưa bắt đầu | Tiêu chí chất lượng | Báo cáo chạy thực tế, installer, hướng dẫn |

## Việc đầu tiên khi triển khai

Phần media cơ bản đã kiểm chứng một phần; giữ các mẫu còn thiếu trong [G0-MEDIA](G0-MEDIA.md), không yêu cầu người dùng tiếp tục nhờ người thử Zalo lúc này. Nghe/gọi để sau.

Các lỗi trạng thái history, giới hạn danh sách 200 hội thoại và composer đã sửa; toàn bộ định dạng đã chuẩn hóa. G2 bổ sung phân trang inbox, tên người gửi nhóm, late echo và automatic encrypted catch-up có giới hạn. Hai ca cuối đã đạt: tự nhận bù G2R2 và banner/click đúng hội thoại. G3 có các bổ sung chờ đối chiếu theo [báo cáo G3](G3.md); mốc tiếp theo được lập kế hoạch là [G3.5](G3.5.md); không tiếp tục yêu cầu gửi nhóm Zalo khi người dùng đã từ chối.

G1 đã kiểm tra native: thêm mẫu, đọc hội thoại, lưu nháp, khởi động lại vẫn còn nháp, single-instance và chẩn đoán heartbeat/checkpoint/DPAPI/shutdown. DB chưa mã hóa nội dung; phiên được bảo vệ DPAPI. [Bằng chứng](g1/evidence.json).

## Nhật ký

| Ngày | Thay đổi | Tác động |
|---|---|---|
| 04/11/2026 | Chốt G3 cơ bản theo capability sau kiểm chứng sản phẩm | 5 loại media × 3 đích, 2 album, sticker Messenger, micro thật, sửa/❤️ chính chủ; 29 UI/23 Rust/18 Go/6 Node G3 và hồi quy qua; ngoại lệ/giới hạn ghi ở biên bản G3 |
| 04/11/2026 | Rà soát commit 96a96b2 và cập nhật kết quả người dùng thử ở máy nhà ngày 03/11 | Messenger/Zalo nhận tin mới, history Messenger một phần; đã thử 45 giây nhưng kết quả nhận bù/dedup chưa đủ chi tiết. Test chức năng hiện có qua; g2:check dừng ở 22 file format. G2 vẫn chưa đạt |
| 03/11/2026 | Triển khai G1 và kiểm tra app Windows | Một UI, DB/migration/IPC/kho phiên/supervisor; 6 Rust + 4 UI/contract + 12 Node; G2 chưa bắt đầu |
| 02/11/2026 | Lập kế hoạch 1.0 theo yêu cầu hộp thư chung Messenger/Zalo | Chưa triển khai; ước lượng có điều kiện 12–15 tuần, thêm dự phòng 3–5 tuần; mục tiêu tương đương đầy đủ chưa định thời hạn |
| 02/11/2026 | Bắt đầu G0; cài dependencies khóa phiên bản, Go portable; dựng hai harness | Đã login thật, Zalo listener và Messenger E2EE socket kết nối; direct sidecar là phương án tạm ưu tiên, chưa qua cổng G0 |
| 02/11/2026 | Qua cổng G0 cơ bản | Gửi đúng 4 tin được cho phép, người dùng xác nhận; kiểm chứng peer events cá nhân/nhóm, offline markers, archive PIN 20 tin. Chọn Node Zalo + Go Messenger trực tiếp; media/gọi còn giới hạn |

## Mẫu cập nhật sau này

```text
Ngày cập nhật:
Giai đoạn / đầu việc:
Đã hoàn thành (kèm bằng chứng):
Đang làm / bước tiếp theo:
Thời gian đã dùng / ước lượng còn lại:
Blocker / khả năng connector chưa rõ:
Thay đổi capability hoặc phạm vi:
Ảnh hưởng tới mốc và thời gian dự kiến:
```

Không báo hoàn thành dựa trên mock hoặc số lượng màn hình. Tiến độ cập nhật khi thực sự có công việc triển khai; không có automation cập nhật định kỳ được tạo.

## Giao diện và Tailwind — 03/11/2026

Đã thêm design system Glassmorphism sáng/tối có preview chỉnh sửa được, lựa chọn theme lưu local. Toàn bộ style UI chuyển sang utility Tailwind 4, kèm Vite plugin; token theme vẫn dùng chung. So sánh trước/sau ở light/dark và hai kích thước cửa sổ không thấy sai lệch trong các thuộc tính được kiểm tra. Xem [hướng dẫn Tailwind](design/TAILWIND.md). Không tính thay đổi giao diện này là hoàn thành kết nối thật G2.


## G2 — hoàn thiện sau audit ngày 04/11/2026

Đã gửi đúng một “Tin nhắn test” đến mỗi đích được chỉ định: Messenger Quốc Hoài, Messenger Nhóm Hoài test, Zalo Thuỳ Ngân. Cả ba accepted + echo và người dùng xác nhận nhận đúng; không gửi nhóm Zalo. Hai phiên DPAPI resume sau restart không hỏi đăng nhập/PIN; replay không thêm tin trùng ở lượt đối chiếu.

Đã sửa history ready/loading khi lỗi, phân trang inbox 200 dòng/trang với cursor tuple, giữ phần draft gõ thêm trong lúc enqueue, đối soát unknown bằng source ID khi có self echo, schema 3 lưu sender riêng với tên nhóm. Integration hai worker chứng minh namespace/replay/restart/unknown không tự retry. UI kiểm tra mất mạng không suy ra thành công từ đồng hồ.

Lượt ngắt 80 giây khôi phục dấu thực tế G2-OFFLINE-1140 tại ba đích, mỗi nơi một dấu; phát hiện cá nhân Messenger cần archive thủ công. Đã bổ sung automatic encrypted catch-up khi reconnect, đã thử lại G2R2: ngắt 317 giây, tự nhận đúng một tin, không gọi history thủ công. History sâu có giới hạn công khai, không cam kết lấy đủ mọi tin của gián đoạn dài.

Người dùng đã thấy thông báo Windows nhưng báo nguồn PowerShell và thiếu preview. Đã thêm AUMID CurrentUser UnifiedInbox/WinRT toast, preview tên/nội dung tối đa 240 ký tự, tùy chọn ẩn nội dung; người dùng đã xác nhận banner có nội dung đúng và click mở đúng hội thoại. Không tự cấp quyền hoặc bật thông báo thay người dùng.

Kiểm tra: 24 UI/contract, 12 Node G2, 12 G0, 18 Rust, 13 Go test hàm; lint/build/fmt/clippy và build Messenger. Script build dùng artifact tạm và so hash để kiểm tra khi binary đang chạy, không ghi đè executable bị khóa. Toàn bộ pnpm g2:check cuối đã qua; xem [bằng chứng](g2/implementation-2026-11-04.json).

Nhóm Zalo gửi text bỏ qua theo yêu cầu ngày 04/11, không đánh dấu ca live đó đạt. Media và nghe/gọi giữ nguyên các giai đoạn sau. Chi tiết tại [G2](G2.md) và [checklist](g2/ACCEPTANCE.md).

G2 đóng cổng ngày 04/11/2026: passed_core_with_user_exclusion. Aggregate cuối: 2 tài khoản, 55 hội thoại thật, 393 tin thật, 0 source key trùng, 0 order mismatch, quick_check ok, 0 vi phạm foreign key. Đây là snapshot lúc kiểm tra, không phải toàn bộ lịch sử chính chủ.

G3 bổ sung menu chuột phải và nhiều cảm xúc Zalo: triển khai và kiểm tra tự động/native UI đã có; đang chờ đối chiếu reaction cộng dồn/gỡ một loại trên app chính chủ. Không coi kiểm thử giả lập là bằng chứng live. Xem [G3](G3.md).

Phản hồi lịch sử Zalo: người dùng báo “Đã lưu 0 tin mới trong phiên kết nối này”. Đây là số insert mới, không phải kết quả phản hồi history. Chưa có trạng thái live để kết luận rỗng/timeout cho phiên người dùng. Đã sửa UI/protocol phân biệt `empty` với `partial`, chống timeout bị phản hồi muộn nâng thành thành công. Lint/build, 40 UI, 13 Node G2 và hai kiểm thử protocol Rust qua. Đồng bộ toàn bộ lịch sử Zalo điện thoại/cloud vẫn chưa đạt; catch-up G2 không thay tiêu chí này.

G3 tự nạp lịch sử khi cuộn đầu: triển khai xong ưu tiên local → Messenger, bỏ nút phân trang, giữ vị trí và chống gọi trùng; hướng dẫn PIN khi chưa lấy được trang mã hóa. Lint/build và 47 UI/logic tests qua. Chưa có đối chiếu native/live riêng cho lượt tự nạp mới; Zalo cloud history vẫn là khoảng thiếu riêng.

G3 gom cụm tin liên tiếp: triển khai theo mốc 5 phút/cùng người/cùng ngày, tên đầu cụm/avatar cuối, các thao tác giữ từng message ID. Đã qua 51 UI/logic, 28 Rust và Clippy; browser fixture sáng/tối xác minh reply/react không chuyển thành thao tác cả cụm. Thiếu sender identity trong nhóm thì không gom theo tên.

Chốt trạng thái trước lượt G3.5 tại máy nhà 04/11: G3 giữ cổng media cơ bản đã nghiệm thu; các bổ sung UI/logic được kiểm thử riêng, không coi tất cả đã có xác nhận live. Khi đó G3.5 chỉ là kế hoạch; lượt nghiên cứu bên dưới cập nhật trạng thái mới. G4–G6 chưa bắt đầu.

Kiểm tra chốt hiện tại: `pnpm g3:check` qua format/lint/build, 51 UI (15 files), 28 Rust, 13 Node G2, 12 Node G0, 13 Node G3, Clippy warnings denied và build/test Go ghim phiên bản. Xem [checkpoint](g3/checkpoint-2026-11-04.json); không phát tin/reaction live mới để chốt Git.

G3.5 lượt đầu tại máy nhà 04/11 đọc cấu trúc, sau đó đã triển khai importer theo yêu cầu chỉ gộp vào hội thoại có sẵn. 307 tệp tên cá nhân/86 dạng nhóm của TOC không phải số hội thoại đã ánh xạ; kết quả nhập là 3 nhóm/35.096 tin mới như trên. SQLite WAL header đổi trên bản sao RAM, chưa chứng minh đủ WAL/history. Không gửi tin/reaction để thử. Các bước và giới hạn tại [IMPORT](g35/IMPORT.md).

Sau lượt nhập đã kiểm chứng, kho thật từng được quan sát trở về schema 6 và rỗng, ngoài lượt import. Người dùng xác nhận không yêu cầu reset và yêu cầu phục hồi. Đã giữ snapshot trạng thái rỗng riêng, phục hồi bản thử đã kiểm chứng cùng DPAPI metadata, đối soát lại 35.315 tin/56 hội thoại, quick_check/FK/dedup đạt và nhập lại +0. Chưa xác định nguyên nhân thay đổi đó; không quy kết cho chat giao diện. [Kết quả phục hồi](g35/restore-2026-11-04.json).
