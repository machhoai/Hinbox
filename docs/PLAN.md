# Kế hoạch Hinbox

**Chốt G4.2 ngày 10/11/2026: đã nghiệm thu có giới hạn trên hồ sơ sử dụng hằng ngày.** SQLite chính được sao lưu và bổ sung 60 tin thật từ backup; kiểm tra toàn vẹn/FTS/khóa ngoại và restart đạt. Native đạt danh bạ/tìm tên/phân trang/cache/mở chat Zalo và Messenger, kể cả thường/E2EE/đích mới và lời mời Messenger. Danh bạ hiện lưu 157 Zalo/341 Messenger; nguồn Messenger chưa chứng minh đủ 417 hồ sơ. Lời mời Zalo **tạm hoãn theo yêu cầu người dùng và quay lại sau**, không đánh dấu đã đạt. [STATUS](STATUS.md), [bằng chứng](g4/g42-daily-acceptance-2026-11-10.json).

## Điều chỉnh phạm vi G4.2 — 10/11/2026

Theo yêu cầu người dùng, **tạm hoãn chức năng lời mời kết bạn Zalo và quay lại ở lượt sau**. Các điểm theo dõi gồm danh sách đã nhận 5/24, đã gửi có dữ liệu và lỗi 112; các thao tác gửi/chấp nhận/từ chối/thu hồi vẫn thuộc G4.4. Đây là hạng mục hoãn, không đánh dấu đã nghiệm thu và không dùng làm điều kiện chặn chốt G4.2 trong lượt này. Giữ code/cache hiện có, chưa gỡ giao diện hoặc tự thực hiện thao tác quan hệ.

Bước chốt đã hoàn thành trên **hồ sơ sử dụng hằng ngày**; kết quả ghi trong STATUS và bằng chứng ngày 10/11. Giới hạn nguồn Messenger tiếp tục được công bố; nghiệm thu phần danh bạ đọc được không có nghĩa đã chứng minh đủ 417 hồ sơ.

Cập nhật mở chat Messenger ngày 10/11 — Đã bật Mở chat từ Bạn bè/Đã nhận/Đã gửi: tái sử dụng E2EE trước, tiếp đến chat thường theo ID đúng tài khoản; chưa có thì tạo đích E2EE local. Probe chỉ đọc xác minh ID/tên/JID và native đã qua cả ba loại đích cùng hai chiều lời mời. Không tạo thread remote hoặc gửi tin khi mở. Kiểm chứng độ đầy đủ nguồn và phục hồi SQLite chính tiếp tục chờ; xem [STATUS](STATUS.md).

Cập nhật G4.2 ngày 10/11 — Đã tích hợp Bạn bè Messenger với 340 hồ sơ đọc được, tìm tên toàn cache, phân trang 50 mục, làm mới và offline; native đạt trên hồ sơ thử riêng. Nguồn trả thêm 3 RestrictedUser có ID opaque; chưa giải thích đủ chênh lệch với 417 trên Facebook. Chỉ thêm/cập nhật cache Messenger, chưa dùng lượt nguồn để xóa hồ sơ cũ. Mở chat Messenger, nguồn đầy đủ Zalo/Messenger và phục hồi SQLite chính tiếp tục chờ; xem [STATUS](STATUS.md).

Cập nhật giao diện G4.2 ngày 09/11 — Danh bạ chia tab nền tảng Zalo/Messenger. Đã tích hợp đọc lời mời Messenger Đã nhận/Đã gửi với làm mới, cache và kiểm tra kết thúc phân trang. Native trên hồ sơ thử tải 152/59 lời mời. Khả năng danh bạ bạn bè và mở chat Messenger tiếp tục chờ kiểm chứng. Các thao tác quan hệ tiếp tục theo G4.4.

Cập nhật G4.2 ngày 09/11 — Phạm vi mở rộng ở [STATUS](STATUS.md) đưa phần đọc lời mời Zalo lên G4.2 và thêm nghiên cứu danh bạ, tìm tên, mở chat, lời mời Messenger. Đã tích hợp hai danh sách lời mời Zalo. Probe Messenger có phản hồi giới hạn nhưng chưa xác định được bạn bè từ dữ liệu nguồn. Tra số Zalo tiếp tục ở G4.3. Các thao tác gửi, chấp nhận, từ chối và thu hồi lời mời tiếp tục ở G4.4.

Cập nhật sửa lỗi 08/11: đã xử lý binary Messenger cũ, trạng thái khôi phục khóa, tên người gửi, toast lịch sử và đường dẫn SQLite/WAL của importer Zalo; đã phục hồi/nhập lại gói điện thoại và kiểm tra sau restart. Giữ các giới hạn nghiệm thu live trong [báo cáo sửa lỗi](BUGFIXES-2026-11-08.md), không tự nâng cổng giai đoạn.

Cập nhật thực thi 08/11 — G4.2 đã triển khai danh bạ Zalo/cache offline/tìm tên/mở chat/avatar, schema 12 và đọc được 182 bạn trên tài khoản thật sau người dùng đăng nhập. Chưa coi nghiệm thu tổng khi chưa đối chiếu chính chủ và đủ ca native/live; xem [CONTACTS](g4/CONTACTS.md). Không triển khai tra số/kết bạn thay G4.3–G4.4 trong bước này.

Cập nhật thực thi 07/11: người dùng thống nhất các khoảng thiếu G3.5 không chặn bắt đầu G4, vẫn theo dõi và giữ nguyên kết luận nghiệm thu G3.5. Đã bắt đầu G4.1: pin/source audit và hợp đồng API Zalo, bản đồ nguồn Messenger, kiểm thử SDK offline; live và các nhánh G4 tiếp theo chưa coi hoàn tất. Xem [G4](G4.md) và [hợp đồng](g4/CONNECTOR-CONTRACT.md). Cập nhật này thay ràng buộc tuần tự G3.5 → G4 trong lịch cơ sở bên dưới, không tự rút ngắn ước lượng hoặc giảm phạm vi.

Bổ sung 05/11 — Messenger: sau đăng nhập/khôi phục PIN tự phân trang lịch sử một tháng gần nhất, tiếp tục cuộn lịch sử cũ hơn theo nhu cầu. Thông tin chat bỏ số lượng từng loại media; tải theo từng loại và cuộn lấy thêm, giữ grid media/list tệp. Không giới hạn tìm media trong 100 tin gần nhất. Xem [MONTH-HISTORY](g2/MONTH-HISTORY.md).

Bổ sung media G3/G3.5 ngày 05/11: tự tải `.bin` khi xem chat, nhận diện theo nội dung và chuyển ảnh Zalo JPEG XL sang PNG cục bộ; sửa nền ảnh đã cache, giữ bản gốc. File nhị phân không phải ảnh vẫn hiển thị dạng file. Xem [BIN-IMAGES](g35/BIN-IMAGES.md).

Bổ sung hồi quy G3.5 ngày 05/11: đồng bộ phải hoạt động khi chạy `pnpm desktop` từ cwd của Cargo, không phụ thuộc cwd để tìm khóa/tiến độ/map. Chỉ hiển thị hướng dẫn xác nhận điện thoại sau khi gửi yêu cầu thành công; chuẩn bị/gửi có timeout rõ. Lượt live đã tới iPhone và nhập xong; avatar phải tách thiếu metadata/không có URL/lỗi tải/lỗi định dạng, giữ cache và retry có giới hạn. Xem [SYNC-CWD](g35/SYNC-CWD.md).

Yêu cầu sản phẩm 05/11: app chỉ hiển thị dữ liệu thực, bỏ toàn bộ chế độ/nội dung minh họa, nút nạp mẫu và tài nguyên demo khỏi giao diện/bundle. Nâng schema 10 để dọn đúng bản ghi fixture đã lưu, không xóa tin thật theo tên hoặc nội dung. Màn hình trống hướng tới đăng nhập tài khoản. Fixture phục vụ unit/contract tests tiếp tục tách khỏi sản phẩm.

Bổ sung 05/11/2026 — vòng đời tài khoản: mở app tự khôi phục phiên Messenger/Zalo đã lưu; lỗi mạng/worker tự nối lại với khoảng chờ tăng dần, tối đa 64 giây giữa các lượt, tiếp tục cho tới khi phục hồi hoặc người dùng ngắt. Chưa đăng nhập, phiên bị từ chối hoặc không đọc được phiên: hiển thị yêu cầu đăng nhập; không tự mở liên tục cửa sổ xác thực. Ngắt kết nối chủ động được giữ trong phiên chạy hiện tại. Messenger mở trình duyệt HTTPS mặc định của Windows trong hồ sơ đăng nhập riêng; hỗ trợ Chrome/Edge/Chromium phổ biến và Firefox, thông báo nếu không mở được trình duyệt đã chọn. Không thay đổi dữ liệu lịch sử khi yêu cầu đăng nhập lại.

Phiên bản kế hoạch: 1.2 — 03/11/2026. G0 đạt cổng cơ bản có giới hạn; G1 đã triển khai và qua kiểm tra nền tảng Windows. Xem G0.md, G0-MEDIA.md, G1.md và STATUS.md. G2 đã qua cổng cơ bản ngày 04/11/2026 với ngoại lệ gửi nhóm Zalo theo yêu cầu người dùng. Xem G2.md.

Cập nhật thực thi 04/11/2026: hai adapter Messenger/Zalo đã tích hợp, người dùng xác nhận nhận tin mới và history Messenger một phần. Sau hoàn thiện, G2 đã qua cổng cơ bản có giới hạn (gửi nhóm Zalo bỏ qua theo người dùng); xem [G2](G2.md) và [audit](g2/audit-2026-11-04.json). Không thay phạm vi, ước lượng hoặc tiêu chí chỉ từ kết quả kết nối.

## 1. Mục tiêu sản phẩm

Ứng dụng desktop dành cho tin nhắn cá nhân, tập trung Messenger và Zalo vào một danh sách hội thoại, với một giao diện đọc và trả lời. Không triển khai mô hình mỗi dịch vụ là một tab WebView. Không yêu cầu tài khoản doanh nghiệp, Facebook Page hoặc Zalo OA để thay thế tài khoản cá nhân.

Ví dụ danh sách:

```text
Zalo       Sếp          Gửi anh báo cáo nhé             10:35
Messenger  Ngân Linh    Tin nhắn ABC                    10:34
Messenger  Nhóm A       Tin nhắn GHI                    10:30
```

