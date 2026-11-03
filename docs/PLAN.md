# Kế hoạch UnifiedInbox

Phiên bản kế hoạch: 1.2 — 03/11/2026. G0 đạt cổng cơ bản có giới hạn; G1 đã triển khai và qua kiểm tra nền tảng Windows. Xem G0.md, G0-MEDIA.md, G1.md và STATUS.md. G2 đang triển khai; chưa qua cổng nghiệm thu. Xem G2.md.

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
- Tệp media nằm trong cache có quota, TTL và thao tác xóa; không tự mở file thực thi. Kiểm tra tên, đường dẫn tải và loại tệp.
- Nội dung người khác gửi là dữ liệu không tin cậy: không thực thi HTML/script, hạn chế URL nguy hiểm, không gán quyền Tauri cho trang ngoài.
- Khi đăng xuất, cho chọn giữ/xóa lịch sử local; mô tả chính xác việc xóa trên máy so với xóa trên nền tảng và giới hạn xóa an toàn trên ổ đĩa.
- Khóa/phiên mã hóa Messenger phải có lifecycle riêng; không mặc định mã hóa đầu cuối của nền tảng bao phủ cả DB, log hoặc bridge của app.
- Kiểm tra giấy phép từng dependency trước khi phân phối. mautrix-meta công bố AGPL-3.0 cùng thông tin license khác; cần đọc chính xác phạm vi mã dùng lại. Không mặc định giấy phép MIT của app bao phủ dependency.

## 8. Giai đoạn, thời gian và đầu ra

Ước lượng ban đầu cho một lập trình viên làm toàn thời gian với hỗ trợ công cụ, có tài khoản và thiết bị thử nghiệm sẵn. Không phải cam kết thời gian chạy của agent. Tính theo tuần làm việc tương đối từ lúc bắt đầu triển khai; chưa ấn định ngày bắt đầu. Khối lượng nghiên cứu giao thức có độ bất định cao.

| Giai đoạn | Thời lượng | Lịch theo phương án 15 tuần | Đầu ra | Điều kiện hoàn thành |
|---|---:|---|---|---|
| G0 — Kiểm chứng kết nối | 1–2 tuần | Tuần 1–2 | Hai spike connector, ma trận khả năng, quyết định kiến trúc Messenger | Chạy thật đăng nhập/gửi/nhận/nhóm/khôi phục; báo cáo lịch sử, mã hóa, media, gọi; xác định cổng khả thi |
| G1 — Nền tảng ứng dụng | 1 tuần | Tuần 3 | Tauri/React, schema, migrations, secret store, supervisor, CI local | App chạy Windows; IPC có schema; migration và quản lý bí mật qua kiểm thử |
| G2 — Hộp thư cơ bản chạy thật | 2–3 tuần | Tuần 4–6 | Hai tài khoản trong một inbox, chat cá nhân/nhóm, outbox và sync | Tin mới đúng hội thoại/thứ tự, gửi đúng tài khoản, khởi động lại và mất mạng không gây nhân đôi trong các ca thử |
| G3 — Media và tương tác | 2 tuần | Tuần 7–8 | Ảnh/video/file/voice, reply/reaction/sticker và thao tác tin theo capability | Các dòng tính năng được giao G3 có bằng chứng; gửi lỗi và payload lạ được xử lý |
| G4 — Hội thoại và tính năng riêng | 2–3 tuần | Tuần 9–11 | Tìm kiếm, nhóm, mute/pin/archive, nhiều tài khoản, tính năng riêng | Phân biệt local/remote; quyền nhóm và các biến thể nền tảng được thử |
| G5 — Khoảng thiếu và tính năng khó | 2 tuần nghiên cứu có giới hạn | Tuần 12–13 | Đánh giá/tích hợp phần còn thiếu: gọi, screen share, lịch sử mã hóa, đồng bộ đặc thù | Mỗi khoảng thiếu có kết quả và bằng chứng; chỉ đánh dấu tương đương khi thực sự chạy |
| G6 — Ổn định và đóng gói | 2 tuần | Tuần 14–15 | Bản Windows thử nghiệm, báo cáo QA, installer, hướng dẫn và danh sách giới hạn | Qua các tiêu chí phát hành bên dưới; thời gian theo dõi ổn định nằm trong G6 |

Tổng cơ sở G0–G6: **12–15 tuần**, với điều kiện qua cổng G0 và không cần nghiên cứu giao thức ngoài khả năng connector. Đây là thời gian dự kiến đến bản thử nghiệm tích hợp theo phạm vi đã xác minh, không phải cam kết đủ 100% tính năng chính chủ.

