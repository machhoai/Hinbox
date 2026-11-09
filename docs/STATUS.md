# Tiến độ Hinbox

## G4.2 — Danh bạ theo nền tảng, 09/11/2026

Trang Danh bạ có tab **Zalo** và **Messenger**, hỗ trợ phím mũi tên/Home/End và bộ chọn tài khoản riêng từng nền tảng. Zalo có Bạn bè, Đã nhận, Đã gửi và mở chat. Messenger có Đã nhận và Đã gửi ở chế độ đọc, làm mới và cache offline. Danh bạ bạn bè Messenger cùng mở chat từ lời mời vẫn chờ xác minh đầy đủ.

Đã tích hợp bộ đọc lời mời Messenger vào worker sản phẩm → protocol → SQLite → IPC → React. Native trên hồ sơ thử riêng tải thành công **152 Đã nhận / 59 Đã gửi**, khớp lượt đối chiếu Facebook, và vẫn hiển thị cache sau ngắt kết nối. Chuyển sang tab Zalo giữ đúng nền tảng/tài khoản và 157 bạn. Đã xem giao diện sáng/tối. Worker giới hạn thời gian, số mục và kích thước; chỉ thay snapshot khi đọc hết trang và kiểm tra dữ liệu thành công.

Trong nghiệm thu phát hiện dòng ngoài JSON làm worker Messenger đóng kết nối. Sidecar sản phẩm dùng writer riêng cho protocol và chuyển các lần in stdout khác sang thiết bị bỏ qua trước khi khởi tạo thư viện. Sau sửa, luồng native tải hai danh sách đạt. Kho SQLite chính vẫn cần phục hồi như mục bên dưới, các ca live ở lượt này dùng hồ sơ G4.2 riêng. Xem [G4](G4.md).

Kiểm tra sau tích hợp: `pnpm check` đạt với 109 UI tests cùng G0/G2/G3/G4. 71 Rust tests đạt khi chạy tuần tự. Go tests/build và phép thử trực tiếp bộ đọc sản phẩm đạt. SQLite của hồ sơ thử có `quick_check=ok`, 0 lỗi khóa ngoại và 0 mục outbox.

**G4.2 chưa nghiệm thu tổng.** Các mục còn mở gồm nguồn đọc đủ 24 lời mời Đã nhận Zalo (hiện API trả 5), ca Đã gửi Zalo có dữ liệu và lỗi 112, đối chiếu đủ danh bạ Messenger (340 ID hợp lệ so với 417 trên Facebook), mở chat cũ/mới Messenger và phục hồi kho SQLite chính. Phần đọc lời mời Messenger đã tích hợp và nghiệm thu trong phạm vi hồ sơ thử.

## G4.2 — phân trang và phục hồi, 09/11/2026

- **Zalo:** Bốn trang nguồn (50/50/50/7) trùng 157 ID và tên hiển thị với lượt cỡ trang 200. Người dùng đối chiếu Zalo chính chủ có 157 bạn và 24 lời mời đã nhận. Endpoint trả 5 lời mời và 42 gợi ý, nên Đã nhận hiển thị giới hạn độ đầy đủ. Danh sách đã gửi trả 0 qua HTTP 200. Sửa HTTP 429 bằng tái sử dụng trang khởi động và thử lại trang đang tải một lần. Chờ nguồn đầy đủ cho Đã nhận, mẫu Đã gửi có dữ liệu và lỗi 112. [Kết quả Zalo](g4/CONTACTS.md).
- **Facebook:** Probe chỉ đọc trên phiên connector lấy đủ 152 Đã nhận qua 11 trang và 59 Đã gửi qua 6 trang, khớp giao diện chính chủ. Danh sách Bạn bè đến trang cuối với 340 ID hợp lệ và 3 hàng có ID không hợp lệ, chưa khớp 417. Đã đối chiếu 1 hội thoại thường và 15 hội thoại E2EE theo ID. Còn xác minh độ đầy đủ danh bạ, mở chat và tạo đích mới, rồi tích hợp vào Hinbox. [Kết quả Facebook](G4.md).
- **SQLite desktop:** Đã lưu riêng các tệp gốc và WAL/SHM hiện có. Khôi phục trực tiếp chỉ cho hàng không xác định được bảng. Đã tạo ứng viên schema 13 từ backup hợp lệ, giữ toàn bộ tin/hội thoại/bản nháp thật của backup. Chạy importer với gói Zalo đã lưu mới nhất tương thích trên bản sao ứng viên: 124.136 trùng, 6 thêm, 1 loại; sau nhập có 124.150 tin Zalo và 537 tin Messenger, `quick_check=ok`, 0 lỗi khóa ngoại. Báo cáo ngày 08/11 ghi 124.798 và 2.548, nên ứng viên chưa thay thế kho chính.