Chọn một hội thoại để xem nội dung và trả lời qua chính tài khoản/nền tảng đó. Tin mới đến cập nhật bản xem trước, số chưa đọc và đưa hội thoại lên đầu. Tin lịch sử được tải bổ sung không được làm đảo thứ tự hội thoại như tin mới. Không tự gộp hai người có cùng tên ở hai nền tảng.

Mục tiêu dài hạn: cung cấp đầy đủ chức năng người dùng cần từ từng nền tảng, bao gồm các chức năng riêng. Danh sách ban đầu ở FEATURES.md phải được bổ sung sau khi đối chiếu ứng dụng chính chủ; chưa thể coi đó là kiểm kê toàn bộ tính năng.

## 2. Phạm vi và nguyên tắc

- Giai đoạn đầu: Messenger cá nhân và Zalo cá nhân, Windows 11 x64 được đề xuất làm môi trường nghiệm thu chính. Kiểm tra thêm Windows 10 nếu cần; macOS/Linux là giai đoạn mở rộng.
- Bản đầu tiên nghiệm thu một tài khoản Messenger và một tài khoản Zalo cùng lúc. Mô hình dữ liệu hỗ trợ nhiều tài khoản; kiểm chứng nhiều tài khoản thực hiện ở giai đoạn chức năng mở rộng.
- Một WebView chứa UI của app. Luồng đăng nhập có thể cần trình duyệt hệ thống hoặc cửa sổ xác thực tạm thời tùy connector; không dùng chúng làm giao diện chat thường xuyên.
- Dữ liệu ưu tiên lưu trên máy. Không mặc định đưa tin nhắn lên máy chủ do dự án vận hành.
- Không dùng khả năng thấp nhất của hai nền tảng làm giới hạn UI: nền tảng nào hỗ trợ chức năng riêng sẽ có thao tác riêng.
- Không có API chính thức phù hợp thì đánh giá connector cộng đồng. Tài khoản đăng nhập được chưa đồng nghĩa đọc được lịch sử hoặc hỗ trợ đầy đủ tin mã hóa.
- Không tự động hạ yêu cầu khi gặp tính năng không hỗ trợ. Ghi nhận khoảng thiếu, bằng chứng và phương án; nếu ảnh hưởng mục tiêu đầy đủ, đánh dấu mốc đó chưa đạt.
- Gmail và WeChat nằm ngoài bản Messenger/Zalo đầu tiên; giữ khả năng bổ sung connector trong kiến trúc.

## 3. Công nghệ dự kiến

G1 đã cài và khóa Tauri/React/Vite/TypeScript/Zod/Zustand/lucide và các dependency Rust trong lockfile. G1 dùng Tailwind CSS 4 cục bộ, DPAPI CurrentUser trực tiếp cho blob phiên lớn; chưa cần Radix/keyring/Stronghold/virtualization. Các dòng còn lại dưới đây vẫn là dự kiến theo giai đoạn. Phiên bản và quyết định thực tế xem G1.md.

| Tầng | Công nghệ/thư viện dự kiến | Vai trò và điều kiện |
|---|---|---|
| Desktop | Tauri 2, Rust, WebView2 trên Windows | Cửa sổ, IPC, vòng đời, khay hệ thống |
| UI | React, TypeScript, Vite | SPA cục bộ; chưa có nhu cầu SSR nên đề xuất Vite |
| Thành phần giao diện | Tailwind CSS, Radix UI, lucide-react | Theme, dialog/menu, biểu tượng; kiểm tra accessibility |
| Trạng thái UI | Zustand | Hội thoại đang chọn, draft, bộ lọc; không giữ token trong store |
| Danh sách dài | @tanstack/react-virtual | Ảo hóa hội thoại và timeline, giữ vị trí khi tải lịch sử |
| Hợp đồng dữ liệu | Zod + kiểu Rust serde | Xác thực DTO/IPC; kiểm tra tương thích schema hai phía |
| Lõi | tokio, serde, serde_json, thiserror, tracing, uuid | Tác vụ nền, lỗi có cấu trúc, log đã lọc, ID nội bộ |
| Dữ liệu | SQLite qua rusqlite, FTS5 | Persistence, migration, tìm kiếm local; Rust giữ quyền truy cập |
| Bí mật | keyring với backend Windows phù hợp | Kho hệ điều hành; xác minh backend và giới hạn kích thước |
| Kho bí mật lớn | tauri-plugin-stronghold nếu cần | Session/khóa lớn; khóa mở kho tách khỏi file mã hóa |
| Zalo connector | zca-js + Node.js LTS sidecar | Ứng viên không chính thức; kiểm chứng trước khi chốt |
| Messenger connector | Go sidecar dùng messagix/whatsmeow từ mautrix-meta đã khóa commit | G0 đã build và chạy trực tiếp không cần server Matrix; phải giữ hybrid ID mapping, E2EE state và license upstream |
| Tích hợp desktop | Plugin Tauri notification, autostart, single-instance, dialog, opener, updater | Chỉ bật quyền cần thiết; updater khi có hạ tầng và khóa ký |
| Kiểm thử | Vitest, React Testing Library, Playwright; Rust test | Logic, component, UI; bổ sung kiểm thử native Tauri |
| Chất lượng mã | ESLint, Prettier, cargo fmt, clippy | Kiểm tra trước bản phát hành |

Không thêm thư viện gọi video chỉ để có nút gọi: WebRTC riêng không tự kết nối được giao thức gọi của Messenger/Zalo. Quyết định công nghệ cuộc gọi phụ thuộc kết quả nghiên cứu giao thức ở G0/G5.

## 4. Chiến lược connector

### Zalo

Thử zca-js: đăng nhập theo phương thức thư viện hỗ trợ, giữ phiên, listener tin mới, gửi/nhận cá nhân và nhóm, truy xuất lịch sử, media và sự kiện cập nhật. Chốt khả năng trên đúng phiên bản và tài khoản dùng nghiệm thu. Đánh giá tác động khi mở đồng thời Zalo chính chủ, mất phiên hoặc thiết bị bị đăng xuất.

### Messenger

**Kết quả G0:** chọn đường tích hợp trực tiếp bằng Go sidecar cho G1. Đã kiểm chứng chat cá nhân mã hóa, nhóm thường, PIN restore, trang archive đầu và phục hồi sau fault injection. Hai phương án bên dưới là phân tích ban đầu; Matrix hiện là dự phòng, không phải hạ tầng bắt buộc. Không coi package đó là SDK sản phẩm hoàn chỉnh chỉ vì probe chạy được.

Nghiên cứu mautrix-meta và roadmap hiện tại. So sánh hai phương án trước khi chốt:

1. Adapter Go dùng lại phần giao thức có thể tách/nhúng: chỉ chọn nếu chứng minh được khả thi kỹ thuật và phù hợp giấy phép; không giả định repo là thư viện độc lập.
2. Matrix homeserver + bridge + client adapter: dùng để kiểm chứng hoặc triển khai nếu cần. Phải tính thêm server, tài nguyên, lưu trữ, nơi giải mã, bảo mật và thao tác cài đặt. Cấu hình server từ xa làm thay đổi giả định dữ liệu chỉ ở máy, nên phải được người dùng chấp nhận trước khi vận hành.

Nếu cả hai không đạt, ghi nhận Messenger là chặn kỹ thuật và đề xuất phương án thay thế có bằng chứng. Không đổi sản phẩm thành các tab web để báo hoàn thành.

### Cổng quyết định sau G0

Chỉ coi hướng triển khai cơ bản khả thi khi cả hai nền tảng đăng nhập thật, nhận/gửi tin cá nhân và nhóm, giữ phiên qua khởi động lại, phục hồi mất mạng, và đã đánh giá đường đi của tin mã hóa/lịch sử. Các chức năng chưa đạt được ghi riêng; không suy diễn khả năng từ README.

Nếu không qua cổng: vẫn bàn giao báo cáo thử nghiệm và phương án kiến trúc, nhưng không bắt đầu triển khai tích hợp rộng dựa trên giả định chưa đúng. Nghiên cứu thêm được tách thành mốc và ước lượng riêng.

## 5. Kiến trúc

```mermaid
flowchart TD
    UI[React UI: hộp thư chung và khung hội thoại] <--> IPC[Tauri commands và events]
    IPC <--> CORE[Rust: account, conversation, sync, outbox, capability]
    CORE <--> DB[(SQLite và chỉ mục tìm kiếm)]
    CORE <--> VAULT[Kho bí mật hệ điều hành / Stronghold]
    CORE <--> HOST[Connector supervisor]
    HOST <--> Z[Zalo adapter: Node.js sidecar]
    HOST <--> M[Messenger adapter: kiến trúc chốt sau G0]
    Z <--> ZALO[Zalo]
    M <--> META[Messenger]
    CORE --> DESKTOP[Thông báo và khay hệ thống]
```

### Ranh giới trách nhiệm

- UI không gọi trực tiếp thư viện nền tảng, không giữ cookie/token/khóa tin nhắn. UI nhận DTO đã lọc và capability để hiện thao tác.
- Rust là nguồn dữ liệu chính cho UI, sở hữu database, điều phối đồng bộ, outbox, thông báo, quyền file và lifecycle sidecar.
- Connector giữ chi tiết giao thức. Lỗi một connector không được làm mất kết nối hoặc sập nền tảng còn lại.
- Dự kiến IPC Rust–sidecar bằng JSON có schema qua stdin/stdout hoặc named pipe. Có request ID, version, timeout, hủy tác vụ và heartbeat; log ở stderr, không trộn vào luồng giao thức. Nếu buộc dùng localhost thì có token ngẫu nhiên, giới hạn loopback và xác thực từng kết nối.
- Sidecar chỉ nhận bí mật khi cần, không qua tham số dòng lệnh hoặc log. Tiến trình khởi động lại có backoff; đăng xuất dừng connector và thu hồi/xóa phiên theo khả năng nền tảng.
- Với cầu nối Matrix, adapter có thể dùng Matrix API thay cho sidecar trực tiếp; vẫn giữ cùng hợp đồng nội bộ và ghi rõ các server tham gia.

### Giao diện connector dự kiến

Các nhóm thao tác: authenticate/resume/logout, list conversations, paginate history, subscribe events, send/cancel-or-query send, download/upload media, mark read, typing, reactions, edit/recall, group operations và get capabilities. Đây là hợp đồng thiết kế; tên hàm thực tế chốt khi triển khai.

