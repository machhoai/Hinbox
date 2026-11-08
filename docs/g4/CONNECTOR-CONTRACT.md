# G4.1 — Hợp đồng connector, 07/11/2026

Cập nhật 08/11: G4.2 đã triển khai và đọc danh bạ thật 182 bạn/1 trang nguồn qua `getAllFriends`; xem [CONTACTS](CONTACTS.md). Kết quả source/offline và snapshot dưới đây giữ đúng phạm vi lượt G4.1; không dùng live đọc friends để nâng các API request/mutation khác thành C2.

## Phiên bản và mức chứng minh

- Zalo: npm `zca-js@2.2.0`, integrity theo `research/upstream-lock.json`; checkout nghiên cứu `2a7e360257dfe98e2eb48dc46bbf389834be7e0b`.
- Messenger: `mautrix-meta` tại `a43d6ac3f831940a50a0810075756b7c9dd34831`; Go module dùng `replace` tới checkout này.
- Kiểm tra nguồn hai checkout không có thay đổi tracked. Snapshot [source-audit.json](source-audit.json) ghi SHA-256 các tệp đã rà, gồm npm JS/type, TypeScript nguồn và các schema/task Messenger liên quan.
- **C1/source + offline contract; chưa C2/live cho các chức năng mới.** SDK được gọi qua API factory thật nhưng HTTP được thay toàn bộ bằng transport giả lập tới hostname `.invalid`. Không đăng nhập, không khởi động listener hoặc gửi request thật trong bộ test.

## Zalo — API xác nhận trong SDK đang cài

Các đường dẫn dưới đây là đường dẫn tương đối trên service map do phiên đăng nhập cung cấp; host/cookie/IMEI/khóa nằm trong adapter, không xuống UI. Các API dùng AES params và `ZaloApiError.code`, không suy nghĩa từ chuỗi lỗi.

| API và thứ tự tham số | HTTP/path | Kết quả nguồn | Phân trang/giới hạn cần ghi |
|---|---|---|---|
| `getAllFriends(count=20000, page=1, avatarSize=Small)` | GET profile `/api/social/friend/getfriends` | `User[]`: `userId`, `zaloName`, `displayName`, `avatar`, `isFr`, `isBlocked`… | Gửi `count,page,incInvalid=1,actiontime=0`; không có total/cursor/hasMore trong type. Giới hạn thực tế và độ đầy đủ cần live. |
| `findUser(phoneNumber, avatarSize=Large)` | GET friend `/api/friend/profile/get` | `UserBasic`: **`uid`, `zalo_name`, `display_name`**, khác tên trường của danh bạ | SDK chỉ đổi tiền tố `0` thành `84` khi `language=vi`; chưa chuẩn hóa `+84`, dấu cách hoặc kiểm tra đủ định dạng. G4.3 phải làm trước khi gọi. |
| `getFriendRecommendations()` | GET friend `/api/friend/recommendsv2/list` | `{expiredDuration,collapseMsgListConfig,recommItems:[{recommItemType,dataInfo}]}` | Không có tham số phân trang trong SDK. Lời mời đã nhận: **`dataInfo.recommType=ReceivedFriendRequest(2)`**; `1` là gợi ý. Không có `getReceivedFriendRequest`. |
| `getSentFriendRequest()` | GET friend `/api/friend/requested/list` | Map theo user ID; mỗi giá trị có `userId`, tên/avatar, `fReqInfo:{message,src,time}` | Không có tham số phân trang. SDK lưu ý lỗi 112 khi không có lời mời; chưa xác minh nên **không chuyển lỗi 112 thành danh sách rỗng**. |
| `getFriendRequestStatus(friendId)` | GET friend `/api/friend/reqstatus` | `{is_friend,is_requested,is_requesting,addFriendPrivacy,isSeenFriendReq}` | Gửi `fid`; giữ ba cờ nguồn, chưa gán hướng đã nhận/đã gửi cho hai cờ request khi chưa đối chiếu live. |
| `sendFriendRequest(msg,userId)` | POST friend `/api/friend/sendreq` | `""` khi SDK resolve thành công | Gửi `toid,msg,reqsrc=30,language,imei,srcParams.uidTo`; **message đứng trước ID**. Không tự retry. |
| `acceptFriendRequest(friendId)` | POST friend `/api/friend/accept` | `""` | `fid,language`; đối soát trạng thái sau dispatch, không coi ACK là danh bạ đã đồng bộ. |
| `rejectFriendRequest(friendId)` | POST friend `/api/friend/reject` | `""` | `fid`; timeout sau dispatch là unknown, không gửi lặp. |
| `undoFriendRequest(friendId)` | POST friend `/api/friend/undo` | `""` | `fid`; timeout sau dispatch là unknown, không gửi lặp. |
| `getAliasList(count=100,page=1)` | GET alias `/api/alias/list` | `{items:[{userId,alias}],updateTime:string}` | Nguồn biệt danh rõ ràng cho G4.5; không suy biệt danh bằng cách so sánh `displayName`/`zaloName`. |
| `getArchivedChatList()` | API có trong SDK | `{items:unknown[],version:number}` | Type không xác định nội dung; **không chứng minh hộp tin người lạ**. Chưa tìm thấy API có tên stranger trong type APIs; đây không phải kết luận giao thức không thể làm. |

