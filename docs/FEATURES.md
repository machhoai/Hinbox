# Danh sách chức năng và ma trận kiểm chứng

G4.2 — 08/11: phần **đọc danh bạ Zalo của C04 đạt C2 có giới hạn trên tài khoản thử** (182 bạn/1 trang nguồn), triển khai app **I2**: cache theo tài khoản, tìm tên, phân trang local, làm mới, mở chat và avatar. Chưa đối chiếu độ đầy đủ với chính chủ/nhiều trang thật hoặc nghiệm thu UI live toàn bộ; không nâng tìm số/kết bạn hay toàn dòng C04 thành C2/I3. Xem [CONTACTS](g4/CONTACTS.md), [evidence](g4/g42-evidence.json).

G4.1 — 07/11: C04/Zalo đã xác minh nguồn ở mức **C1**, có contract tests offline cho chín API danh bạ/tìm người/lời mời, phân loại request và peer của `friend_event`; **chưa C2/live** và chưa triển khai UI danh bạ/kết bạn. Các schema folder/nickname/mention/theme Messenger mới có bản đồ nguồn C1 theo từng bề mặt, chưa nâng toàn bộ các dòng C05/C06/M14 thành đã hỗ trợ. Xem [hợp đồng G4.1](g4/CONNECTOR-CONTRACT.md), [tiến độ G4](G4.md). Các dòng ma trận ban đầu bên dưới giữ làm snapshot, cập nhật này không thay bằng chứng G0–G3.5.

Avatar G3.5 — 05/11: đã triển khai ảnh hội thoại và người gửi của Zalo/Messenger tại danh sách, tiêu đề, thông tin và cuối cụm tin, có cache namespace/tải khi xem/fallback. Native tám mẫu ảnh mở được, cache giữ qua restart; còn đối chiếu live thay/gỡ ảnh và URL hết hạn. Phạm vi/giới hạn: [AVATARS](g35/AVATARS.md), [evidence](g35/avatar-evidence.json).

**Cập nhật mới nhất G3.5 05/11:** lịch sử iPhone hiện nằm trong chat chính thay vì kho nghiên cứu: 124.130 bản ghi/393 hội thoại đã xác minh ID, giữ một tin thu hồi; sync tự động qua live, nhập lặp +0 và người dùng xác nhận đúng tin/người/nhóm. Sidebar tự nạp/tìm trên các trang. Media cũ, renderer chuyên biệt và nội dung không được provider xuất vẫn phải ghi giới hạn; [báo cáo hiện tại](g35/IDENTITY.md) thay kết luận ID chưa giải của lượt trước.

Cập nhật G3.5 ngày 05/11: có đồng bộ điện thoại trong desktop (tải/preview/hủy/tiếp tục), import phần khớp và kho chỉ đọc phân trang cho phần chưa ghép. Lượt máy này thêm 3.697 tin, lưu riêng 120.367 bản ghi, nhập lại +0 và giữ trạng thái inbox. Đây chưa phải mức đồng bộ toàn bộ: còn ID cá nhân/hội thoại/sender, media bytes và tạo hội thoại mới không trùng. Xem [báo cáo](g35/DESKTOP.md).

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
| U07 | Gợi ý emoji theo nội dung tiếng Việt, Emojibase + Fuse.js cục bộ; giữ bộ hình Apple và màu da đã chọn | — | — | I0 | Sau G4 |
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


## G2 đang triển khai — cập nhật 04/11/2026

Bảng ban đầu và ghi chú G1/G0 phía trên là lịch sử yêu cầu/kiểm chứng theo từng giai đoạn; trạng thái tích hợp mới nhất theo bảng bổ sung này và [G2](G2.md).