## G4.2 mở rộng — cập nhật 09/11/2026

- **Zalo:** Đã thêm hai mục Đã nhận/Đã gửi trong Danh bạ, đọc và làm mới riêng từng mục, giữ cache khi lỗi hoặc offline. Dùng lại ID liên hệ, cache avatar và luồng mở chat. Schema 13. Phiên live trên bản desktop kiểm thử riêng trả **157 bạn, 5 lời mời đã nhận và 0 lời mời đã gửi**. Danh sách đã gửi lần này trả thành công. Chưa xác minh nghĩa lỗi 112, độ đầy đủ của các endpoint hoặc chênh lệch với lượt 182 bạn trước đó. Xem [CONTACTS](g4/CONTACTS.md).
- **Messenger:** Probe chỉ đọc `GetContactsTask` với giới hạn 20/100 trả 19/99 liên hệ khác tài khoản hiện tại. Cả 99 có quan hệ chưa xác định, và 19 mục của lượt đầu đều có trong lượt sau. Ba truy vấn chi tiết theo ID trả `CONTACT_OF_VIEWER`, chưa có bằng chứng `FACEBOOK_FRIEND`. Chưa có cursor hoặc nguồn lời mời đã xác minh. Chưa tích hợp danh bạ/tìm tên/mở chat Messenger từ danh bạ. Audit nguồn pin mở rộng lên 48 tệp. Xem [G4](G4.md).
- Cơ sở dữ liệu desktop chính báo SQLite `database disk image is malformed` khi mở. Các phép thử native dùng hồ sơ riêng và phiên Zalo người dùng đăng nhập bằng QR. Cần xử lý kho chính và đối chiếu ứng dụng chính chủ trước khi nghiệm thu tổng.

## Xác minh connector cho G4.2 mở rộng — 08/11/2026

Theo yêu cầu mới, phạm vi dự kiến G4.2 gồm **bạn bè, tìm theo tên, danh sách lời mời đã nhận/đã gửi và click mở chat cũ hoặc khởi tạo đích chat mới trên Zalo/Messenger**. Đây là cập nhật phạm vi và kết quả rà nguồn, **chưa triển khai phần mở rộng**. Việc gửi/chấp nhận/từ chối/thu hồi lời mời vẫn ở G4.4; tra số Zalo vẫn ở G4.3. Phần đọc lời mời Zalo được đưa sớm từ G4.4 lên G4.2 để tránh làm hai lần. Tin nhắn chờ/spam ở G4.7–G4.8 không phải lời mời kết bạn.

### Phiên bản và cách kiểm chứng

- Messenger: module ứng dụng dùng `replace` tới `research/upstream/mautrix-meta`, HEAD `a43d6ac3f831940a50a0810075756b7c9dd34831`; checkout không có thay đổi tracked. Kiểm tra task, bảng contact/search, enum quan hệ, bridge start-chat và dispatcher của sidecar đang dùng.
- Zalo: `zca-js` 2.2.0, nguồn đã khóa tại `2a7e360257dfe98e2eb48dc46bbf389834be7e0b`; kiểm tra lại type/API lời mời và đường mở chat đang triển khai.
- `pnpm g4:audit` đạt, xác minh 45 hash thuộc snapshot G4.1 hiện có. Những tệp Messenger contacts/search/startchat vừa đọc thêm chưa được bổ sung vào snapshot 45 tệp; không diễn giải kết quả audit thành kiểm thử live hoặc hash coverage cho toàn bộ phần rà mới.
- Lượt này chỉ đọc mã và cập nhật tài liệu; không gọi API live mới, không tạo thread remote, không gửi tin/lời mời hoặc thay đổi quan hệ. Các mục Messenger dưới đây mới là bằng chứng nguồn, chưa gán C2 hoặc nghiệm thu ứng dụng.