Cập nhật sau G0 ngày 02/11/2026: cổng cơ bản đã đạt trong đợt thử hiện tại; thời lượng 1–2 tuần của G0 phía trên là ước lượng ban đầu. G1 sau đó đã triển khai ngày 03/11/2026; G2 đang triển khai, G3–G6 chưa bắt đầu và chưa đo vận tốc tích hợp, vì vậy không tự rút ngắn lịch chỉ từ tốc độ spike. Media đầy đủ và gọi còn chưa được nghiệm thu, tiếp tục giữ trong ma trận khoảng thiếu.

Mốc G2 có thể đạt khoảng **tuần 4–6** kể từ ngày bắt đầu. Mốc G3 khoảng **tuần 6–8**. Dự phòng thay đổi upstream/đóng gói: **3–5 tuần**, nâng khoảng kế hoạch bản thử lên **15–20 tuần** nếu sử dụng hết dự phòng. Không cộng trùng thời gian nghiên cứu đã nằm trong G0/G5.

G5 chỉ là thời gian nghiên cứu ban đầu; nếu cuộc gọi, mã hóa hoặc giao thức riêng cần tự xây lại, phải lập nhánh kế hoạch và ước lượng mới. Mốc đầy đủ mọi chức năng hiện **chưa thể ước lượng đáng tin cậy**, có thể không khả thi với các kết nối có sẵn. Không báo G5 hoàn thành chức năng chỉ vì hết thời gian nghiên cứu.

### Công việc cụ thể theo giai đoạn

**G0:** Chốt phiên bản thử; kiểm tra license; kiểm kê thao tác ứng dụng chính chủ; kết nối từng nền tảng; ghi log đã lọc và test evidence; thử 1–1/nhóm, media, phiên/mã hóa/lịch sử; đánh giá phương án Matrix và yêu cầu runtime; cập nhật ước lượng và capability.

**G1:** Khởi tạo source độc lập, định dạng/lint/typecheck; migration DB; hợp đồng IPC versioned; lifecycle sidecar; kho bí mật; lỗi có cấu trúc; skeleton UI kết nối với dữ liệu kiểm thử được gắn nhãn; quyết định mã hóa DB.

**G2:** Tích hợp sự kiện thật của hai nền tảng; list/pagination; mapping ID; text composer; draft; thông báo; unread; cursor; outbox và đối soát echo; reconnect; bảo toàn lựa chọn khi thứ tự inbox thay đổi.

**G3:** Upload/download/cancel theo khả năng, cache/quota, preview; reply/reaction/edit/recall/sticker; voice recording nếu connector hỗ trợ; trạng thái media lỗi và tin không hỗ trợ; xác minh thao tác cập nhật trên app chính chủ.

**G4:** Quản lý nhóm và quyền; tìm kiếm local/remote tách biệt; local pin/mute/archive và remote khi có; nhiều tài khoản; message requests/archived conversations; poll, mention, nội dung riêng sau khi kiểm chứng.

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
| Dữ liệu nhạy cảm/cache tăng | Rò rỉ hoặc hết đĩa | Secret store, log redaction, quota, TTL, chính sách xóa và mã hóa minh bạch |
| License/đóng gói sidecar | Không phân phối được như dự kiến | Rà soát sớm, artifact/license inventory; không chốt license app tùy tiện |

## 12. Nguồn và giới hạn xác minh

Tra cứu ngày 02/11/2026, dùng nguồn gốc dự án/tài liệu chính thức. Các nguồn xác nhận loại công nghệ và ứng viên, không chứng minh tính năng đã chạy trong UnifiedInbox.

- [Tauri frontend configuration](https://v2.tauri.app/start/frontend/): UI frontend và cấu hình cho desktop.
- [Tauri external binaries](https://v2.tauri.app/develop/sidecar/): khả năng đóng gói sidecar; cần thử artifact theo target Windows.
- [Tauri capabilities](https://v2.tauri.app/security/capabilities/): phân quyền IPC.
- [Tauri Stronghold](https://v2.tauri.app/plugin/stronghold/): ứng viên kho bí mật.
- [mautrix-meta](https://github.com/mautrix/meta) và [README](https://github.com/mautrix/meta/blob/main/README.md): bridge Matrix–Messenger, chỉ dẫn setup và roadmap. Phải đọc roadmap/setup đúng commit ở G0.
- [zca-js](https://github.com/RFS-ADRENO/zca-js) và [tài liệu](https://zca-js.tdung.com/vi/): API Zalo không chính thức, ứng viên cho connector Node.js.

G0 đã chạy live connector và media theo phạm vi ghi rõ; G1 đã chạy native với sidecar ngoại tuyến. Chưa rà giấy phép theo từng file/phạm vi phân phối, benchmark sản phẩm hoặc kiểm chứng cuộc gọi. Không suy ra đầy đủ tính năng từ kết quả nền tảng.
