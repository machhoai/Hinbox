# Danh sách chức năng và ma trận kiểm chứng

Ngày lập: 02/11/2026. Mọi dòng dưới đây là yêu cầu hoặc mục tiêu dự kiến, **không phải chức năng đã xây dựng**.

## Cách đọc

- C0: chưa xác minh connector; C1: có tài liệu upstream, chưa thử; C2: chạy thử thật đạt; CX: đã thử không đạt/không hỗ trợ, cần ghi bằng chứng.
- I0: chưa triển khai; I1: đang triển khai; I2: có code, chờ nghiệm thu; I3: nghiệm thu đạt.
- Trạng thái khả năng và triển khai độc lập. Tài liệu upstream không đủ để gán C2; giao diện mock không đủ để gán I3 cho chức năng kết nối.
- Đã cập nhật một số khả năng từ G0; G1 đã có UI nền tảng với fixture; phần lớn dòng tích hợp provider vẫn I0; phần QR/resume/nhận Zalo đang I1, xem cập nhật G2 cuối tài liệu. Probe G0 không được tính là UI/app đã hoàn thành. Dấu “—” là chức năng local, không cần connector. Chi tiết bằng chứng và phạm vi đạt xem G0.md.
- Giai đoạn là mục tiêu đưa vào làm, không phải bảo đảm hỗ trợ. Chức năng riêng chỉ áp dụng nếu nền tảng có; phải ghi N/A có lý do sau kiểm kê, không tự coi cả hai luôn có mọi tính năng.

## Ma trận ban đầu