### Kết quả theo chức năng

| Chức năng | Bằng chứng connector | Kết luận cho G4.2 |
|---|---|---|
| Bạn bè Messenger | `GetContactsTask` (label `452`) có duy nhất `Limit`, không có cursor/page trong struct. `LSDeleteThenInsertContact` và `LSVerifyContactRowExists` có tên, avatar, ID và `ContactViewerRelationship`; enum `FACEBOOK_FRIEND=3` khác `CONTACT_OF_VIEWER=2`, `SOFT_CONTACT=4`. Không thấy đường gọi `GetContactsTask` trong bridge/sidecar hiện tại ngoài định nghĩa task. | Có dữ liệu để nhận diện **bạn Facebook trong những contact nguồn trả về**, chưa chứng minh lấy đủ toàn bộ bạn bè. Cần thử task có giới hạn/đối soát app chính chủ và xác minh cơ chế lấy tiếp. Không lấy danh sách chat, mọi contact hoặc kết quả tìm kiếm làm danh sách bạn đầy đủ; không xóa snapshot cũ từ lượt chưa chứng minh đủ. |
| Tìm tên Messenger | `SearchUserTask` (`30`/secondary `31`) và `MetaClient.SearchUsers` trả `LSInsertSearchResult`; upstream tìm cả contact, non-contact, group, page và loại Instagram. | Có đường tìm remote theo tên, **không phải API liệt kê bạn bè**. Yêu cầu tìm trong danh bạ sẽ dùng local cache sau khi có nguồn bạn bè đúng; không trộn kết quả remote người lạ vào mục Bạn bè. Chưa tích hợp vào sidecar/UI. |
| Lời mời kết bạn Messenger đã nhận/đã gửi | Rà các package Go không tìm thấy task/API/schema danh sách lời mời kết bạn Facebook. Enum quan hệ hiện có không có trạng thái pending hai chiều. `FriendshipStatus.IncomingRequest/OutgoingRequest` trong response media được dùng ở luồng Instagram, không chứng minh Facebook. `AcceptMessageRequestTask` là tin nhắn chờ, không phải lời mời kết bạn. | **Chưa xác minh được nguồn trong connector đã khóa; chưa thể cam kết tính năng này chỉ bằng tích hợp hiện tại.** Cần nghiên cứu bổ sung endpoint/payload/phân trang Facebook hoặc connector khác. Đây không phải kết luận nền tảng không thể làm. Khi chưa có nguồn, phải báo chưa hỗ trợ/chưa xác minh, không báo danh sách rỗng giả. |
| Mở chat Messenger cũ/mới | `MetaClient.ResolveIdentifier(createChat=true)` dùng `CreateThreadTask` (`209`), rồi `CreateWhatsAppDM`/`CreateWhatsAppThreadTask` cho E2EE. Sidecar hiện chỉ dùng `CreateThreadTask` trong tải lịch sử, chưa có lệnh mở chat từ contact/search. | Có cơ sở nguồn để triển khai theo ID; chưa có luồng sản phẩm cho danh bạ Messenger. Phải tìm lại thread cũ, xác minh mapping ID và thường/E2EE, xử lý lỗi tạo/không được nhắn, không phát sinh tin/unread/hoạt động giả. Không gọi nguyên wrapper rồi coi đã thành công: upstream còn ghi log lỗi tạo thread và vẫn dựng phản hồi chat; task E2EE có `BumpTimestampMS`, cần kiểm tra tác động khi chỉ mở chat. |
| Bạn bè/tìm tên/mở chat Zalo | G4.2 đã có `getAllFriends` phân trang, cache, tìm local và IPC `open_contact_chat`: tái sử dụng chat hoặc tạo đích chat local theo ID đúng tài khoản. | **Đã triển khai**; live trước đây tải 182 bạn. Click mở chat cũ/mới có code/tests, còn nghiệm thu UI live đầy đủ. Không tự gửi tin khi mở. |
| Lời mời Zalo đã nhận/đã gửi | `getFriendRecommendations().recommItems[].dataInfo.recommType=ReceivedFriendRequest(2)` là đã nhận, loại `1` là gợi ý; đã gửi qua `getSentFriendRequest()` map theo ID. Có tên/avatar và metadata lời nhắn/thời gian. Hai API không có tham số phân trang trong SDK; lỗi `112` ở sent-list vẫn cần xác minh live, không tự coi là rỗng. | Có hợp đồng nguồn và offline tests G4.1 để bổ sung phần đọc ở G4.2; chưa có worker/UI danh sách lời mời và chưa nghiệm thu live độ đầy đủ. Mở chat từ lời mời cần thêm đường nối sang hồ sơ/đích chat hiện có; không tự chấp nhận lời mời. |