| Phạm vi | Trạng thái cập nhật | Giới hạn nghiệm thu |
|---|---|---|
| A01/A02/A04 | I2 cho tích hợp hai adapter/auth/checkpoint/resume | Người dùng xác nhận Messenger kết nối và hai nền tảng nhận tin mới; chưa đủ restart/hết phiên |
| U01–U05 | I1 cho dòng tổng; inbox/filter/order/draft đã có code | Chưa đủ nghiệm thu mọi shortcut/accessibility và phân trang danh sách ngoài 200 hội thoại |
| M01 | I1 cho dòng gửi/nhận cá nhân/nhóm tổng | Nhận mới hai nền tảng được xác nhận; Zalo My Documents có ca gửi đúng một tin; chưa đủ gửi Messenger và ma trận bốn tổ hợp |
| M02/M03 | I1 cho lịch sử tích hợp | Người dùng nhận một phần history Messenger; còn lỗi trạng thái và kiểm chứng nhiều trang/giới hạn |
| S01/S04 | I1 | Outbox hai nền tảng có code và test; accepted không có nghĩa delivered/read; unknown/network còn nghiệm thu |
| S02 | I2 cho đọc/unread local | Không đồng bộ read receipt remote; còn nghiệm thu native |
| S05 | I1 | Retry/backoff và công cụ 45 giây đã có; người dùng đã thử nhưng chưa đủ bằng chứng nhận bù không trùng |
| D01 | I1 cho dòng tổng | Notification/opt-in/click có code; chưa nghiệm thu Windows; tray để G6 |

Không nâng bất kỳ dòng tổng nào lên I3 từ việc adapter kết nối được. Media G3 và nghe/gọi vẫn chưa đổi phạm vi. Chi tiết kiểm tra và bằng chứng ở [audit](g2/audit-2026-11-04.json).

### Hoàn thiện sau audit 04/11

M01: nghiệm thu gửi Messenger cá nhân/nhóm và Zalo cá nhân qua outbox sản phẩm, accepted + echo + người dùng xác nhận. Gửi nhóm Zalo không thử theo yêu cầu người dùng, vì vậy không nâng dòng tổng M01 lên I3 cho toàn bộ bốn tổ hợp. Có tin peer cá nhân/nhóm hai nền tảng trong aggregate runtime hiện tại.

M02/U01: đã thêm phân trang danh sách inbox và cursor tuple, không còn giới hạn truy cập tại 200 dòng. M03/S05: bổ sung encrypted catch-up khi nối lại, đang kiểm tra lại sau lỗi thiếu replay self-sent. S04 có late-echo theo ID và ca unknown/restart hai worker tổng hợp, không tự retry. D01: banner thật đã xuất hiện, đang xác nhận sửa nguồn Hinbox/preview/click; không quy test sink thành popup đạt. Xem báo cáo G2 và evidence mới nhất.

### Đóng cổng G2 — 04/11/2026

G2 đạt cổng cơ bản với ngoại lệ gửi nhóm Zalo theo yêu cầu người dùng. Đã nghiệm thu gửi Messenger cá nhân/nhóm, Zalo cá nhân; có peer cá nhân/nhóm hai nền tảng; history giới hạn, resume, tự nhận bù mã hóa 317 giây không trùng, banner preview/click đúng chat. Không nâng dòng tổng M01 lên I3 cho gửi nhóm Zalo. Unknown không có provider ID cần đối chiếu; không cam kết history vượt giới hạn catch-up. Xem [evidence cuối](g2/implementation-2026-11-04.json). G3–G6 chưa tính hoàn thành.

### G3 đang triển khai — 04/11/2026

M04/M05/M06 có bộ PNG/TXT/PDF/MP4/M4A tại ba đích được xác nhận mở/phát đúng và 10 self round-trip. Album Zalo/Messenger thường, sticker Messenger và micro thật đã nghiệm thu; Messenger mã hóa chưa có album. Có emoji/received-sticker picker, quote/tombstone và sửa/reaction được đối chiếu chính chủ. Zalo sửa tin không hỗ trợ, không hiện nút. M16 có download lỗi/placeholder. Còn giới hạn peer coverage, catalog/search/GIF và các tổ hợp chưa thử; không nâng dòng tổng lên I3 chỉ từ một số đích. Xem trạng thái chốt dưới đây, [G3](G3.md) và [evidence](g3/evidence.json).

### Chốt cổng G3 cơ bản — 04/11/2026

Trạng thái cuối thay ghi chú đang triển khai ở trên: album hai nền tảng, sticker Messenger cá nhân và micro thật đã được người dùng xác nhận; phép thử cuối xác minh cả nội dung sửa và ❤️ Messenger mã hóa trên app chính chủ, sau đó gỡ/thu hồi. Zalo sticker bỏ qua theo chỉ dẫn mới. G3 đạt cổng cơ bản theo capability; [biên bản](g3/ACCEPTANCE.md) ghi giới hạn và các tổ hợp chưa thử, không coi tất cả dòng tổng là I3.