Capability cần mô tả theo tài khoản, loại hội thoại và thời điểm; ví dụ một thao tác chỉ có ở nhóm hoặc phụ thuộc quyền quản trị. Các thao tác không hỗ trợ phải có lý do. Không tạo nút hoạt động giả hoặc dùng dữ liệu mẫu để thay bằng chứng kết nối thật.

### Mô hình dữ liệu

- Account, ConnectorSessionReference, Conversation, Participant, Message, Attachment, Reaction, Receipt, Draft, OutboxItem, SyncCursor, CapabilitySnapshot.
- ID ngoài được định danh bằng tổ hợp nền tảng + tài khoản + ID nguồn, tránh trùng giữa các dịch vụ. Conversation key bao gồm loại hội thoại nếu nền tảng cần.
- Giữ riêng thời gian nền tảng, thời gian nhận và thời gian cập nhật. Có thứ tự ổn định khi trùng thời gian; không dùng giờ nhận lịch sử làm giờ hoạt động mới.
- Định dạng nội dung chung cho text/media/reply, kèm phần mở rộng có version cho sticker, poll và nội dung riêng; chỉ lưu payload tối thiểu cần thiết, có chính sách xóa.
- Tin chưa hỗ trợ có placeholder giải thích; không làm mất timeline hoặc coi nội dung đó đã hỗ trợ đầy đủ.
- Mutation local, cập nhật conversation và sync cursor theo transaction phù hợp. Deduplicate sự kiện phát lại và xử lý update/recall đến trước bản tin gốc.
- Outbox có trạng thái draft/queued/sending/accepted/failed/unknown. Nếu timeout sau khi gửi, đối soát echo/ID trước khi retry. Không hứa exactly-once khi nền tảng không có idempotency.
- Tin đến được lưu trước khi emit event UI; khởi động lại khôi phục cursor và đối soát phần bỏ lỡ theo giới hạn connector.

### Thư mục nguồn dự kiến

```text
src/                      # React UI
  features/inbox/
  features/conversation/
  features/accounts/
  components/
  contracts/
src-tauri/src/
  domain/
  application/
  infrastructure/
  commands/
connectors/
  zalo/
  messenger/
  protocol/
tests/                    # Fixture tổng hợp, không chứa tin thật
docs/
```

## 6. Trải nghiệm và chức năng

UI ba vùng: điều hướng/bộ lọc, danh sách hội thoại hợp nhất, nội dung hội thoại; panel thông tin mở khi cần. Có nhãn nền tảng rõ, tìm kiếm, bộ lọc chưa đọc/nền tảng/tài khoản, tải lịch sử theo trang và draft riêng cho từng hội thoại.

Danh sách toàn bộ chức năng dự kiến, phân nhóm và giai đoạn ở FEATURES.md. Giao diện chức năng riêng của Messenger/Zalo dựa trên capability, không ép hai nền tảng phải có bộ tính năng giống nhau.

Các chức năng local như ghim, lưu trữ, mute phải phân biệt với thao tác đồng bộ về nền tảng. Đánh dấu đọc chỉ theo chính sách người dùng đã chọn; mở thông báo phải dẫn đúng tài khoản/hội thoại.

## 7. Bảo mật và dữ liệu

- Luồng xác thực và session phải đánh giá riêng cho từng connector, không mặc định là OAuth. Không yêu cầu người dùng gửi mật khẩu/cookie trong chat phát triển.
- Không log nội dung tin, cookie, token hoặc khóa giải mã. Diagnostic xuất ra phải có bước xem trước và che dữ liệu.
- SQLite thường không tự mã hóa nội dung. G1 chốt lựa chọn: mã hóa DB bằng giải pháp tương thích đã thử, hoặc ghi rõ dùng DB chưa mã hóa và bảo vệ bằng quyền Windows. Không quảng bá mã hóa toàn bộ khi chỉ mã hóa token.
- Tệp media nằm trong kho cục bộ không giới hạn tổng dung lượng, mặc định không tự xóa; có tùy chọn giữ theo thời gian và dọn thủ công; không tự mở file thực thi. Kiểm tra tên, đường dẫn tải và loại tệp.
- Nội dung người khác gửi là dữ liệu không tin cậy: không thực thi HTML/script, hạn chế URL nguy hiểm, không gán quyền Tauri cho trang ngoài.
- Khi đăng xuất, cho chọn giữ/xóa lịch sử local; mô tả chính xác việc xóa trên máy so với xóa trên nền tảng và giới hạn xóa an toàn trên ổ đĩa.
- Khóa/phiên mã hóa Messenger phải có lifecycle riêng; không mặc định mã hóa đầu cuối của nền tảng bao phủ cả DB, log hoặc bridge của app.
- Kiểm tra giấy phép từng dependency trước khi phân phối. mautrix-meta công bố AGPL-3.0 cùng thông tin license khác; cần đọc chính xác phạm vi mã dùng lại. Không mặc định giấy phép MIT của app bao phủ dependency.

## 8. Giai đoạn, thời gian và đầu ra

Ước lượng ban đầu cho một lập trình viên làm toàn thời gian với hỗ trợ công cụ, có tài khoản và thiết bị thử nghiệm sẵn. Không phải cam kết thời gian chạy của agent. Tính theo tuần làm việc tương đối từ lúc bắt đầu triển khai; chưa ấn định ngày bắt đầu. Khối lượng nghiên cứu giao thức có độ bất định cao.

| Giai đoạn | Thời lượng | Lịch cơ sở cập nhật (tối đa 17 tuần) | Đầu ra | Điều kiện hoàn thành |
|---|---:|---|---|---|
| G0 — Kiểm chứng kết nối | 1–2 tuần | Tuần 1–2 | Hai spike connector, ma trận khả năng, quyết định kiến trúc Messenger | Chạy thật đăng nhập/gửi/nhận/nhóm/khôi phục; báo cáo lịch sử, mã hóa, media, gọi; xác định cổng khả thi |
| G1 — Nền tảng ứng dụng | 1 tuần | Tuần 3 | Tauri/React, schema, migrations, secret store, supervisor, CI local | App chạy Windows; IPC có schema; migration và quản lý bí mật qua kiểm thử |
| G2 — Hộp thư cơ bản chạy thật | 2–3 tuần | Tuần 4–6 | Hai tài khoản trong một inbox, chat cá nhân/nhóm, outbox và sync | Tin mới đúng hội thoại/thứ tự, gửi đúng tài khoản, khởi động lại và mất mạng không gây nhân đôi trong các ca thử |
| G3 — Media và tương tác | 2 tuần | Tuần 7–8 | Ảnh/video/file/voice, reply/reaction/sticker và thao tác tin theo capability | Các dòng tính năng được giao G3 có bằng chứng; gửi lỗi và payload lạ được xử lý |
| G3.5 — Đồng bộ lịch sử Zalo từ điện thoại | 1–2 tuần, kiểm chứng trước tích hợp | Sau G3, khoảng tuần 9–10 | Probe pullMobile/xác nhận trên điện thoại, đọc và ánh xạ dữ liệu; importer nếu khả thi | Đúng tài khoản/hội thoại/sender, nhập không trùng; phân biệt cá nhân/nhóm/media và ghi rõ phần chưa đạt |
| G4 — Hội thoại và tính năng riêng | 2–3 tuần | Sau G3.5, khoảng tuần 10–13 | Tìm kiếm, nhóm, mute/pin/archive, nhiều tài khoản, danh bạ Zalo, biệt danh/mention, hộp lưu trữ/chờ/spam Messenger và tin người lạ Zalo | Phân biệt local/remote; quyền nhóm, phân loại hộp thư và thao tác theo capability được kiểm chứng trên từng nền tảng |
| G5 — Khoảng thiếu và tính năng khó | 2 tuần nghiên cứu có giới hạn | Sau G4, khoảng tuần 13–15 | Đánh giá/tích hợp phần còn thiếu: gọi, screen share, lịch sử mã hóa, đồng bộ đặc thù | Mỗi khoảng thiếu có kết quả và bằng chứng; chỉ đánh dấu tương đương khi thực sự chạy |
| G6 — Ổn định và đóng gói | 2 tuần | Sau G5, khoảng tuần 15–17 | Bản Windows thử nghiệm, báo cáo QA, installer, hướng dẫn và danh sách giới hạn | Qua các tiêu chí phát hành bên dưới; thời gian theo dõi ổn định nằm trong G6 |

Tổng cơ sở G0–G6, gồm G3.5 mới bổ sung: **13–17 tuần**, với điều kiện qua cổng G0 và không cần nghiên cứu giao thức ngoài khả năng connector. Đây là thời gian dự kiến đến bản thử nghiệm tích hợp theo phạm vi đã xác minh, không phải cam kết đủ 100% tính năng chính chủ.

G3.5 tại máy nhà 04/11: đã tải/checksum/giải mã, ánh xạ 3 nhóm từ 54 tin làm điểm đối soát và nhập 35.096 tin mới; nhập lại +0, giữ 56 hội thoại và trạng thái inbox. Yêu cầu bổ sung: chỉ gộp vào hội thoại đang có, không tạo mới/đối chiếu 90 mục thủ công. 88.913 dòng chưa khớp và media/UI còn thiếu; chưa nâng cổng toàn bộ. Không đổi ước lượng từ số dòng nguồn. Xem [báo cáo importer](g35/IMPORT.md).

G3.5 cập nhật 05/11: người dùng thay giới hạn cũ, **cho phép tạo hội thoại mới khi xác minh không trùng**; mục tiêu lấy toàn bộ tin điện thoại. Đã có luồng desktop tải/preview/nhập/hủy/tiếp tục và kho chỉ đọc schema 8 cho ID chưa ghép. Bộ tải mới 124.122 dòng: thêm 3.697 tin vào ba nhóm đã khớp, giữ 120.367 bản ghi trong kho, 57 tin đã có và một tin đã thu hồi không nhập lại; lặp không tăng trùng, giữ 62 hội thoại và trạng thái inbox. Tạo hội thoại gửi/nhận mới, ánh xạ cá nhân/sender, media bytes và đối chiếu đầy đủ còn là điều kiện G3.5 chưa qua. Kho chỉ đọc không thay mục tiêu đồng bộ hoàn chỉnh. Xem [desktop G3.5](g35/DESKTOP.md).