### Nguồn kiểm tra và bước tiếp theo

Nguồn Messenger: [task contacts](../research/upstream/mautrix-meta/pkg/messagix/socket/contacts.go), [contact rows](../research/upstream/mautrix-meta/pkg/messagix/table/contacts.go), [enum quan hệ](../research/upstream/mautrix-meta/pkg/messagix/table/enums.go), [search rows](../research/upstream/mautrix-meta/pkg/messagix/table/search.go), [start-chat/search upstream](../research/upstream/mautrix-meta/pkg/connector/startchat.go), [task thread](../research/upstream/mautrix-meta/pkg/messagix/socket/threads.go), [sidecar hiện tại](../connectors/messenger-probe/product.go). Các liên kết `research/upstream` là checkout local phục vụ xác minh, không bảo đảm tồn tại trong bản clone không kèm research. Hợp đồng Zalo: [CONNECTOR-CONTRACT](g4/CONNECTOR-CONTRACT.md); ứng dụng danh bạ hiện có: [CONTACTS](g4/CONTACTS.md), [mở chat](../src-tauri/src/contacts.rs).

Đề xuất tiếp tục: triển khai phần đọc lời mời Zalo từ hợp đồng đã có; với Messenger cần một lượt probe chỉ đọc có giới hạn và bằng chứng quan hệ/độ đầy đủ trước khi xây màn hình Bạn bè. Nhánh lời mời Messenger giữ trạng thái nghiên cứu nguồn, không dùng message requests thay thế. Nghiệm thu phải phân biệt **nguồn có API → app đã tích hợp → live đúng và đủ**, không đánh dấu toàn bộ G4.2 mở rộng hoàn tất từ rà nguồn này.

## Sửa lỗi vận hành — 08/11/2026

Đã build lại Messenger và buộc build connector trước `pnpm desktop`; tách trạng thái khôi phục khóa/tải lịch sử, sửa tên người gửi qua metadata xác thực; chặn toast tin cũ và kiểm tra lại unread trước khi hiển thị. Sửa đường dẫn SQLite thật trên Windows và thống nhất WAL giữa native/importer/process con. Sau sự cố toàn vẹn trong lần sửa đầu đã giữ bản lỗi, phục hồi backup hợp lệ rồi nhập lại khi native đóng: **124.797 tin Zalo/395 hội thoại** từ gói đã tải. Sau mở lại, cả hai tài khoản connected; SQLite/khóa ngoại/dedup đạt, Messenger báo khóa lịch sử sẵn sàng. 107 UI/69 Rust/Go/G0–G4 và G3.5 tests đạt. Chưa chạy lại PIN mới, yêu cầu iPhone mới, kiểm đếm toast Windows hoặc nghiệm thu ổn định dài hạn. Xem [báo cáo sửa lỗi](BUGFIXES-2026-11-08.md).

## G4.2 — danh bạ Zalo, 08/11/2026

Đã triển khai danh bạ riêng theo tài khoản: tải từng trang qua kết nối Zalo hiện tại, staging/đối soát chỉ sau lượt thành công, cache offline, tìm tên toàn cache, phân trang local 50 mục, làm mới, mở chat cũ/mới bằng ID và dùng lại cache avatar. Schema 12; không tạo tin/unread/thời gian hoạt động giả khi mở chat. Sau người dùng đăng nhập Zalo, native đọc được **182 bạn/1 trang nguồn**, `ready`, không lỗi; SQLite/khóa ngoại đạt và không thiếu message/hội thoại thật so với backup trước nâng cấp. `pnpm check` đạt (106 UI, G0/G2/G3/G4); 66 Rust tests và Clippy đạt. Đã xem UI offline; Computer Use bị dừng bằng Esc nên các ca UI live tiếp theo chưa kiểm tra trực tiếp. Còn đối chiếu số lượng/tên/avatar với chính chủ, nhiều trang nguồn thật và nghiệm thu native các thao tác. **G4.2 đã triển khai, có live đọc, chưa nghiệm thu tổng.** Xem [CONTACTS](g4/CONTACTS.md), [evidence](g4/g42-evidence.json).