Nguồn chính: `node_modules/zca-js/dist/apis/<API>.{js,d.ts}`, `dist/models/{User,FriendEvent}.{js,d.ts}`, `dist/utils.js`, `dist/apis/listen.js`; đối chiếu checkout `research/upstream/zca-js/src/apis/`. Kiểm thử vận chuyển trong `tests/g4/zalo-sdk.test.mjs` xác nhận chín API chính; alias/archive mới xác nhận bằng nguồn, chưa gọi live.

## Lỗi và trạng thái thao tác

| Trường hợp | Bằng chứng nguồn/offline | Quy tắc cho tích hợp G4 |
|---|---|---|
| 112 ở sent-list | SDK ném lỗi, ghi chú có thể là không có request | Giữ lỗi/unknown; chỉ chốt empty khi live chứng minh chính xác và có phạm vi áp dụng. |
| 216 ở findUser | Callback có nhắc ngoại lệ 216, nhưng `resolveResponse` ném lỗi **trước callback**; test SDK xác nhận vẫn reject | Không dựa vào callback để cho rằng 216 là kết quả thành công; không gán “số chưa đăng ký” từ lỗi chưa xác minh. |
| 225/215/222 ở send request | Comment SDK: có thể đã là bạn/bị chặn/đã có lời mời chiều ngược; 222 có thể kèm hệ quả chấp nhận | Chỉ là giả thuyết upstream; đối soát `reqstatus` và danh sách sau thao tác. Không retry hoặc tự khẳng định blocked/accepted từ mã này. Test 222 xác nhận SDK reject. |
| HTTP lỗi, hết phiên, mạng, payload sai | SDK resolve lỗi không mang đầy đủ semantic; payload có thể null/khác type | Không biến thành empty/not-found. Fixed error categories, giữ cache cũ; không đưa raw exception/message/URL vào UI/evidence. |
| Timeout/mất kết nối sau mutation | Không có idempotency token được chứng minh cho 4 mutation | `pending → accepted/failed/unknown`; unknown yêu cầu đọc đối soát, không tự phát lại. Accepted không chứng minh thay đổi cuối cùng trên thiết bị khác. |

## Sự kiện bạn bè và đối soát

`friend_event` từ listener là union `FriendEventType`:

