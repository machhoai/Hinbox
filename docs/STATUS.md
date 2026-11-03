# Tiến độ UnifiedInbox

Cập nhật: 03/11/2026. Đã qua cổng G0 nhắn tin cơ bản (`passed_core_with_limits`): gửi/nhận cá nhân và nhóm, resume, nhận bù sau gián đoạn cô lập, khôi phục lịch sử mã hóa Messenger. Checklist mở rộng media/gọi chưa nghiệm thu đầy đủ. G1 đã triển khai và qua cổng kỹ thuật với app Windows, dữ liệu mẫu, SQLite/IPC/DPAPI/supervisor; G2 đã bắt đầu: luồng Zalo nhận tin đầu tiên; chưa nghiệm thu đầy đủ.

Đợt media 03/11: API chấp nhận bộ PNG/TXT/PDF/video/audio tại Messenger cá nhân/nhóm và Zalo cá nhân; đã tải/giải mã nhiều mẫu. Chiều nhận còn thiếu và ảnh Zalo chưa xác nhận riêng; chưa nghiệm thu media đầy đủ. Xem [G0-MEDIA](G0-MEDIA.md). Không gửi media vào nhóm Zalo. Hai probe đã dừng.

## Tổng quan

| Hạng mục | Trạng thái thực tế | Ghi chú |
|---|---|---|
| Tạo thư mục và bộ kế hoạch | Đạt | README, PLAN, FEATURES, STATUS |
| Kiểm chứng Messenger | Đạt cổng cơ bản | Cá nhân mã hóa + nhóm thường; gửi được xác nhận, nhận từ người khác, nhận bù và archive 20 tin/trang đầu |
| Kiểm chứng Zalo | Đạt cổng cơ bản | Gửi/nhận cá nhân/nhóm, resume và nhận bù qua lịch sử; có giới hạn cạnh tranh web listener |
| Tài khoản thử nghiệm | Đã đăng nhập | Người dùng xác thực trực tiếp; cookie/session lưu DPAPI |
| Mã ứng dụng và installer | Có app nền tảng G1; chưa có installer | UI native + Rust + lưu trữ; đang tích hợp Zalo thật ở G2, Messenger và outbox còn chờ |
| Ngày bắt đầu G0 | 02/11/2026 | Chưa chốt lại lịch các giai đoạn sau |

## Các giai đoạn

| Mốc | Trạng thái | Đầu ra đã có | Đầu ra còn thiếu |
|---|---|---|---|
| G0 | Đạt cổng cơ bản, có giới hạn | Hai spike, bằng chứng live, test suite, quyết định sidecar trực tiếp; xem G0.md | L08 media một phần, L09 chưa đủ mọi client, L10 gọi chưa có tích hợp; chưa đạt tương đương đầy đủ |
| G1 | Đạt cổng kỹ thuật | App Windows Tauri/React; schema/migration/FTS5; IPC v1; DPAPI checkpoint ACK; supervisor; check script; kiểm tra native | Tích hợp provider/outbox/cursor thật chuyển G2 đúng kế hoạch; installer G6 |
| G2 | Đang triển khai | QR/resume Zalo, DPAPI ACK, ingest/dedup SQLite v2, trạng thái lịch sử; xem [G2](G2.md) | Messenger sản phẩm, gửi/outbox, paging/cursor, unread/notification/autosave/reconnect và nghiệm thu live |
| G3 | Chưa bắt đầu | Phạm vi media/tương tác | Triển khai và nghiệm thu |
| G4 | Chưa bắt đầu | Phạm vi chức năng riêng | Triển khai và nghiệm thu |
| G5 | Chưa bắt đầu | Các điểm nghiên cứu khó | Kết quả gọi, mã hóa và khoảng thiếu |
| G6 | Chưa bắt đầu | Tiêu chí chất lượng | Báo cáo chạy thực tế, installer, hướng dẫn |

## Việc đầu tiên khi triển khai

Phần media cơ bản đã kiểm chứng một phần; giữ các mẫu còn thiếu trong [G0-MEDIA](G0-MEDIA.md), không yêu cầu người dùng tiếp tục nhờ người thử Zalo lúc này. Nghe/gọi để sau.

Ưu tiên tiếp theo là G2 theo [báo cáo G1](G1.md): adapter thật, auth/resume, checkpoint Messenger, hybrid ID mapping, bootstrap/history/cursor/dedup, outbox unknown và đối soát echo. App G1 không tự nhập hoặc dùng phiên G0; không gửi tin thật.

G1 đã kiểm tra native: thêm mẫu, đọc hội thoại, lưu nháp, khởi động lại vẫn còn nháp, single-instance và chẩn đoán heartbeat/checkpoint/DPAPI/shutdown. DB chưa mã hóa nội dung; phiên được bảo vệ DPAPI. [Bằng chứng](g1/evidence.json).

## Nhật ký

| Ngày | Thay đổi | Tác động |
|---|---|---|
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


## G2 — đợt tích hợp đầu

Đã có luồng Zalo đăng nhập mới/nhận tin vào app. Người dùng xác nhận đăng nhập; đối chiếu aggregate có một hội thoại nhóm và một tin thật, chưa đủ để nghiệm thu bootstrap toàn bộ. Đã sửa nạp history sang chờ cipher_key và tuần tự cá nhân/nhóm. Gửi tin vẫn tắt, Messenger chưa tích hợp vào app. Xem [G2](G2.md), [evidence](g2/live-observation.json) và chạy `pnpm g2:check`. Không đổi trạng thái toàn G2 sang hoàn thành.

G2 tiếp tục: thêm phân trang lịch sử local, đánh dấu đọc local theo thao tác chủ động, lọc chưa đọc và giữ trang timeline khi polling. Chưa hoàn tất adapter Messenger/outbox/nghiệm thu live; xem G2.md.

G2 tiếp tục: đã nối gửi text Zalo/outbox bền vững và reconnect listener; pnpm g2:check đạt (15 UI, 10 Node G2, 12 G0, 13 Rust, clippy). Người dùng đăng nhập mới; chưa có bằng chứng gửi G2 tới My Documents/Messenger. G2 vẫn chưa hoàn tất; xem G2.md.

G2 nghiệm thu một ca Zalo: đã gửi qua composer/outbox tới My Documents theo chỉ định; accepted và echo cùng ID nguồn, người dùng xác nhận nhận đúng một tin. Chưa gửi Messenger và chưa hoàn tất G2. Evidence: docs/g2/outbox-observation.json.