| ID | Chức năng | Messenger | Zalo | Triển khai | Giai đoạn |
|---|---|---|---|---|---|
| A01 | Đăng nhập và xác thực bổ sung theo connector | C2* | C2* | I1 | G0/G2 |
| A02 | Giữ phiên, khôi phục sau restart | C2* | C2* | I1 | G0/G2 |
| A03 | Đăng xuất, hết phiên, xác thực lại | C0 | C0 | I1 | G2 |
| A04 | Một tài khoản mỗi nền tảng cùng lúc | C0 | C0 | I0 | G2 |
| A05 | Nhiều tài khoản cùng nền tảng, tách dữ liệu | C0 | C0 | I0 | G4 |
| A06 | Mở đồng thời với app chính chủ và đồng bộ thiết bị khác | C0 | C0 | I0 | G0/G2 |
| U01 | Inbox chung, nhãn nền tảng/tài khoản | — | — | I1 | G2 |
| U02 | Sắp theo tin mới nhất, thứ tự ổn định | — | — | I1 | G2 |
| U03 | Bộ lọc nền tảng/tài khoản/chưa đọc | — | — | I1 | G2 |
| U04 | Tìm kiếm hội thoại local | — | — | I1 | G2 |
| U05 | Draft theo hội thoại, phím tắt, theme, accessibility | — | — | I1 | G2–G4 |
| U06 | Ghim/lưu trữ/mute local, phân biệt thao tác remote | — | — | I0 | G4 |
| M01 | Gửi/nhận văn bản cá nhân và nhóm | C2 | C2 | I1 | G0/G2 |
| M02 | Tải lịch sử theo trang, hiển thị phần thiếu | C2* | C2* | I1 | G0/G2 |
| M03 | Nhận và phục hồi lịch sử tin mã hóa khi áp dụng | C2* | C0 | I0 | G0/G5 |
| M04 | Gửi/nhận ảnh, album, video | C2* | C2* | I0 | G3 |
| M05 | Gửi/nhận tệp, tải xuống, hủy theo khả năng | C2* | C2* | I0 | G3 |
| M06 | Nghe/gửi tin thoại và ghi âm | C2* | C2* | I0 | G3 |
| M07 | Emoji, sticker, GIF và bộ chọn tương ứng | C0 | C0 | I0 | G3/G4 |
| M08 | Trả lời/trích dẫn một tin, đi tới tin gốc | C1 | C1 | I0 | G3 |
| M09 | Reaction: thêm, đổi, xóa, danh sách người thả | C1 | C1 | I0 | G3 |
| M10 | Chuyển tiếp theo quy tắc nền tảng | C0 | C0 | I0 | G3/G4 |
| M11 | Sửa tin và nhận cập nhật sửa | C1 | C0 | I0 | G3 |
| M12 | Thu hồi và nhận sự kiện thu hồi | C1 | C1 | I0 | G3 |
| M13 | Xóa local và xóa trên nền tảng khi có | C0 | C0 | I0 | G4 |
| M14 | Mention, link preview, vị trí, liên hệ khi có | C0 | C0 | I0 | G4 |
| M15 | Poll, ghim tin và nội dung riêng theo nền tảng | C0 | C0 | I0 | G4/G5 |
| M16 | Placeholder tin lạ, nội dung hệ thống và lỗi media | C0 | C0 | I1 | G2/G3 |
| S01 | Trạng thái gửi/nhận/đọc đúng ý nghĩa nền tảng | C0 | C0 | I0 | G2/G3 |
| S02 | Số chưa đọc, đánh dấu đọc và chính sách riêng tư | C0 | C0 | I0 | G2 |
| S03 | Đang nhập, online/last active khi nền tảng cho phép | C0 | C0 | I0 | G3/G4 |
| S04 | Outbox, đối soát echo, retry và kết quả chưa rõ | C0 | C0 | I0 | G2 |
| S05 | Reconnect, sync cursor, tin bỏ lỡ sau mất mạng | C2* | C2* | I1 | G2 |
| C01 | Tạo nhóm, đổi tên/ảnh nhóm | C0 | C0 | I0 | G4 |
| C02 | Danh sách/thêm/xóa thành viên, quyền quản trị | C0 | C0 | I0 | G4 |
| C03 | Rời nhóm, lời mời và liên kết nhóm khi có | C0 | C0 | I0 | G4 |
| C04 | Danh bạ, tìm người, lời mời kết bạn khi có | C0 | C0 | I0 | G4 |
| C05 | Tin nhắn chờ, hội thoại lưu trữ, spam khi có | C0 | C0 | I0 | G4 |
| C06 | Ghim/mute/archive/block remote khi có | C0 | C0 | I0 | G4 |
| C07 | Tìm kiếm tin local và giới hạn phạm vi đã tải | — | — | I0 | G4 |
| C08 | Tìm kiếm remote theo khả năng nền tảng | C0 | C0 | I0 | G4/G5 |
| V01 | Nhận và gọi thoại 1–1 | C0 | C0 | I0 | G0/G5 |
| V02 | Nhận và gọi video 1–1 | C0 | C0 | I0 | G0/G5 |
| V03 | Cuộc gọi nhóm, trạng thái nhỡ/từ chối/kết thúc | C0 | C0 | I0 | G5 |
| V04 | Chia sẻ màn hình và chọn thiết bị nếu có | C0 | C0 | I0 | G5 |
| D01 | Thông báo, mở đúng hội thoại, khay hệ thống | — | — | I0 | G2/G6 |
| D02 | Autostart, single instance, sleep/wake | — | — | I0 | G4/G6 |
| D03 | Cache quota/TTL, backup/restore, xóa dữ liệu | — | — | I0 | G3/G6 |
| D04 | Kho bí mật, log lọc, chính sách mã hóa DB | — | — | I0 | G1/G6 |
| D05 | Installer, phiên bản, chẩn đoán và cập nhật | — | — | I0 | G6 |

## Quy tắc nghiệm thu

`C2*` là kết quả một phần của dòng tổng: A01 chỉ xác minh tài khoản đã thử qua QR Zalo/browser Facebook, chưa bao phủ mọi trường hợp 2FA/checkpoint. A02 có resume kết nối ở cả hai nền tảng; M02/M03 mới thử batch/trang đầu (Messenger 20 tin, có PIN restore), chưa phải toàn bộ lịch sử. S05 đã phục hồi dấu thử trong khoảng socket/dialer bị ngắt, chưa có bảo đảm cursor/crash/long outage/exactly-once của sản phẩm. C1 ở dòng gộp chỉ chứng minh bề mặt API cho một phần chức năng, không suy ra mọi biến thể như album, hủy upload, ghi âm hoặc đi tới tin gốc đều hỗ trợ. Phải tách case trước nghiệm thu ứng dụng.

