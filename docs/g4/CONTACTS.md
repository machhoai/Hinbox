# G4.2 — Danh bạ Zalo, 08/11/2026

## Đầu ra

Đã triển khai connector → protocol v2 → SQLite schema 12 → IPC → màn hình Danh bạ. Luồng sản phẩm:

1. Đăng nhập Zalo; danh bạ tự tải trên worker/phiên đang dùng. Màn hình Danh bạ chọn tài khoản và hiển thị cache, kể cả bạn chưa có chat.
2. Tìm theo tên hiển thị/tên gốc trong toàn bộ cache của tài khoản, không chỉ 50 mục đang hiển thị; tìm không phân biệt hoa/thường Unicode. Có phân trang local 50 mục, làm mới, thời điểm đồng bộ gần nhất, trạng thái tải/rỗng/lỗi/offline và điều hướng bàn phím.
3. Chọn bạn mở đúng chat `(account,sourceId,user)` đã có hoặc tạo chat mới. Không tạo tin, outbox, notification/unread hoặc thời gian hoạt động giả. Preview/thứ tự/draft/unread hiện có giữ nguyên ở thao tác mở trong DB; sau khi hiển thị chat, chính sách đọc G3 hiện hành vẫn áp dụng.
4. Avatar dùng cache G3.5 và protocol ảnh nội bộ, tải theo vùng nhìn bằng local contact ID; xem danh bạ không tạo hội thoại chỉ để lấy ảnh.

G4.2 không có tra cứu số, gửi lời mời, đổi biệt danh hoặc các thao tác quan hệ của G4.3–G4.5. Phân biệt trường `displayName` với biệt danh đã xác minh; không đoán alias từ khác biệt hai tên.

## Độ đầy đủ và xử lý lỗi

- Tải `getAllFriends(200,page)` từ trang 1, vượt giới hạn helper cache tên cũ 10 trang. Trang ngắn/rỗng kết thúc lượt nguồn. Tối đa 500 trang, timeout mỗi request 20 giây; trang không tiến triển hoặc chạm giới hạn thành failed, không complete giả.
- Host tạo UUID của lượt, nhận page có ACK sau commit, kiểm tra account/request/sequence/payload và lưu staging. Chỉ thay membership sau khi lượt nguồn kết thúc thành công, trong một transaction. Trùng ID được gộp theo tài khoản + ID nguồn; giữ local UUID qua các lần tải.
- Lỗi/mất mạng/hủy worker/restart hoặc quá 60 giây không tiến triển giữ snapshot trước, bỏ staging; phản hồi muộn của lượt cũ không ghi đè lượt mới. Khởi tạo lượt mới và xóa staging cũ cũng ở cùng transaction.
- Tài khoản cũ vẫn xem cache offline; chỉ tài khoản gắn phiên Zalo hiện tại mới làm mới. Chưa triển khai nhiều phiên Zalo đồng thời (phần riêng của G4). Mutation chat đi qua outbox hiện hành, không gửi trực tiếp từ danh bạ.
- Không tự xóa message/hội thoại khi bạn biến mất khỏi snapshot. Chỉ bỏ khỏi membership danh bạ ở lần tải nguồn thành công. Nguồn không có total/cursor completeness: hoàn tất API không chứng minh tất cả bạn của app chính chủ đều được cung cấp; cần đối chiếu riêng.
- Public DTO không có source ID, số điện thoại, cookie/IMEI, private URL hoặc payload lỗi upstream. Cache/dữ liệu theo namespace tài khoản. Schema additive, không thay đổi message ID hoặc migration cũ.

## Kết quả kiểm chứng

| Lớp | Kết quả |
|---|---|
| Node G4 | 16 tests đạt, gồm 4 ca stream mới: trên 10 trang, no-progress/cap, payload/lỗi riêng tư, abort/timeout và phản hồi muộn. |
| Rust | 66 tests đạt, trong đó 7 ca contacts mới: snapshot transaction, dedup, namespace/search/paging, mở chat/giữ draft, invalid/replay, restart, migration 11→12 và actor-worker thật với dữ liệu tổng hợp. |
| UI | `pnpm check`: 106 tests/27 files đạt; 7 ca ContactsPane và 1 ca avatar mới. Sau chỉnh cuối chạy lại 22 tests liên quan đạt. |
| Chất lượng | Lint, TypeScript, build, Clippy `-D warnings` đạt. Build còn cảnh báo chunk lớn của UI/emoji hiện có. |
| Native migration | Máy đang chạy có schema 7 trước nâng cấp, đã sao lưu SQLite nhất quán vào vùng ignored. Sau nâng lên 12, quick_check `ok`, foreign key 0 lỗi; đối chiếu theo ID không thiếu message/hội thoại thật từ backup. Unit test bổ sung riêng migration 11→12. |
| Live đọc danh bạ | Sau khi người dùng đăng nhập Zalo: 182 bạn, trang nguồn 1 ngắn hơn 200, state `ready`, không lỗi/staging/trùng khóa; 182 bạn vẫn hiện diện trong DB sau lượt rebuild/restart ứng dụng. |
| Native UI | Đã xem màn hình danh bạ offline trong theme tối, có tài khoản, ô tìm, trạng thái cache và khóa làm mới khi chưa kết nối. Kiểm tra UI tiếp bị người dùng dừng bằng Esc; không tiếp tục input sau đó. |