- ADD/REMOVE/BLOCK/UNBLOCK: `data` là ID chuỗi. Các sự kiện block-call không thay trạng thái bạn bè.
- REQUEST/REJECT_REQUEST/UNDO_REQUEST: `data.fromUid/toUid`, REQUEST thêm `src/message`. SDK luôn lấy `threadId=data.toUid`, nên lời mời đến có thể mang `threadId` của **chính tài khoản**. Lấy peer từ hai đầu `fromUid/toUid` và own ID đã xác thực; không tin `threadId` hay tên để chọn peer.
- SEEN_FRIEND_REQUEST là danh sách ID, không chứng minh đã chấp nhận/từ chối. PIN_CREATE/PIN_UNPIN và UNKNOWN không dùng cập nhật quan hệ.
- Không có version/timestamp đáng tin cậy trong union quan hệ: coi sự kiện là tín hiệu invalidation, gộp yêu cầu đọc lại. Replay/đảo thứ tự không trực tiếp thêm/xóa bạn. Reconnect/restart phải đọc lại cả friends/received/sent, vì listener không chứng minh có bù đủ các sự kiện đã bỏ lỡ.

`connectors/zalo/contact-contract.mjs` là bộ chuẩn hóa nội bộ thuần dữ liệu để khóa các quy tắc này; chưa gắn vào worker. Duplicate hoặc ID sai/mismatch làm fail snapshot, không âm thầm ghi dữ liệu danh bạ không đầy đủ. ID nguồn chỉ nhận chuỗi số, không ép số JavaScript hoặc ghép theo tên. Profile/request không giữ số điện thoại và trường nguồn không cần thiết. Avatar URL là dữ liệu riêng adapter, phải đi qua bộ cache/validation hiện có trước khi phục vụ UI.

## Hợp đồng tích hợp đề xuất cho G4.2–G4.4

- Danh tính: khóa `(platform,accountId,sourceUserId)`; alias có thêm thread khi nguồn quy định. Không dùng tên làm khóa. Profile name/display name/alias là các trường riêng, không gộp tên nhóm.
- Snapshot danh bạ: `requestId/accountId,kind,items,next,coverage,errorCode,lastSuccessfulAt`. Coverage phải tách `partial`, `source_exhausted` và `provider_complete_verified`. Dừng ở trang ngắn/rỗng chỉ chứng minh nguồn trả hết lượt đó; chưa chứng minh toàn bộ bạn bè. Trùng trang/không tiến triển, lỗi giữa chừng hoặc giới hạn trang giữ partial, không đối soát xóa.
- Không tái sử dụng vòng cache tên hiện tại làm danh bạ đầy đủ: `worker.mjs:cacheNames` chỉ đọc tối đa 10 trang × 200 và nuốt lỗi; đây là helper tên, không có hợp đồng completeness.
- Hai danh sách request có coverage riêng. Phân trang UI local không được quảng bá thành phân trang server. Thời gian request giữ đơn vị nguồn cho tới khi live xác minh, không tự đoán giây/mili giây.
- Mọi frame mới cần version/schema/allowlist rõ và ACK sau persistence; **chưa thêm frame vào protocol v2 trong G4.1**. Worker/Rust giải account và target; UI dùng local ID, không nhận method tùy ý, cookie/IMEI/secretKey hoặc URL ảnh riêng.
- Kết quả lỗi chỉ có fixed code; phone/lời nhắn có thể lưu theo tính năng được yêu cầu nhưng không vào diagnostics/evidence. Logout/cache theo policy hiện hành; migration và đổi tài khoản phải có integration tests.

## Messenger và các nhánh G4 phụ thuộc