Cập nhật sau G0 ngày 02/11/2026: cổng cơ bản đã đạt trong đợt thử hiện tại; thời lượng 1–2 tuần của G0 phía trên là ước lượng ban đầu. G1 sau đó đã triển khai ngày 03/11/2026; G2 đang triển khai, G3–G6 chưa bắt đầu và chưa đo vận tốc tích hợp, vì vậy không tự rút ngắn lịch chỉ từ tốc độ spike. Media đầy đủ và gọi còn chưa được nghiệm thu, tiếp tục giữ trong ma trận khoảng thiếu.

Cập nhật 04/11/2026 thay trạng thái tiến độ ở ghi chú trên: G2 đã qua cổng cơ bản có ngoại lệ gửi nhóm Zalo; G3 đã triển khai và qua cổng media/tương tác cơ bản theo capability. Media tại ba đích, album hai nền tảng, sticker Messenger, micro thật, sửa/❤️ mã hóa đã được đối chiếu; còn các giới hạn và tổ hợp chưa thử trong [biên bản G3](g3/ACCEPTANCE.md). Không coi đạt đầy đủ ma trận hoặc tự rút ngắn lịch G4–G6; xem [G3](G3.md) và [STATUS](STATUS.md).

Mốc G2 có thể đạt khoảng **tuần 4–6** kể từ ngày bắt đầu. Mốc G3 khoảng **tuần 6–8**. Dự phòng thay đổi upstream/đóng gói: **3–5 tuần**, nâng khoảng kế hoạch bản thử lên **16–22 tuần** nếu sử dụng hết dự phòng. G3.5 bổ sung 1–2 tuần so với kế hoạch cơ sở cũ 12–15 tuần; các cửa sổ lịch phía trên co giãn theo kết quả và đi tuần tự, không chạy chồng bắt buộc. Phần mobile sync đã giao G3.5 không tính thêm lần nữa trong G5; G5 chỉ nhận khoảng thiếu còn lại.

G5 chỉ là thời gian nghiên cứu ban đầu; nếu cuộc gọi, mã hóa hoặc giao thức riêng cần tự xây lại, phải lập nhánh kế hoạch và ước lượng mới. Mốc đầy đủ mọi chức năng hiện **chưa thể ước lượng đáng tin cậy**, có thể không khả thi với các kết nối có sẵn. Không báo G5 hoàn thành chức năng chỉ vì hết thời gian nghiên cứu.

Cập nhật phạm vi G3.5 ngày 04/11/2026: đã lập kế hoạch, chưa triển khai/live. Ưu tiên nhánh đồng bộ điện thoại sau G3 trước G4; không coi catch-up G2 là đồng bộ lịch sử đầy đủ. Xem [kế hoạch G3.5](G3.5.md). G3 bổ sung đã có cuộn/read receipt/prefetch/media retention/menu/reaction nhiều lần/tự nạp trang/gom cụm; còn các điểm chờ đối chiếu live ở [G3](G3.md).

### Công việc cụ thể theo giai đoạn

**G0:** Chốt phiên bản thử; kiểm tra license; kiểm kê thao tác ứng dụng chính chủ; kết nối từng nền tảng; ghi log đã lọc và test evidence; thử 1–1/nhóm, media, phiên/mã hóa/lịch sử; đánh giá phương án Matrix và yêu cầu runtime; cập nhật ước lượng và capability.

**G1:** Khởi tạo source độc lập, định dạng/lint/typecheck; migration DB; hợp đồng IPC versioned; lifecycle sidecar; kho bí mật; lỗi có cấu trúc; skeleton UI kết nối với dữ liệu kiểm thử được gắn nhãn; quyết định mã hóa DB.

**G2:** Tích hợp sự kiện thật của hai nền tảng; list/pagination; mapping ID; text composer; draft; thông báo; unread; cursor; outbox và đối soát echo; reconnect; bảo toàn lựa chọn khi thứ tự inbox thay đổi.

**G3:** Upload/download/cancel theo khả năng, lưu media theo dung lượng đĩa và chính sách giữ do người dùng chọn, preview; reply/reaction/edit/recall/sticker; voice recording nếu connector hỗ trợ; trạng thái media lỗi và tin không hỗ trợ; xác minh thao tác cập nhật trên app chính chủ.


### Bổ sung bắt buộc G3 — trải nghiệm hội thoại và media (04/11/2026)

Các góp ý dưới đây thuộc G3 hiện tại. Kết quả nghiệm thu media cơ bản trước đó vẫn được giữ làm bằng chứng lịch sử; không dùng để thay nghiệm thu các hành vi mới này. Hoàn tất triển khai và kiểm thử hồi quy trước khi đối chiếu trải nghiệm native với người dùng.

1. Mở hội thoại tại tin mới nhất; ảnh/video tải xong vẫn giữ cuối trang nếu đang ở cuối. Khi người dùng cuộn đọc tin cũ, tin mới và media tải xong không kéo họ xuống; nạp trang cũ giữ vị trí đang đọc.
2. Upload/download và thông báo “Nền tảng đã chấp nhận” xử lý ngầm, không tạo bong bóng dịch vụ trong timeline. Lỗi cần xử lý hiện ở tệp/composer, không trộn thành nội dung chat.
3. Tin tự gửi có icon đang gửi/đã gửi/đã nhận/đã đọc và lỗi/chưa xác định. Delivered/read chỉ lấy từ receipt thật của nền tảng, không suy ra từ ACK. Nhóm ghi rõ ít nhất một người đã nhận/đọc. Nền tảng chưa cung cấp receipt thì giữ trạng thái đã gửi.
4. Tự tải ảnh, video, âm thanh và sticker trong phần hội thoại đã nạp để xem/phát ngay khi sẵn sàng; có trạng thái tải/lỗi, không tự tải toàn bộ lịch sử. Tệp khác có biểu tượng loại tệp, tên/dung lượng, nút tải về và mở vị trí trong thư mục; vị trí ưu tiên bản người dùng đã lưu.
5. Bỏ quota tổng 256 MiB và TTL mặc định 7 ngày. Mặc định không tự dọn; giới hạn tổng phụ thuộc dung lượng trống của ổ đĩa. Tùy chọn dọn sau 1 tuần, 1 tháng, 3/6/12 tháng kể từ lần dùng gần nhất; lưu lựa chọn qua restart. Báo rõ hết dung lượng khi stage/download/lưu tệp, giữ dữ liệu đã có và không tự xóa để lấy chỗ. Giới hạn mỗi tệp theo connector là quy tắc độc lập với tổng kho.
6. Hội thoại đang mở và cửa sổ đang được dùng tự đánh dấu đã đọc cục bộ và gửi read event theo khả năng connector; bỏ nút đánh dấu đọc thủ công trên máy. Tin đến sau mốc đọc vẫn chưa đọc; cửa sổ chạy nền không âm thầm đánh dấu đọc.
7. Zalo gửi từ điện thoại/app chính chủ phải nhận diện bằng UID tài khoản, đặt đúng đích người nhận và self-sent; không tăng chưa đọc hoặc tạo thông báo tin đến. Đối soát self echo và sửa cờ của dữ liệu cũ khi có ngữ cảnh xác thực; không đoán danh tính bằng tên hiển thị.

8. Menu chuột phải trên toàn bộ bong bóng tin (và nút thao tác thay thế): hàng cảm xúc nhanh + bộ chọn khác, trả lời, tải về/mở thư mục cho đúng media, thu hồi tin tự gửi; giữ sửa/sticker theo capability. Không đặt các nút thao tác media lặp trong timeline. Có Escape, điều hướng bàn phím, đóng khi bấm ngoài và giới hạn menu trong cửa sổ sáng/tối.
9. Bấm lại cảm xúc đã chọn để gỡ. Zalo hỗ trợ nhiều loại và số lần thả qua +1 hoặc lô 1/2/3/5/10/20; số đếm và tooltip tên/số lần lấy từ sự kiện thực. Schema 6 giữ event identity để không đếm trùng khi replay. API hiện chỉ xóa toàn bộ reaction của mình, nên gỡ một loại thực hiện xóa rồi khôi phục các loại/số lần khác đã biết; có giới hạn lô và không tự retry khi kết quả mơ hồ. Cần đối chiếu live trước khi coi tương đương app chính chủ; lịch sử thiếu sự kiện không suy ra được toàn bộ số đếm cũ.
10. Lịch sử Zalo phải phân biệt đang chờ, đang lấy, phản hồi rỗng, có phản hồi và bị giới hạn/timeout. Đăng nhập thành công không đồng nghĩa đồng bộ lịch sử; không quảng bá listener catch-up thành toàn bộ lịch sử điện thoại/cloud. Đồng bộ lịch sử Zalo từ điện thoại được giao kiểm chứng trước tại G3.5; phần chưa giải sau đó mới chuyển G5; điều tra phiên cụ thể cần trạng thái live, không lấy evidence cũ thay cho phiên người dùng đang chạy.
11. Cuộn lên đầu timeline tự nạp trang lịch sử: ưu tiên trang local rồi yêu cầu thêm Messenger theo cursor cũ nhất. Không cần nút nạp trang thủ công, không cuộn nhảy khi chèn tin cũ. Có trạng thái đang tải/không lấy được trang; khóa một yêu cầu mỗi hội thoại, hủy chờ khi đổi hội thoại, không tự retry vô hạn hoặc coi ACK dispatch là tải xong. Thiếu khóa mã hóa hướng dẫn khôi phục PIN trong Tài khoản; không yêu cầu PIN trong timeline và không giả vờ bỏ qua yêu cầu nền tảng. Zalo chỉ tự phân trang phần local hiện có theo giới hạn connector đã ghi.
12. Gom cụm hiển thị các tin liên tiếp cùng người gửi, cách nhau tối đa 5 phút và cùng ngày: chỉ hiện tên ở đầu, avatar cuối cụm, khoảng cách và góc bo phân biệt đầu/giữa/cuối. Đối chiếu sender identity, không gộp người trùng tên trong nhóm; thiếu identity thì giữ riêng. Đây chỉ là nhóm giao diện, không gộp message ID: reaction/reply/edit/recall và media luôn theo từng tin. Tìm kiếm không gộp qua các tin đã bị lọc; tombstone/system tách cụm.