[Evidence đã lọc](g42-evidence.json). Các truy vấn native dùng `databaseFile` canonical do app báo; không dùng đường dẫn logical `dataDir` làm bằng chứng vì Windows packaged-app virtualization có thể trỏ sang kho khác. Backup/session/ảnh chụp/dữ liệu riêng không đưa vào Git.

## Trạng thái nghiệm thu và phần còn chờ

**Đã triển khai; có bằng chứng tải danh bạ live, chưa gán I3 cho toàn bộ G4.2.** Cần đối chiếu 182 bạn và mẫu tên/avatar với app chính chủ, thử tài khoản có nhiều trang nguồn thật, xác nhận native tìm/phân trang/mở chat cũ/mới và cache offline sau ngắt phiên. Các ca tương ứng đã có kiểm thử tự động; không dùng fixture thay live. Chưa kiểm tra đủ cả sáng/tối trên danh bạ có dữ liệu thật. Không yêu cầu số điện thoại để tiếp tục nghiệm thu phần đọc này.

## Phần đọc lời mời và nghiệm thu ngày 09/11/2026

- Schema 13 bổ sung snapshot riêng theo tài khoản và chiều Đã nhận/Đã gửi. Mở mục để xem cache và bấm **Làm mới lời mời** để tải từ Zalo. Thông tin gồm tên, lời nhắn và thời gian khi có. Avatar và mở chat dùng cùng ID nội bộ với danh bạ. Lượt lỗi hoặc phản hồi muộn giữ bản lưu trước.
- Bản desktop chính báo lỗi SQLite trước khi hoàn thành nâng schema. Bản desktop kiểm thử chạy với hồ sơ tách riêng, dùng phiên Zalo do người dùng đăng nhập bằng QR. Native tải 157 bạn, kiểm tra tìm theo tên, phân trang local, sáng/tối, mở và dùng lại chat theo cùng ID và xem cache offline. Một lượt làm mới lỗi giữ 157 mục, lần thử lại sau kết nối trả thành công với 157 mục.
- Hai API lời mời trả thành công với 5 mục đã nhận và 0 mục đã gửi. Native hiển thị ảnh đại diện cho cả 5 mục và vẫn đọc được danh sách sau ngắt kết nối. Bấm một lời mời mở chat và xác nhận hội thoại không có tin mới, preview hoặc unread do thao tác mở tạo ra. SQLite hồ sơ thử trả `quick_check=ok`, 0 lỗi khóa ngoại và 0 mục outbox.
- Còn đối chiếu số lượng/tên/avatar và lời mời với Zalo chính chủ, giải thích chênh lệch với 182 bạn ở lượt trước, thử danh bạ có nhiều trang nguồn, thử danh sách đã gửi có dữ liệu và xác minh ý nghĩa lỗi 112. Lượt trả rỗng thành công không chứng minh trường hợp lỗi 112.

## Phân trang live và giới hạn tần suất — 09/11/2026

- Dùng phiên Zalo kiểm thử đã lưu, đọc theo cỡ trang 50 trả **50 + 50 + 50 + 7 = 157 ID duy nhất**. Tập ID và tên hiển thị trùng với lượt đọc cỡ trang 200. Đây là kiểm tra phân trang thật của API. Ứng dụng giữ cỡ trang 200.
- Zalo có lúc trả HTTP 429 không kèm `Retry-After`. Trang thứ tư trả thành công khi thử lại một lần sau 12 giây. Connector dùng lại các trang vừa tải cho cache tên lúc khởi động và áp một lần thử lại có giới hạn cho trang bị 429. Nếu vẫn lỗi, host giữ snapshot trước. Worker sản phẩm sau sửa tải lại 157 bạn qua đúng luồng protocol. Kiểm thử tự động kiểm tra cả hai kết quả thử lại.
- Người dùng đối chiếu trên Zalo chính chủ và xác nhận **157 bạn**, khớp API, và **24 lời mời đã nhận**. Probe cùng phiên kiểm thử trả 47 mục từ `getFriendRecommendations()`, gồm 42 gợi ý (loại 1) và 5 lời mời (loại 2). Chênh lệch nằm ở dữ liệu endpoint trả về. Giao diện Đã nhận ghi rõ Zalo có thể chỉ cung cấp một phần lời mời. Cần tìm nguồn danh sách đầy đủ.
- Danh sách đã gửi trả HTTP 200 với 0 mục ở lượt này. Lỗi 112 và danh sách đã gửi có dữ liệu vẫn cần đối chiếu.

Lượt kiểm chứng tiếp theo dùng phiên kiểm thử đã lưu và lặp lại đúng kết quả: 5 lời mời đã nhận trong 47 mục từ endpoint, 0 đã gửi qua HTTP 200. Người dùng xác nhận lại 24 mục Đã nhận trên Zalo chính chủ. Chưa có bằng chứng về endpoint đọc đủ 24 mục hoặc mẫu Đã gửi có dữ liệu. Giữ lỗi 112 là lỗi chưa xác định thay vì chuyển thành danh sách rỗng.