G0 đã gửi đúng một tin tới mỗi đích của bốn case nền tảng × loại hội thoại và người dùng xác nhận đúng tất cả. Có peer events self=false ở cá nhân và nhóm trên cả hai nền tảng. Media vẫn C1 cho dòng tổng: Zalo có attachment live, Messenger có payload ảnh archive; chưa đủ bằng chứng tải byte/gửi file/voice/video. L10 cuộc gọi chưa có tích hợp được chứng minh; không tự gán hỗ trợ.

Mỗi dòng có thể tách nhỏ thành nhiều case và trạng thái riêng theo nền tảng. Ví dụ “gửi ảnh đạt” không tự làm “gửi album đạt”; “gọi đi đạt” không tự làm “nhận cuộc gọi đạt”.

Mẫu bằng chứng cần thêm khi thử:

| Trường | Nội dung cần ghi |
|---|---|
| ID chức năng và case | Ví dụ M08 / reply-to-recalled-message |
| Nền tảng và loại hội thoại | Messenger hoặc Zalo; cá nhân/nhóm; quyền tài khoản |
| Phiên bản | App, connector commit/version, runtime và Windows |
| Ngày thử | Ngày kiểm chứng thực tế |
| Kết quả | Đạt/không đạt/một phần; phạm vi lịch sử, media, mã hóa |
| Bằng chứng | Báo cáo/test ID hoặc ảnh đã che dữ liệu cá nhân |
| Khoảng thiếu | Tác động người dùng, phương án, người xử lý, lần thử tiếp |

Chưa kiểm kê app chính chủ nên không được tuyên bố danh sách này đại diện 100% chức năng. G0 bổ sung biến thể và chức năng còn thiếu. Mục tiêu đầy đủ chỉ đạt khi tất cả yêu cầu áp dụng được đã nghiệm thu; phát hành bản thử có giới hạn phải ghi đúng tên và khoảng thiếu.

## Bổ sung media 03/11/2026

C2* tại M04–M06 chỉ áp dụng phần đã thử thật trong [G0-MEDIA](G0-MEDIA.md): gửi bộ nhỏ qua ba đích, tải lại và một số mẫu từ người khác. Album, hủy, ghi microphone và một số chiều nhận chưa kiểm chứng. Zalo nhóm không được phép gửi media trong đợt này; ảnh Zalo được API chấp nhận sau sửa nhưng chưa có xác nhận mở riêng. Không suy ra đạt toàn bộ từng dòng. Đây là trạng thái trước G1; xem cập nhật nền tảng bên dưới. Nghe/gọi để sau.

## Nền tảng G1 — 03/11/2026

App Tauri Windows đã có UI hộp thư chung, lọc nền tảng/tìm tên/chọn hội thoại và lưu nháp bằng SQLite. U01–U05 là I1 vì mới nối dữ liệu mẫu có nhãn, chưa có sự kiện tài khoản thật hoặc đầy đủ draft/theme/accessibility/shortcut. Không đổi M01 hay các dòng provider thành đã triển khai chỉ vì probe G0 chạy được. Kho phiên DPAPI, migration, FTS5, supervisor và kiểm tra local xem [G1](G1.md). Nghe/gọi vẫn để sau.


## G2 đang triển khai — đợt Zalo nhận tin

Luồng QR/resume, checkpoint DPAPI ACK và ingest SQLite v2 đã có code. Người dùng đăng nhập mới; quan sát aggregate có một hội thoại nhóm/một tin thật. Chỉ ghi nhận phần này đang tích hợp (I1), không nâng toàn ma trận text/media/reconnect lên hoàn thành. Messenger, outbox/gửi, phân trang/cursor và nghiệm thu cả hai nền tảng còn chờ; xem [G2](G2.md).