## G4.1 bắt đầu ngày 07/11/2026

Theo thống nhất của người dùng, các phần G3.5 còn thiếu tiếp tục được theo dõi riêng và không chặn bắt đầu G4; không đổi G3.5 thành đã nghiệm thu tổng. G4.1 đã đối chiếu phiên bản/pin hai connector, lập bảng API/payload/phân trang/sự kiện/lỗi và hợp đồng nội bộ cho danh bạ/lời mời Zalo; bổ sung kiểm thử SDK qua transport giả lập và audit 45 tệp nguồn. Chưa gán C2/live hoặc triển khai giao diện danh bạ/kết bạn. Người dùng đã cho phép các thao tác thử nhưng hiện không có số điện thoại/đối tác thử; có thể kiểm tra phần đọc bằng ID từ danh bạ/lời mời khi có phiên live. Ca tra số và mutation quan hệ giữ chờ, không chọn ngẫu nhiên người nhận. Xem [G4](G4.md), [hợp đồng G4.1](g4/CONNECTOR-CONTRACT.md) và [đánh giá G3.5 ngày 07/11](g35/ACCEPTANCE-2026-11-07.md).

## Chốt thay đổi ngày 05/11/2026

Bản chốt này tổng hợp toàn bộ thay đổi ứng dụng, connector, importer, migration, tài nguyên và kiểm thử đang có sau commit `da919cb`. Các kết quả cũ bên dưới là snapshot theo ngày, không thay thế trạng thái nghiệm thu mới nhất.