| Dòng | Phần sản phẩm được nghiệm thu | Phần dòng tổng còn thiếu |
|---|---|---|
| M04/M05 | Gửi 5 loại × 3 đích, tải/preview/cache, album Messenger thường/Zalo, hủy theo khả năng | Không gửi nhóm Zalo; không album mã hóa; chưa đủ mọi peer/tổ hợp lỗi thực tế |
| M06 | M4A gửi/phát, MediaRecorder MP4 tổng hợp và micro thật nghe trước | Peer audio chưa đủ; chưa gửi tiếng nói riêng của người dùng |
| M07 | Emoji và received-sticker picker; sticker mã hóa nhận/gửi/mở đúng | Sticker Zalo không thử; catalog/search/GIF còn G4 |
| M08/M12 | Quote đúng tin gốc; thu hồi/tombstone ở ba đích thử | Chưa xác minh mọi định dạng quote và quyền thu hồi nhóm |
| M09/M11 | Reaction thêm/đổi/gỡ; sửa Messenger, native/SDK và đối chiếu chính chủ mã hóa | Không sửa Zalo; actor list aggregate-only và edit chưa ánh xạ thread còn giới hạn |

Ma trận ban đầu vẫn là mốc lịch sử. Với các dòng G3 tổng chưa đủ toàn bộ tổ hợp, trạng thái hiện tại là **I2 có các phạm vi nghiệm thu cục bộ nêu trên**, không phải I0; M07/M10/S03 có phần việc chung tiếp tục G4. Chưa gán I3 cho toàn bộ một dòng chỉ từ ca thành công ở một đích.


Bổ sung G3 04/11: M04–M06 tự tải media hiển thị và thẻ tệp có tải/mở thư mục; trạng thái sent/delivered/read lấy receipt thật; mở chat foreground tự đọc, nhận diện Zalo self từ thiết bị khác theo UID; lưu media không quota tổng và mặc định không tự dọn. Đã có triển khai, cần đối chiếu native theo tiêu chí mới trong PLAN; không tự nâng mức nghiệm thu tổng.


### Cập nhật phạm vi và tiến độ 04/11 — G3 bổ sung/G3.5

| Phạm vi | Tình trạng hiện tại | Nghiệm thu còn thiếu |
|---|---|---|
| Cuộn cuối, tự đọc foreground, receipt icon, Zalo self UID | Có code, kiểm tra UI/Rust; một phần native có evidence | Không suy ACK ra delivered/read; coverage tùy sự kiện provider |
| Media tự tải, thẻ tệp/context menu, kho không quota tổng và mặc định giữ | Có code và kiểm thử; cấu hình native đã kiểm tra | Không cố tình làm đầy ổ đĩa người dùng; mở/lưu thư mục cần đối chiếu thêm |
| Nhiều loại/nhiều lần reaction Zalo, gỡ một loại và tooltip | I2, có event dedup/count và clear/restore theo SDK | Cộng dồn/clear-selective live, độ đầy đủ lịch sử reaction |
| Tự nạp trang khi cuộn lên, gom cụm 5 phút theo sender | I2, UI/logic và browser fixture; giữ thao tác từng ID | Đối chiếu trải nghiệm native/live của luồng mới |
| Đồng bộ lịch sử Zalo từ điện thoại | I2 theo phần khớp **G3.5**: 54 điểm đối soát/3 nhóm có sẵn, 35.096 tin mới, nhập lại +0, không tạo hội thoại/đổi unread | 88.913 dòng chưa khớp; chưa đủ cá nhân/sender remote/media bytes và UI khởi tạo mobile sync; xem [importer](g35/IMPORT.md) |

M02 listener/local paging không đồng nghĩa mobile/cloud sync. G3.5 tách từ khoảng thiếu G5 để làm trước G4; phần chưa giải mới quay lại G5, không tính trùng thời lượng hoặc nâng trạng thái từ tài liệu upstream. Xem [G3.5](G3.5.md) và [STATUS](STATUS.md).