Kiểm chứng: regression SQLite về watermark/receipt đảo thứ tự/namespace/self echo; connector contract về UID/seen; UI về cuộn/focus/prefetch/icon; kiểm tra native không gửi thêm tin thử ngoài phạm vi được phép. Xem [báo cáo bổ sung G3](G3.md#bổ-sung-trải-nghiệm-hội-thoại-04112026).

**G3.5:** Nghiên cứu và pin nhánh mobile sync/pullMobile; người dùng xác nhận trên điện thoại, tải/đọc dữ liệu trong staging; giải quyết ánh xạ ID/sender/hội thoại; đối soát rồi import có transaction/checkpoint/dedup nếu khả thi; test riêng cá nhân/nhóm/media, không tạo unread hay thông báo giả. Mốc nghiên cứu 3–5 ngày, tích hợp tiếp 2–5 ngày nếu qua cổng đọc/ánh xạ; xem [G3.5](G3.5.md).

**Yêu cầu nghiệm thu bổ sung 05/11 — đồng bộ từ iPhone:** Sau đăng nhập, người dùng chỉ cần bấm **Đồng bộ tin nhắn** và xác nhận trên iPhone. App tự tải, chuẩn bị và nhập; không có bước chọn bản tải, preview hay bấm nhập riêng. Dùng chung kết nối Zalo đang nhận tin; thành công, lỗi hoặc hủy đồng bộ không chủ động dừng tài khoản. Thông báo giao diện chỉ nói việc đang diễn ra và lỗi cần người dùng xử lý; số anchors, duplicates, ID chưa ghép và bản ghi nghiên cứu nằm ở chẩn đoán. Mục tiêu bắt buộc vẫn là **toàn bộ lịch sử điện thoại hiển thị trong danh sách chat/timeline chính, đúng hội thoại, tên/người gửi, thời gian và media**, không nhân đôi hội thoại. Kho chỉ đọc, tải tệp thành công hoặc chỉ nhập phần khớp không thay tiêu chí này; nếu chưa đạt, phải báo chưa đồng bộ đầy đủ và giữ G3.5 chưa nghiệm thu.

**Kết quả tiếp theo 05/11:** đã giải chuyển ID bằng API Zalo, xác minh own ID/batch đảo thứ tự và đối chiếu anchors. Toàn bộ 124.131 dòng của bản iPhone nhận được được đối soát: 124.130 có trong inbox chính/393 hội thoại, một tin thu hồi không phục hồi lại; lặp +0. Lượt tự động mới đã qua và người dùng xác nhận đúng tin cũ/người/nhóm. Cổng lịch sử/định danh trong phạm vi export đã đạt; tiếp tục nghiệm thu media/định dạng chuyên biệt và khả năng provider xuất đủ mọi tin trên điện thoại, không đổi tiêu chí thành chỉ tải tệp. Sidebar tự tải tiếp khi cuộn và tìm trên các trang còn lại. Xem [kết quả hiện tại](g35/IDENTITY.md).

### Bổ sung G3.5 — avatar hội thoại và người gửi (05/11/2026)

Tiến độ 05/11: connector → schema 9/SQLite → IPC → UI đã có cache avatar thật trên hai nền tảng. Native tám mẫu conversation/sender trong cá nhân/nhóm, cache qua restart và giao diện sáng/tối đã được kiểm tra. Thay/gỡ ảnh thật và URL hết hạn thật chưa nghiệm thu; giới hạn nguồn ảnh ghi riêng. Xem [AVATARS](g35/AVATARS.md), không thay các tiêu chí dưới đây hoặc trạng thái tổng G3.5.

Theo yêu cầu người dùng, triển khai ngay trong G3.5 cho cả Zalo và Messenger.

**Avatar hội thoại và người gửi cho Zalo/Messenger.** Lấy ảnh người đối thoại cho chat cá nhân và ảnh nhóm cho chat nhóm; hiển thị ở danh sách, tiêu đề/thông tin hội thoại và avatar người gửi trong timeline, gồm tin mới, lịch sử cũ và dữ liệu nhập G3.5 khi đã ánh xạ được danh tính. Zalo khai thác trường `avatar` của hồ sơ và `avt`/`fullAvt` của nhóm; Messenger khai thác contact/thread metadata và sự kiện cập nhật tương ứng sau khi xác minh schema. Gắn ảnh bằng ID có namespace nền tảng/tài khoản; trong nhóm dùng ID người gửi, không dùng tên hoặc ảnh nhóm thay ảnh tác giả. Giữ avatar ở cuối cụm theo quy tắc G3; thiếu sender identity thì dùng fallback và không đoán. Dùng chung nguồn ảnh ở các vị trí hiển thị, giữ badge nền tảng; không gọi API đổi ảnh trên nền tảng.

Tích hợp đầy đủ connector → protocol/schema → Rust/SQLite → DTO/IPC → React cho metadata ảnh, migration và dữ liệu cũ. Avatar có cache, gộp yêu cầu trùng, giới hạn tải đồng thời, fallback khi thiếu/lỗi và cơ chế làm mới URL hết hạn/ảnh thay đổi; không gọi theo từng tin nhắn hoặc quét toàn bộ lịch sử để tải ảnh. Kiểm tra tải ảnh qua Tauri/CSP và xác thực, không đưa cookie/token xuống frontend. Tách cache theo tài khoản và xử lý logout theo chính sách dữ liệu. Với dữ liệu G3.5 chưa ánh xạ được danh tính, dùng fallback và ghi rõ giới hạn; không trì hoãn avatar của dữ liệu đã ánh xạ đúng hoặc coi avatar là giải pháp thay cho mapping còn thiếu.

Tiêu chí nghiệm thu G3.5 bổ sung:

- **Avatar hai nền tảng:** kiểm tra riêng chat cá nhân và nhóm, nhiều người gửi, tên trùng, ID trùng giữa nền tảng/tài khoản, tin mới/lịch sử và restart. Avatar đúng danh tính, không méo ảnh/nhảy bố cục, ảnh lỗi có fallback; thay ảnh và URL hết hạn được làm mới mà không retry vô hạn. Kiểm tra hồi quy gom cụm, badge và vị trí cuộn.
- Có unit/contract về mapping/cache/fallback, kiểm tra migration/persistence và UI sáng/tối; kiểm chứng native/live riêng trên Zalo và Messenger. Ghi phiên bản, ngày thử, bằng chứng và giới hạn vào báo cáo G3.5, FEATURES.md và STATUS.md khi triển khai. Fixture không thay bằng chứng live.

Phần avatar là đầu việc bổ sung của G3.5; đánh giá lại thời lượng G3.5 và lịch sau đó theo khối lượng thực tế, không chuyển avatar sang G4.

**G4:** Quản lý nhóm và quyền; tìm kiếm local/remote tách biệt; local pin/mute/archive và remote khi có; nhiều tài khoản; message requests/archived conversations; poll, mention, nội dung riêng sau khi kiểm chứng. Bổ sung danh bạ, tìm người qua số điện thoại, mở chat và quản lý lời mời kết bạn Zalo; biệt danh/mention hai nền tảng; hội thoại lưu trữ, tin nhắn chờ/spam Messenger và tin người lạ Zalo; đồng bộ/hiển thị nền và chủ đề Messenger theo kế hoạch chi tiết bên dưới.

### Bổ sung G4 — danh bạ, biệt danh, mention, hộp thư đặc biệt và nền Messenger (05/11/2026)

Mục tiêu: tiến tới thay thế các thao tác thường dùng của Zalo Desktop, từ tìm người, kết bạn đến mở hội thoại. Đây là phạm vi phải triển khai và nghiệm thu, chưa phải kết quả đã chạy thật. Nhóm danh bạ/kết bạn cụ thể hóa C04 trong [ma trận chức năng](FEATURES.md). Avatar hai nền tảng được thực hiện tại G3.5 và tái sử dụng ở G4. Không suy rộng API tìm số điện thoại/kết bạn Zalo sang Messenger. Bổ sung đồng bộ/hiển thị biệt danh và mention cá nhân/toàn nhóm cho cả Zalo và Messenger theo capability; đây là yêu cầu cần kiểm chứng riêng từng nền tảng và loại hội thoại. Bổ sung hội thoại lưu trữ, tin nhắn chờ và spam Messenger, cùng tin nhắn người lạ Zalo; cụ thể hóa C05/C06 trong ma trận chức năng. Phân loại theo dữ liệu nền tảng, tách khỏi lưu trữ hoặc bộ lọc local.

#### Thứ tự triển khai và đầu ra

1. **G4.1 — Xác minh connector và hợp đồng dữ liệu.** Đối chiếu đúng phiên bản `zca-js` đang khóa (hiện 2.2.0). Lập bảng API, payload, phân trang, sự kiện và lỗi theo tài khoản. Zalo có các bề mặt cần thử: `findUser`, `getAllFriends`, `getFriendRecommendations`, `getSentFriendRequest`, `getFriendRequestStatus`, `sendFriendRequest`, `acceptFriendRequest`, `rejectFriendRequest`, `undoFriendRequest` và `friend_event`. Lời mời đã nhận lấy từ `getFriendRecommendations()` bằng loại `ReceivedFriendRequest`, tách khỏi gợi ý kết bạn; không giả định có API `getReceivedFriendRequest`. Kiểm chứng độ đầy đủ của danh sách và khả năng truy xuất sau thời gian offline trước khi chốt cơ chế đồng bộ. Ghi riêng kết quả kiểm tra mã thư viện và kết quả live; chưa thử thật thì chưa gán C2.
2. **G4.2 — Danh bạ theo nền tảng (đã nghiệm thu có giới hạn ngày 10/11/2026; lời mời Zalo hoãn).** Bổ sung màn hình danh bạ theo tài khoản với tên, avatar, tìm/lọc local, trạng thái đang tải/rỗng/lỗi và làm mới. Tải `getAllFriends()` theo phân trang thực tế, dedup theo ID và chỉ đối soát xóa bạn sau khi lượt tải đầy đủ thành công. Mất mạng vẫn xem dữ liệu đã lưu với thông tin lần đồng bộ; danh bạ phải tách khỏi danh sách hội thoại vì một người bạn có thể chưa có chat. Chọn bạn để mở đúng hội thoại hiện có hoặc khởi tạo đích chat mới; không tạo tin, unread hay thời gian hoạt động giả.
3. **G4.3 — Tìm người qua số điện thoại và mở chat.** Có luồng tìm kiếm remote riêng với tìm trong danh bạ/tin nhắn local. Chuẩn hóa và kiểm tra số điện thoại theo định dạng connector hỗ trợ, chỉ tra cứu khi người dùng chủ động tìm; hiển thị tên/avatar/ID nguồn và trạng thái quan hệ khi lấy được. Phân biệt không tìm thấy/không thể tra cứu theo phản hồi thực, số không hợp lệ, quyền riêng tư, giới hạn tần suất, offline và hết phiên; không khẳng định số chưa đăng ký từ lỗi không rõ. Kết quả cho phép mở chat hoặc gửi lời mời khi capability cho phép. Mở chat theo ID trả về phải tái sử dụng hội thoại cũ, dùng đúng tài khoản và đi qua composer/outbox hiện có; chỉ gửi khi người dùng bấm gửi. Xử lý trường hợp Zalo không cho nhắn người lạ; không bảo đảm mọi số đều tìm được hoặc mọi người lạ đều nhận được tin.
4. **G4.4 — Quản lý lời mời kết bạn Zalo.** Có hai danh sách Đã nhận/Đã gửi, tách gợi ý kết bạn; hiện tên/avatar, lời nhắn và thời gian nếu nguồn cung cấp. Hỗ trợ gửi lời mời kèm lời nhắn, chấp nhận, từ chối và thu hồi lời mời đã gửi. Dùng `getFriendRequestStatus()` để đối soát quan hệ khi cần; khóa thao tác trùng đang chờ và cập nhật danh bạ/danh sách lời mời khi kết quả xác định. Phân biệt đã là bạn, đã gửi, được mời, bị hạn chế và kết quả chưa rõ theo dữ liệu thực; không tự retry mutation khi timeout. Khi thao tác từ app chính chủ hoặc thiết bị khác, nhận `friend_event` rồi đối soát; sau reconnect/restart có tải lại để bù sự kiện bỏ lỡ. Giữ khả năng xem trạng thái cũ khi offline, không báo thao tác remote thành công chỉ từ cập nhật local.
5. **G4.5 — Biệt danh và tên hiển thị Zalo/Messenger.** Đọc và đồng bộ biệt danh người dùng đã đặt trên nền tảng, tách khỏi tên hồ sơ gốc và ID. Chat cá nhân dùng biệt danh ở dòng inbox và tiêu đề/thông tin hội thoại; chat nhóm giữ tên nhóm, dùng biệt danh cho tên tác giả tin nhắn. Dùng thống nhất trong danh bạ, danh sách thành viên và bộ chọn mention; tìm được theo cả tên gốc và biệt danh. Thứ tự hiển thị: biệt danh hợp lệ đúng phạm vi → tên hồ sơ → nhãn fallback; không đoán biệt danh từ chênh lệch hai tên. Zalo đối chiếu `displayName`/`zaloName`, dữ liệu alias và sự kiện trên phiên bản đang dùng; Messenger xác minh `Nickname` và phạm vi theo hội thoại/thành viên, không áp biệt danh của một nhóm sang nhóm khác. Lưu khóa nền tảng + tài khoản + ID người dùng và ID hội thoại khi nguồn quy định; hai người trùng tên vẫn là hai danh tính. Phản ánh đổi/xóa biệt danh từ app chính chủ, làm mới sau reconnect/restart; cập nhật tên hiển thị của tin đã lưu mà không sửa nội dung tin gốc, trích dẫn hay offset mention. Phạm vi này là đọc/hiển thị biệt danh đã đặt; UI đặt/xóa biệt danh remote là đầu việc riêng cần chốt capability, không tự gọi API đổi tên khi đồng bộ.
6. **G4.6 — Mention cá nhân và toàn nhóm Zalo/Messenger.** Gõ `@` trong composer nhóm mở danh sách thành viên đúng hội thoại, tìm theo tên/biệt danh, hiện avatar và hỗ trợ bàn phím; chọn một hay nhiều người bằng ID, hoặc chọn Mọi người. `@all`/`@mọi người` là lựa chọn toàn nhóm; `@Tên`/`@Biệt danh` là lựa chọn cá nhân. Chỉ chuỗi văn bản có dấu `@` không tự trở thành mention; lựa chọn phải mang metadata ID/loại/vị trí/độ dài, bảo toàn qua draft, chỉnh sửa composer, outbox và retry có đối soát. Kiểm tra cách tính offset theo từng connector với tiếng Việt/emoji/UTF-16; xóa hoặc sửa vùng mention phải cập nhật metadata, không tag nhầm người. Zalo kiểm chứng `mentions` và UID `-1` cho toàn nhóm; Messenger kiểm chứng `MentionData`, loại mention theo thread và đường gửi mã hóa, không suy từ nhóm thường sang E2EE hoặc từ tên enum sang khả năng hoạt động thật. Nhận và lưu mention từ tin mới/lịch sử, hiển thị phân biệt mention thật với text thường; ánh xạ ID sang tên hiển thị mà giữ nội dung nguồn và range gốc, có fallback khi thành viên đã rời nhóm/thiếu hồ sơ. Áp capability/quyền nhóm/giới hạn nền tảng, báo rõ trường hợp không hỗ trợ; không giả lập mention toàn nhóm bằng gửi lặp tới từng thành viên, không bảo đảm vượt mute hoặc cài đặt thông báo của người nhận.
7. **G4.7 — Đọc các hộp thư đặc biệt.** Messenger: kiểm chứng các nguồn truy vấn và metadata thư mục `ARCHIVED`, `PENDING`, `SPAM` của `messagix` đúng commit đang khóa; triển khai danh sách riêng cho hội thoại lưu trữ, tin nhắn chờ và spam, có phân trang, mở đọc timeline/media, trạng thái tải/rỗng/lỗi và giới hạn lịch sử. Kiểm chứng riêng hội thoại thường và E2EE; tên enum hoặc hàm có chữ archive không đủ chứng minh hỗ trợ thư mục lưu trữ vì archive lịch sử mã hóa là khái niệm khác. Zalo: nghiên cứu đường lấy đầy đủ hộp Tin nhắn từ người lạ, gồm danh sách cũ, tin mới và đồng bộ sau offline; nếu connector chỉ cung cấp một phần thì hiển thị phần đã nhận với giới hạn rõ ràng. Quan hệ chưa kết bạn chỉ là metadata liên hệ, không đủ để kết luận hội thoại thuộc hộp người lạ; `getArchivedChatList()` cũng không thay nguồn tin người lạ. Không suy ra hộp trống khi truy xuất thất bại hoặc chưa hỗ trợ. Lưu trạng thái thư mục nguồn theo tài khoản/hội thoại, giữ trạng thái chưa xác định khi thiếu bằng chứng; hội thoại đổi thư mục vẫn giữ ID, timeline và draft, không nhân đôi. Đối soát sự kiện chuyển hộp từ app chính chủ, phân trang và reconnect; thống nhất badge/unread với quy tắc nền tảng và không đẩy tin lịch sử lên đầu như tin mới.
8. **G4.8 — Quản lý hội thoại trong hộp thư đặc biệt.** Tách capability theo từng thao tác: Messenger lưu trữ/bỏ lưu trữ, chấp nhận hoặc trả lời tin nhắn chờ, chuyển khỏi spam; Zalo trả lời/kết bạn/chặn người lạ; xóa/chặn theo nền tảng khi được xác minh. Phân biệt rõ thao tác remote với ẩn/lưu trữ local và phạm vi xóa trên máy/nền tảng. Mở danh sách hoặc đọc preview không tự chấp nhận, gửi phản hồi hay đổi thư mục. Kiểm chứng quy tắc read receipt khi mở timeline và khi trả lời; áp chính sách riêng cho hộp chờ/spam/người lạ trước luồng tự đánh dấu đọc G3, không gửi receipt chỉ vì mở xem khi nền tảng chưa cho phép. Mô tả hệ quả nếu trả lời đồng thời chấp nhận/chuyển hộp theo giao thức; chỉ thực hiện khi người dùng chọn thao tác đó. Mutation có pending/failed/unknown, khóa thao tác lặp và đối soát sau timeout thay vì retry mù. Trường hợp không có API phải ghi giới hạn, không báo hoàn tất bằng thay đổi local. Không tự tải media/preview URL từ hộp này trước khi chốt hành vi và chính sách tải phù hợp, tránh kích hoạt truy cập ngoài ý muốn từ nội dung chưa được chấp nhận.
9. **G4.9 — Đồng bộ và hiển thị nền/chủ đề Messenger.** Đọc chủ đề đã đặt trên Messenger cho từng hội thoại cá nhân/nhóm; xác minh mapping theme ID trong thread, dữ liệu `LSUpsertTheme`/`LSUpsertGradientColor` và sự kiện `LSUpdateThreadTheme` trên đúng commit `messagix` đang dùng. Không suy từ tên trường/enum rằng mapping hoặc tài nguyên đã dùng được. Lấy và hiển thị ảnh nền khi có `BackgroundUrl`, màu/gradient và các thuộc tính chủ đề có thể tái hiện phù hợp; phân biệt nền vùng tin nhắn với màu bong bóng và chủ đề toàn ứng dụng. Giữ đúng phạm vi nền tảng + tài khoản + hội thoại, chọn biến thể sáng/tối khi nguồn cung cấp. Đồng bộ lần đầu, thay/đặt lại chủ đề từ app chính chủ, reconnect và restart; kiểm chứng riêng hội thoại thường/E2EE. Mở rộng connector → schema → Rust/SQLite → DTO → UI cho metadata theme, tải tài nguyên qua đường phù hợp Tauri/CSP và xác thực, không đưa cookie/token xuống frontend. Cache/gộp yêu cầu, giới hạn tải đồng thời, làm mới URL hết hạn và hủy yêu cầu không còn cần; đổi hội thoại không để ảnh nền của hội thoại trước hiển thị sang hội thoại sau. Dữ liệu thiếu, ảnh lỗi, offline hoặc chủ đề động chưa hỗ trợ dùng màu/gradient fallback khi có, cuối cùng dùng nền mặc định; lưu rõ mức hỗ trợ, không báo tái hiện đầy đủ khi chỉ lấy được ảnh tĩnh. Bảo đảm tương phản chữ, reaction, receipt, menu/composer và khả năng cuộn/hiệu năng khi ảnh tải xong; cho phép tắt hiển thị nền nền tảng trong app mà không đổi chủ đề trên Messenger. Phạm vi này chỉ đọc/đồng bộ/hiển thị nền Messenger; không bao gồm đặt nền remote, chọn ảnh local riêng hay đồng bộ nền Zalo.
10. **G4.10 — Tích hợp, hiệu năng và nghiệm thu.** Mở rộng luồng connector → protocol/schema → Rust/SQLite → DTO/IPC → React cho hồ sơ, quan hệ, lời mời, biệt danh có phạm vi, metadata mention, thư mục nguồn, trạng thái chấp nhận hội thoại và metadata nền/chủ đề Messenger; tái sử dụng metadata ảnh của G3.5. Migration giữ dữ liệu hiện tại; khóa hồ sơ/quan hệ theo nền tảng + tài khoản + ID nguồn, không gộp người cùng tên. Tái sử dụng luồng avatar và cache đã triển khai ở G3.5. Tách cache/dữ liệu giữa tài khoản, xử lý logout theo chính sách dữ liệu; không log số điện thoại, nội dung lời mời hay bí mật. Bổ sung loading/error, thao tác bàn phím/focus và kiểm tra sáng/tối cho các màn hình mới.

**Trước G4.10 — Hiển thị nội dung tin nhắn:** Đưa lịch sử gọi thoại/video, thẻ link và thông báo hệ thống vào timeline. Hiển thị trạng thái và thời lượng từ dữ liệu cuộc gọi, tên/mô tả và thumbnail từ thẻ link, cùng nội dung đổi biệt danh, chủ đề và các thông báo hệ thống đã nhận diện. Ảnh link dùng cache media và chỉ tải khi vào vùng nhìn. Khi nhận lại tin cũ, bổ sung metadata theo ID nguồn. Phạm vi cuộc gọi ở bước này là lịch sử, còn tích hợp gọi thuộc G5.

Các phụ thuộc: G4.1 chốt hợp đồng cho các nhánh sau; G4.2 cung cấp định danh và mở chat cho G4.3; G4.4 tái sử dụng hồ sơ/quan hệ từ G4.2–G4.3. G4.5 chốt quy tắc tên hiển thị và dữ liệu biệt danh trước khi hoàn thiện bộ chọn mention G4.6; danh sách thành viên và quyền nhóm của G4 cung cấp đích mention đúng ID. G4.7 xác minh và cung cấp dữ liệu hộp thư cho G4.8; tái sử dụng quan hệ bạn bè của G4.2–G4.4 nhưng không dùng quan hệ đó thay metadata thư mục. G4.9 xác minh độc lập dữ liệu và sự kiện theme Messenger, tái sử dụng đường tải/cache ảnh phù hợp của G3.5; G4.10 kiểm chứng toàn bộ luồng trước khi đánh dấu đạt. Các màn hình G4 tái sử dụng thành phần avatar của G3.5.

#### Tiêu chí nghiệm thu bổ sung G4

- **Danh bạ Zalo:** lấy đủ các trang mà connector cung cấp, không trùng hoặc mất bạn khi trang lỗi; tìm local, làm mới, mở chat cũ/mới và xem cache offline hoạt động. Đối chiếu số lượng và một tập hồ sơ với app chính chủ; ghi rõ nếu endpoint giới hạn độ đầy đủ.
- **Tìm số và chat mới:** thử số hợp lệ của người được chỉ định, định dạng sai, không có kết quả và các lỗi quyền riêng tư/giới hạn theo khả năng tái hiện. Kết quả mở đúng người, đúng tài khoản, không tạo hội thoại trùng; gửi tin và nhận phản hồi đi qua luồng inbox/outbox hiện có, không tự gửi lời chào hay lời mời.
- **Lời mời:** kiểm tra riêng đã nhận/đã gửi/rỗng, gửi/chấp nhận/từ chối/thu hồi và chuyển thành bạn bè; đối soát thao tác từ thiết bị khác. Test replay, sự kiện đảo thứ tự, reconnect, hết phiên, đổi tài khoản và timeout sau mutation; không có thao tác lặp do retry mù hoặc trạng thái thành công giả.
- **Biệt danh hai nền tảng:** đối chiếu biệt danh đã đặt trên app chính chủ ở chat cá nhân và ít nhất hai nhóm có phạm vi biệt danh khác nhau khi nền tảng hỗ trợ; kiểm tra tên trùng, đổi/xóa biệt danh, thiếu hồ sơ, tin cũ/mới, restart và đổi tài khoản. Tên nhóm giữ nguyên, tác giả dùng đúng biệt danh trong phạm vi của mình; tên gốc/ID và nội dung nguồn vẫn được bảo toàn. Không dùng tên hiển thị làm khóa gom cụm hoặc khóa nhận diện.
- **Mention hai nền tảng:** thử riêng tag cá nhân, nhiều người và toàn nhóm trên Zalo, Messenger thường và Messenger E2EE khi có; kiểm chứng nhận diện mention và tác động thông báo theo cài đặt trên app chính chủ, không chỉ ACK gửi. Có test tên trùng, tìm bằng biệt danh, emoji trước/trong mention, nhiều range, sửa/xóa/paste/draft, thành viên rời nhóm, thiếu quyền, history/replay/reconnect và kết quả gửi chưa rõ. Thay biệt danh không làm lệch range hoặc đổi đích mention; không phát lại thông báo cho tin lịch sử. Trường hợp chưa xác minh hoặc không hỗ trợ phải ghi riêng, không gán đạt cho toàn nền tảng.
- **Hộp thư Messenger:** đối chiếu danh sách lưu trữ/chờ/spam với app chính chủ, ít nhất một hội thoại được chỉ định trong từng hộp khi có dữ liệu; thử nhiều trang, thư mục rỗng, lỗi/thiếu quyền, lịch sử và media, thường/E2EE riêng. Tin mới và chuyển hộp từ thiết bị khác được phản ánh đúng, không nhân đôi hoặc sai unread sau restart/reconnect. Kiểm chứng riêng lưu trữ/bỏ lưu trữ, chấp nhận/trả lời và chuyển khỏi spam; thiếu case hoặc API ghi chưa xác minh/không hỗ trợ, không gán đạt chung.
- **Tin người lạ Zalo:** kiểm chứng riêng tin mới và danh sách/lịch sử người lạ đã có trước khi kết nối, phân biệt người chưa kết bạn đang ở inbox thường với hộp người lạ thực tế. Đối chiếu sau kết bạn/trả lời/chặn từ thiết bị khác, làm mới và restart; chỉ ghi đầy đủ khi đã chứng minh đường truy xuất đủ, không lấy listener tin mới hoặc danh bạ làm bằng chứng thay thế.
- **Tác động khi xem và thao tác:** kiểm tra mở danh sách/preview/timeline không gửi tin, lời mời hoặc tự chấp nhận; read receipt và tải media tuân thủ hành vi đã chốt. Test sự kiện chuyển hộp đảo thứ tự/replay, timeout trước/sau mutation, đổi tài khoản, hết phiên và lỗi phân trang; không mất timeline/draft hoặc tự chuyển hộp do retry. Các thao tác thay đổi trạng thái/xóa/chặn và gửi tin live chỉ thử trên hội thoại/tài khoản được người dùng chỉ định cho đúng thao tác.
- **Nền/chủ đề Messenger:** đối chiếu app chính chủ cho chat cá nhân/nhóm và thường/E2EE riêng; thử ảnh nền, màu/gradient, mặc định và chủ đề có phần không hỗ trợ. Đổi/đặt lại chủ đề từ thiết bị khác, mở lần đầu, đổi nhanh hội thoại, reconnect/restart/offline và URL lỗi/hết hạn phải giữ đúng nền theo tài khoản/hội thoại, có fallback và không retry vô hạn. Test mapping theme/thread, sự kiện replay/đảo thứ tự theo version/thời gian nguồn khi có, migration/cache và UI sáng/tối; ảnh tải xong không làm nhảy vị trí đọc. Kiểm chứng chữ/thao tác vẫn đọc được và lựa chọn tắt nền chỉ có hiệu lực local. Chưa có dữ liệu hoặc chưa tái hiện đủ theme phải ghi rõ, không đánh dấu đạt chung cho mọi chủ đề. Không đổi chủ đề trên tài khoản thật để thử nếu chưa có chỉ định của người dùng.
- **Bằng chứng:** unit/contract cho mapping, phân loại lời mời, phân trang, cache và lỗi; integration cho migration/persistence/đối soát; UI cho thao tác và fallback; native/live trên Zalo cho phần danh bạ/kết bạn và riêng từng nền tảng/loại hội thoại cho biệt danh/mention, các hộp thư đặc biệt và nền/chủ đề Messenger. Thử nghiệm gửi tin hoặc thay đổi quan hệ chỉ thực hiện với tài khoản/người nhận do người dùng chỉ định cho đúng thao tác. Fixture không thay bằng chứng live; ghi phiên bản, ngày thử, kết quả và giới hạn vào báo cáo G4, FEATURES.md và STATUS.md khi triển khai.

Ước lượng G4 **2–3 tuần hiện là mốc cơ sở trước khi chi tiết hóa bổ sung này**, không phải cam kết chứa toàn bộ khối lượng mới. Sau G4.1, ước lượng phần danh bạ/kết bạn, biệt danh/mention, đọc/quản lý các hộp thư đặc biệt và nền/chủ đề Messenger, đối chiếu với công việc G4 sẵn có rồi cập nhật cửa sổ G4–G6 và tổng kế hoạch nếu cần; không tự giảm phạm vi hoặc dùng hết thời gian làm tiêu chí đạt. Việc bổ sung tài liệu này không thay đổi trạng thái triển khai hay nghiệm thu hiện tại.

### Hạng mục sau G4 — gợi ý emoji theo nội dung tiếng Việt (05/11/2026)

Theo yêu cầu người dùng, chỉ bắt đầu phát triển sau khi hoàn tất G4. Trạng thái: **đã lên kế hoạch, chưa triển khai (I0)**; không phải điều kiện nghiệm thu G4 và chưa cộng thời lượng vào ước lượng G5. Chốt ước lượng và thứ tự thực hiện khi kết thúc G4.

- **Hướng kỹ thuật:** dùng dữ liệu tên/từ khóa tiếng Việt từ `emojibase-data/vi`, kết hợp Fuse.js để tìm gần đúng. Xử lý cục bộ/offline, không gửi bản nháp đến dịch vụ bên ngoài; tiếp tục dùng hình Apple và lựa chọn màu da đã lưu. Chọn phiên bản dữ liệu tương thích, chỉ gợi ý emoji có trong bộ hình hiện tại.
- **Nhận diện:** chuẩn hóa tiếng Việt có dấu/không dấu, từ khóa và cụm từ, cách viết chat phổ biến; bổ sung quy tắc ngữ cảnh/phủ định như “không vui”. Emojibase/Fuse.js cung cấp dữ liệu và tìm kiếm, không tự bảo đảm hiểu ý nghĩa toàn câu; bổ sung bộ cụm từ và kiểm thử riêng cho tiếng Việt.
- **Trải nghiệm:** sau khoảng dừng gõ 300–500 ms, hiện tối đa 3–5 gợi ý gần ô nhập; không hiện khi không có kết quả đủ phù hợp. Bấm hoặc chọn bằng bàn phím để chèn tại con trỏ; không tự thay chữ hoặc gửi tin. Có thể đóng/tắt gợi ý; ưu tiên emoji thường chọn và màu da theo từng emoji đã lưu trên máy.
- **Nghiệm thu:** đối chiếu câu tiếng Việt có/không dấu, lỗi gõ phổ biến, cụm từ nhiều nghĩa và phủ định; không chặn nhập liệu/IME hoặc xung đột Enter gửi, Ctrl+Enter xuống dòng, menu mention của G4. Kiểm tra offline, hiệu năng với bản nháp dài, sáng/tối, bàn phím, vị trí con trỏ, lựa chọn màu da và đổi hội thoại không mang gợi ý cũ sang. Phạm vi là gợi ý emoji trong composer; không mở rộng giới hạn reaction của connector Zalo.

Nguồn tham khảo: [Emojibase datasets](https://emojibase.dev/docs/datasets/), [Fuse.js](https://github.com/krisk/Fuse). Mô hình ngữ nghĩa/AI là hướng đánh giá sau nếu bộ từ khóa chưa đủ; chưa đưa vào phạm vi triển khai này.

**G5:** Thử cuộc gọi 1–1/nhóm, audio/video/screen share riêng biệt; thiết bị và quyền mic/camera; phục hồi lịch sử mã hóa; đối chiếu ma trận với app chính chủ. Chức năng không làm được có báo cáo, không nút giả. Nếu yêu cầu đầy đủ còn thiếu, đánh dấu mục tiêu sản phẩm chưa đạt.

**G6:** Kiểm tra 8 giờ chạy nền và nhiều chu kỳ sleep/wake; lỗi mạng/sidecar/update/migration; hiệu năng; quyền IPC; log; installer và cập nhật khi sẵn hạ tầng; hướng dẫn backup/cache/logout; người dùng dùng thử thực tế rồi xác nhận từng mốc.

## 9. Nghiệm thu và kiểm thử

### Tình huống bắt buộc

1. Nhận tin Messenger và Zalo xen kẽ; đúng tài khoản, nhóm/người gửi, thứ tự và chưa đọc.
2. Hai cuộc trò chuyện cùng tên/ID nguồn không bị trộn; bấm gửi không chuyển nhầm nền tảng.
3. Tải lịch sử cũ không đẩy hội thoại lên đầu; phân trang không nhảy cuộn hoặc nhân đôi.
4. Ngắt mạng khi đang gửi; reconnect và đối soát trường hợp gửi thành công nhưng chưa nhận xác nhận. Không retry mù khi kết quả chưa rõ.
5. Mở đồng thời app chính chủ, gửi từ thiết bị khác, sửa/thu hồi/reaction từ cả hai phía.
6. Khởi động lại app, sidecar lỗi, sleep/wake, phiên hết hạn và QR/xác thực lại khi cần.
7. Tin mã hóa và lịch sử: ghi rõ khung thời gian lấy được, phần thiếu, ảnh hưởng khi thay thiết bị/khôi phục khóa.
8. Tệp lỗi/quá lớn, quyền nhóm không đủ, payload chưa hỗ trợ; lỗi hiển thị có khả năng khắc phục.
9. Thông báo mở đúng hội thoại; mute/mark read tuân thủ lựa chọn người dùng.
10. Cài mới/nâng cấp có migration, backup/restore và đăng xuất xóa dữ liệu theo chính sách đã công bố.

### Các lớp kiểm thử

- Unit/property-style khi phù hợp: ID mapping, inbox ordering, dedup, cursor, outbox transitions, quyền/capability.
- Connector contract: fixture đã ẩn danh hoặc tổng hợp, sự kiện đảo thứ tự/phát lại, timeout và schema không hợp lệ.
- Integration: Rust + SQLite thật + sidecar thử nghiệm; transaction, restart và migration.
- UI: keyboard, focus, list dài, timeline và composer bằng Playwright/Testing Library.
- Desktop thật: native IPC, notification, tray, mic/camera, filesystem và installer trên Windows. Browser mock không thay kiểm chứng native.
- Live connector: tài khoản do người dùng trực tiếp đăng nhập; người dùng chỉ định hội thoại/tài khoản thử trước khi gửi tin. Không gửi tin tới người khác để thử khi chưa được chỉ định.

### Mục tiêu chất lượng để đo ở G6

- Fixture 10.000 hội thoại và 100.000 tin local; list/timeline có ảo hóa, không tải toàn bộ media.
- Mở hội thoại đã cache: p95 dưới 500 ms trên máy nghiệm thu được ghi cấu hình; cập nhật UI sau khi connector nhận sự kiện: p95 dưới 300 ms. Không tính thời gian mạng nền tảng vào chỉ số xử lý local.
- Không crash hoặc mất dữ liệu trong bài chạy nền 8 giờ; thống kê CPU/RAM, queue và tốc độ tăng cache. Chốt ngân sách tài nguyên sau đo G0/G1 thay vì hứa Tauri luôn nhẹ.
- Không có lỗi đã biết gây gửi sai người, lộ thông tin xác thực, mất dữ liệu hoặc gửi trùng do retry mù.
- Chức năng được ghi “đã xác minh” phải có nền tảng, phiên bản, ngày thử, kịch bản và bằng chứng; mock chỉ chứng minh UI/logic.

## 10. Theo dõi tiến độ và thay đổi

STATUS.md phản ánh tiến độ thật; FEATURES.md theo dõi khả năng và triển khai riêng. Tài liệu này không tự cập nhật và không tạo lịch tự động.

Mỗi giai đoạn cập nhật: việc đã làm, việc tiếp theo, thời gian đã dùng/ước lượng còn lại, blocker, link evidence và thay đổi phạm vi. Cập nhật sau mỗi mốc kỹ thuật hoặc cuối tuần làm việc. Không dùng phần trăm suy đoán để báo đã hoàn thành.

Các trạng thái công việc: Chưa bắt đầu → Đang làm → Chờ xác minh → Đạt; có trạng thái Bị chặn khi cần. Tiến độ phần trăm chỉ tính từ đầu việc có trọng số đã thống nhất, không lấy số dòng code. Hoàn thành tài liệu không tính là tiến độ triển khai app.

Quyết định cần chốt ở G0/G1: kiến trúc Messenger, bản Windows mục tiêu, cách giữ khóa phiên, mã hóa DB, giới hạn tải lịch sử/cache, phạm vi nhiều tài khoản, chính sách đánh dấu đọc, license dự án và phương thức phân phối. Đây là đầu việc thiết kế, không phải yêu cầu phê duyệt để viết tài liệu.

## 11. Rủi ro và ứng phó

| Rủi ro | Ảnh hưởng | Cách xử lý và dấu hiệu kích hoạt |
|---|---|---|
| Connector không đăng nhập/không đọc tin mã hóa | Chặn nền tảng | Kiểm chứng G0; ngừng phụ thuộc giả định, báo bằng chứng và lựa chọn |
| Upstream thay đổi giao thức | Mất một phần chức năng | Pin version, contract tests, capability versioned, cập nhật connector độc lập |
| Giới hạn/hết phiên tài khoản | Không nhận/gửi được | Backoff, lỗi rõ, xác thực lại; không cam kết tránh hạn chế nền tảng |
| Matrix làm tăng hạ tầng | Khác giả định cục bộ, tăng vận hành | G0 lập sơ đồ dữ liệu và chi phí; chốt kiến trúc trước triển khai |
| Cuộc gọi không có giao thức dùng được | Không đạt mục tiêu đầy đủ | G0 thăm dò, G5 nghiên cứu có giới hạn; lập kế hoạch bổ sung nếu có hướng khả thi |
| Retry/echo không rõ | Gửi trùng hoặc mất trạng thái | Outbox unknown, đối soát, test lỗi trước/sau gửi |
| Dữ liệu nhạy cảm/cache tăng | Rò rỉ hoặc hết đĩa | Secret store, log redaction, đo dung lượng đĩa còn lại, báo đầy đĩa, mặc định giữ media và chính sách dọn tùy chọn |
| License/đóng gói sidecar | Không phân phối được như dự kiến | Rà soát sớm, artifact/license inventory; không chốt license app tùy tiện |

## 12. Nguồn và giới hạn xác minh

Tra cứu ngày 02/11/2026, dùng nguồn gốc dự án/tài liệu chính thức. Các nguồn xác nhận loại công nghệ và ứng viên, không chứng minh tính năng đã chạy trong Hinbox.

- [Tauri frontend configuration](https://v2.tauri.app/start/frontend/): UI frontend và cấu hình cho desktop.
- [Tauri external binaries](https://v2.tauri.app/develop/sidecar/): khả năng đóng gói sidecar; cần thử artifact theo target Windows.
- [Tauri capabilities](https://v2.tauri.app/security/capabilities/): phân quyền IPC.
- [Tauri Stronghold](https://v2.tauri.app/plugin/stronghold/): ứng viên kho bí mật.
- [mautrix-meta](https://github.com/mautrix/meta) và [README](https://github.com/mautrix/meta/blob/main/README.md): bridge Matrix–Messenger, chỉ dẫn setup và roadmap. Phải đọc roadmap/setup đúng commit ở G0.
- [zca-js](https://github.com/RFS-ADRENO/zca-js) và [tài liệu](https://zca-js.tdung.com/vi/): API Zalo không chính thức, ứng viên cho connector Node.js.

G0 đã chạy live connector và media theo phạm vi ghi rõ; G1 đã chạy native với sidecar ngoại tuyến. Chưa rà giấy phép theo từng file/phạm vi phân phối, benchmark sản phẩm hoặc kiểm chứng cuộc gọi. Không suy ra đầy đủ tính năng từ kết quả nền tảng.