| Phần việc | Đã thực hiện | Còn chờ xác minh / giới hạn |
|---|---|---|
| Đồng bộ lịch sử Zalo iPhone | Giải định danh user/group qua API, nhập vào inbox chính, tạo hội thoại mới khi không trùng, dedup, giữ hướng tin/người gửi; luồng một nút gửi yêu cầu → xác nhận điện thoại → tải/nhập; sửa đường dẫn khi chạy `pnpm desktop`, timeout và lỗi giao diện | Người dùng đã xác nhận thấy tin cũ đúng người/nhóm. Chưa chứng minh bản export chứa mọi tin từng có; media bytes và nội dung riêng vẫn có giới hạn. Xem [G3.5](G3.5.md), [IDENTITY](g35/IDENTITY.md), [SYNC-CWD](g35/SYNC-CWD.md) |
| Phiên tài khoản | Tự nối lại Messenger/Zalo lúc mở app và sau lỗi tạm thời; yêu cầu đăng nhập khi mất/hỏng phiên; Messenger dùng browser mặc định, giữ cookie trong hồ sơ riêng | Chrome đã kiểm tra; đăng nhập thật trên các browser khác và ổn định dài hạn chưa phủ hết. Xem [ACCOUNT-LIFECYCLE](g2/ACCOUNT-LIFECYCLE.md) |
| Avatar và dữ liệu thật | Avatar hội thoại/người gửi hai nền tảng, cache theo namespace, fallback/retry có giới hạn; migration 9–11; bỏ giao diện/dữ liệu mẫu, RPC nạp mẫu và fixture khỏi bundle | Một số hồ sơ/nhóm không trả ảnh; đổi/gỡ avatar và URL hết hạn còn ca live. Fixture chỉ còn trong kiểm thử. Xem [AVATARS](g35/AVATARS.md) |
| Ảnh `.bin` Zalo | Nhận diện JPEG XL bằng nội dung, giải mã PNG cục bộ, tải tự động khi xem chat; sửa cache giữ bản gốc; cache mất tệp được đưa về chờ tải | Đã kiểm tra native, còn xác nhận trực quan từ người dùng. Có giới hạn kích thước giải mã/tệp, JPEG XL động lấy khung đầu. Xem [BIN-IMAGES](g35/BIN-IMAGES.md) |
| Lịch sử Messenger | Tự tải nền về mốc một tháng sau PIN hoặc khôi phục phiên lịch sử; phân trang web/mã hóa, chống cursor đứng yên; tách thumbnail nhúng quá lớn khỏi descriptor tải để tránh ngắt connector | Bản mới đã nạp, lượt tải nền đã bắt đầu; chưa nghiệm thu đủ một tháng trên tài khoản thật. Chỉ lấy được phần Meta cung cấp và các hội thoại đã khám phá. Xem [MONTH-HISTORY](g2/MONTH-HISTORY.md) |
| Thư viện media | Ảnh/video/âm thanh/sticker dạng grid, tệp dạng list; bỏ tên/trạng thái ở ô grid và bỏ tổng số lượng; phân trang riêng theo loại, cuộn lấy thêm, dedup, loading/retry, làm mới thumbnail, mở xem media trực tiếp | Cuộn lấy thêm từ kho local đã đồng bộ; không tự vượt giới hạn lịch sử máy chủ. Không còn giới hạn tìm media trong 100 tin gần nhất |
| Emoji/GIF | Bộ chọn emoji có tìm kiếm, nhóm, gần đây và chọn màu da; render emoji trong chat; bộ chọn GIPHY có preview, hủy, tải GIF gốc và staging; nhận GIF Zalo; nhận diện reaction keycap/chuỗi Unicode Messenger | GIPHY cần API key người dùng; gửi/nhận GIF thật chưa phủ hết. Artwork Apple có điều kiện giấy phép riêng, chưa chốt quyền phân phối thương mại. Xem [EMOJI](EMOJI.md), [GIF](GIF.md) |
| Composer và trình bày chat | Nháp tự lưu; Enter gửi, Ctrl+Enter xuống dòng, không gửi khi IME composition; input tự tăng chiều cao; media/ghi âm/GIF/sticker có khay xem trước, nút gửi chung; giữ phần còn lại khi queue lỗi và nháp gõ trong lúc gửi; nhãn ngày, preview nhóm có tên người gửi/“Bạn” | Các hành vi mới đã có kiểm thử; không thay nghiệm thu live media trước đó bằng mock. Xem [COMPOSER](COMPOSER.md) |

Kiểm tra trước khi chốt Git được chạy lại cho trạng thái hiện tại; kết quả ghi trong mục bên dưới. Không đưa cookie, PIN, database/cache người dùng, bản export iPhone hoặc log riêng trong `.g0/.g2/.g35` lên remote. Không gửi thêm tin/reaction để thực hiện lượt chốt này.

### Kiểm tra bản chốt 05/11

- `pnpm check`: lint, TypeScript/build, 98 UI tests (26 files), 12 G0, 16 G2 và 18 G3 đều đạt. Build còn cảnh báo kích thước chunk do tài nguyên emoji/UI; chưa có installer.
- Rust: 59 tests đạt, `cargo clippy --all-targets -- -D warnings` đạt.
- Connector Go: `go test ./...` đạt; binary Messenger đã được build và nạp ở lượt triển khai, artifact build không đưa lên Git.
- G3.5: 18 Node tests và 13 Python tests đạt, gồm đường dẫn cwd, listener dùng chung, mapping/Unicode và vòng đời transfer.
- `git diff --check` đạt; rà soát 152 tệp thay đổi hiện hữu trước khi bổ sung bản tổng hợp không phát hiện mẫu credential hoặc tệp dữ liệu riêng; các thư mục runtime/cache/build vẫn bị ignore.

### Trạng thái nghiệm thu

G0–G2 giữ cổng cơ bản đã đạt, G3 giữ cổng media cơ bản. G3.5 đã đạt lịch sử/định danh trong phạm vi bản iPhone nhận được, vẫn giữ các ngoại lệ còn thiếu; không nâng thành tương đương toàn bộ Zalo chính chủ. Một số hạng mục emoji/GIF/composer của G4 đã triển khai sớm, chưa coi toàn bộ G4 hoàn thành. Lịch sử Messenger một tháng và các bổ sung giao diện mới chưa có xác nhận live đầy đủ từ người dùng.