| Bề mặt trong commit đã khóa | Xác nhận từ nguồn | Việc vẫn cần thử riêng |
|---|---|---|
| `FolderType`: PENDING=1, SPAM=3, ARCHIVED=4 | `messagix/table/enums.go`; `FetchThreadsTask` nhận parent/reference/cursor, **không có trường FolderType trực tiếp** | Mapping folder→query/parent, nhiều trang, cập nhật chuyển hộp và thường/E2EE. Không dùng enum làm bằng chứng đọc đủ hộp. |
| `AcceptMessageRequestTask` | `socket/threads.go`: ThreadKey, SyncGroup, IGFolder | Gửi task, semantics chấp nhận/chuyển hộp; không suy ra từ IG sang Messenger. |
| Nickname trong contact/thread-participant | `table/contacts.go`, `table/threads.go` | Phạm vi tài khoản/hội thoại, đổi/xóa, history và thường/E2EE. |
| `MentionData` | `socket/threads.go`: chuỗi CSV IDs/offsets/lengths/types; enum person/thread/thread-active… | UTF-16, thông báo thật và mention-all theo loại chat; đường mã hóa không được suy từ web. |
| Theme | Thread ThemeFbid, LSUpdateThreadTheme, LSUpsertTheme.BackgroundUrl/AppColorMode, LSUpsertGradientColor.ThemeFbid | Nối theme ID, ánh xạ sáng/tối, cache/fallback, cập nhật thường/E2EE; không đổi theme remote trong sync. |

Các bề mặt này mới source/C1; triển khai và nghiệm thu chi tiết ở G4.5–G4.9. Quản lý nhóm, nhiều tài khoản, tìm kiếm và chuyển tiếp vẫn theo phạm vi G4 tổng, không được coi hoàn thành nhờ G4.1.

## Ma trận live cần hoàn tất

| Nhóm | Tình huống | Trạng thái |
|---|---|---|
| Friends | Đọc nhiều trang tới nguồn hết; so số lượng/mẫu với app chính chủ; lỗi trang giữa; reconnect/offline | Chờ live |
| Lookup | Số được chỉ định, đầu số/định dạng, không có kết quả, quyền riêng tư/rate limit nếu tái hiện được | Chờ đối tượng thử |
| Requests/status | Có/rỗng đã nhận/đã gửi; xác minh hai cờ request; lỗi 112 và timestamp units | Chờ live |
| Mutations | Gửi/chấp nhận/từ chối/thu hồi, kiểm tra thiết bị khác và status sau thao tác; kiểm tra hệ quả chiều ngược | Chờ đối tượng thử và trạng thái phù hợp |
| Friend events | Quan sát đúng payload đã lọc cho các thao tác, replay/reconnect/đảo thứ tự; không ghi ID/nội dung thật vào evidence | Chờ live |
| Messenger/Zalo nhánh bổ sung | Thư mục/biệt danh/mention/theme/tin người lạ | Source đã lập bản đồ; live riêng trong nhánh tương ứng |

Người dùng đã cho phép các thao tác thử trong chat ngày 07/11. Cần xác định người nhận/tài khoản trước khi gửi hoặc thay đổi quan hệ; không chọn tùy ý một liên hệ thật để thử. Evidence live chỉ ghi số lượng, kiểu, mã lỗi đã lọc, coverage và kết quả đối chiếu; dữ liệu riêng nằm trong runtime ignored.

### Khi không có số điện thoại/đối tác thử

Không cần số điện thoại để đọc danh bạ/lời mời hoặc gọi `getFriendRequestStatus` bằng ID từ dữ liệu đã xác thực. Có thể quan sát sự kiện thụ động nếu thiết bị khác phát sinh thao tác bình thường, nhưng không coi không thấy sự kiện là đã kiểm tra đạt. Có thể dùng tên hội thoại để người dùng chỉ định đối tác thử, sau đó app phải phân giải ID đúng tài khoản; tên không là khóa định danh. Một tài khoản Zalo thứ hai do người dùng kiểm soát cũng dùng được khi có sẵn, không yêu cầu phải tạo tài khoản mới.

Tra cứu số không thể được nghiệm thu live chỉ bằng ID; các ca mutation cũng cần quan hệ và đối tác phù hợp. Hiện người dùng chưa có số/đối tác thử: giữ các ca này pending; tiếp tục phần source/contract và chuẩn bị G4.2, không gửi lời mời tùy ý, không thay fixture bằng nhãn C2.