**05/11 — lịch sử Messenger/thư viện media:** đã triển khai tải nền về mốc một tháng sau khôi phục PIN/phiên lịch sử; phân trang web/mã hóa, không giới hạn 20 tin/50 hội thoại trong lượt này. Thông tin chat bỏ số lượng, có truy vấn media riêng, cuộn tải tiếp và xem media trực tiếp. Đã sửa lỗi native từ chối descriptor ảnh lịch sử có thumbnail nhúng quá lớn; connector mới đã nạp và bắt đầu tải nền. `pnpm check` đạt (98 UI), 59 Rust tests/Clippy và Go tests/build đạt; các phần bổ sung được build/test lại riêng. Chờ đối chiếu lịch sử một tháng trên tài khoản thật. Xem [chi tiết](g2/MONTH-HISTORY.md).

**05/11 — ảnh Zalo `.bin`:** xác định ảnh thực tế là JPEG XL; đã bổ sung giải mã PNG cục bộ, tự tải `.bin` khi xem hội thoại và sửa ảnh đã cache. Một lượt native chuyển được 32 tệp; lượt sau không còn ảnh JPEG XL trong mẫu `.bin` Zalo, chỉ còn âm thanh. Cache mất tệp được đưa về chờ tải; lượt native cuối hoàn tất không lỗi. Chưa có xác nhận trực quan của người dùng. `pnpm check`, Rust tests và Clippy đạt. Xem [chi tiết](g35/BIN-IMAGES.md).

**05/11 — sửa đồng bộ bản pnpm desktop:** đã cố định đường dẫn job theo module/gốc dự án, tách bước gửi yêu cầu/chờ iPhone và giới hạn chờ chuẩn bị. Người dùng đã nhận và xác nhận trên iPhone; lượt thật tải 22.455.076 byte, xử lý 124.143 bản ghi và native báo complete, không lỗi. Avatar bổ sung URL dự phòng/metadata không đổi, retry có giới hạn và tooltip lý do; nhóm không trả ảnh hoặc ảnh không đọc được vẫn fallback. Schema 11; xem [báo cáo và evidence](g35/SYNC-CWD.md).

**05/11 — bỏ dữ liệu mẫu khỏi sản phẩm:** đã gỡ chế độ xem mẫu/nút nạp mẫu, tin/media/thành viên/avatar minh họa và kiểm tra connector giả khỏi giao diện; bỏ RPC nạp mẫu và tài nguyên fixture khỏi bundle. Schema 10 chỉ xóa bản ghi có cờ fixture, giữ dữ liệu thật kể cả tên/nội dung có chữ “mẫu” hoặc “test”. Trên máy hiện tại đã sao lưu trước khi dọn 2 tài khoản/3 hội thoại/3 tin mẫu; đối chiếu sau nâng cấp xem [evidence](g35/no-demo-evidence.json). Fixture tự động chỉ giữ trong bộ kiểm thử. `pnpm check` đạt (81 UI cùng G0/G2/G3), 52 Rust tests/Clippy đạt; kiểm thử App 10 ca được chạy lại sau dọn ghim mẫu.

**05/11 — avatar G3.5:** đã hiển thị ảnh thật hội thoại/người gửi Zalo/Messenger, cache có namespace, chỉ tải khi xem và fallback. Native tám mẫu cá nhân/nhóm × conversation/sender × hai nền tảng mở được; 29/29 ảnh cache giữ qua restart. Schema 9 không mất message/hội thoại cũ, SQLite/khóa ngoại đạt. Kiểm thử: 72 UI, 50 Rust/Clippy, Go tests/build, G0/G2/G3 và G3.5 đạt. Còn nghiệm thu live đổi/gỡ ảnh và URL hết hạn; xem [báo cáo](g35/AVATARS.md). Không đánh dấu tổng G3.5 hoàn tất.

**05/11 — tự kết nối tài khoản:** đã sửa startup tự khôi phục phiên Messenger/Zalo, bỏ ngưỡng dừng sau 5 lỗi tạm thời, yêu cầu đăng nhập khi thiếu/hỏng/bị từ chối phiên. Messenger dùng trình duyệt HTTPS mặc định Windows thay Edge cố định. Native đã tự connected cả hai sau khởi động lại và sau mô phỏng worker dừng bất thường ở từng nền tảng. `pnpm check` đạt (64 UI/12 G0/16 G2/13 G3), Rust 45 tests, Go tests/build đạt. Chrome mặc định đã kiểm tra launch; Firefox/Chromium khác chưa đối chiếu đăng nhập thật. Xem [báo cáo](g2/ACCOUNT-LIFECYCLE.md).

**Kết quả mới nhất 05/11 — G3.5:** đã giải ID qua API Zalo và đưa toàn bộ bản export iPhone vào inbox chính: 124.130 bản ghi/393 hội thoại, một tin thu hồi giữ nguyên. Luồng một nút đã qua live tự động, vẫn kết nối, lặp +0; người dùng xác nhận tin cũ đúng người/nhóm. Cổng lịch sử/định danh đạt trong phạm vi bản export nhận được. Chưa tuyên bố mọi byte media/định dạng/tin từng tồn tại trên điện thoại được phục hồi; xem [báo cáo hiện tại](g35/IDENTITY.md).

G3.5 — góp ý tiếp theo 05/11: đã rút gọn còn một thao tác đồng bộ, tự nhập sau tải, nhận dữ liệu trên socket Zalo hiện tại và tách SQLite importer khỏi actor live. Lượt iPhone xác nhận đã tải được dữ liệu trong khi Zalo vẫn connected; lỗi giới hạn proof sau import lớn được sửa và nhập lại từ tệp vừa tải. **Hiển thị đầy đủ mọi hội thoại/tin trong inbox chính chưa đạt, vẫn là mục tiêu bắt buộc**, không nghiệm thu kho nghiên cứu thay mục tiêu này. [Chi tiết](g35/DESKTOP.md).

Cập nhật mới nhất **05/11/2026 — G3.5 chưa đạt mục tiêu toàn bộ**: đã phục hồi kho có bản sao gốc theo chấp thuận, tải bộ điện thoại mới, thêm luồng desktop và kho chỉ đọc schema 8. Nhập mới 3.697 tin, lưu riêng 120.367 bản ghi; nhập lại +0, giữ 62 hội thoại và preview/thứ tự/unread. ID phần lớn hội thoại/cá nhân chưa giải, media chưa có byte đầy đủ; chưa tạo hội thoại gửi/nhận mới. Cho phép tạo mới khi chứng minh không trùng thay giới hạn cũ. [Báo cáo hiện tại](g35/DESKTOP.md).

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
| G3.5 | Đạt lịch sử/định danh trong phạm vi bản iPhone nhận được; còn giới hạn nghiệm thu tổng | 124.130 bản ghi/393 hội thoại trong inbox chính, một tin thu hồi giữ nguyên; 788 user/86 group IDs xác minh; một nút tự động qua live, vẫn kết nối, lặp +0; người dùng xác nhận tin cũ đúng người/nhóm | Chưa chứng minh provider xuất mọi tin từng có trên iPhone; media bytes/định dạng riêng/reply/reaction; một số hồ sơ không trả tên; đóng gói reader và ca lỗi live đầy đủ |
| G4 | G4.2 có tab danh bạ Zalo/Messenger, chưa qua cổng tổng | Audit 48 tệp nguồn, 18 Node G4 tests. Schema 13. Native thử riêng đọc Zalo 157 bạn/5 đã nhận/0 đã gửi và Messenger 152 đã nhận/59 đã gửi, có cache offline | Zalo còn nguồn đủ lời mời và ca Đã gửi/lỗi 112. Messenger còn đủ danh bạ và mở chat. Kho SQLite chính còn phục hồi. G4.3–G4.10 theo PLAN |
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

Người dùng đã thấy thông báo Windows nhưng báo nguồn PowerShell và thiếu preview. Đã thêm AUMID CurrentUser Hinbox/WinRT toast, preview tên/nội dung tối đa 240 ký tự, tùy chọn ẩn nội dung; người dùng đã xác nhận banner có nội dung đúng và click mở đúng hội thoại. Không tự cấp quyền hoặc bật thông báo thay người dùng.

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
