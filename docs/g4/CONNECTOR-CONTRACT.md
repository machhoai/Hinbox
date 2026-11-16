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

G4.3 dùng lệnh Tauri `lookup_zalo_phone(version, accountId, phone)` cho tài khoản Zalo đang hoạt động. Backend nhận số di động Việt Nam dạng `0…`, `84…`, `+84…`, bỏ dấu cách, gạch ngang và dấu chấm, rồi chuyển sang `84…` trước khi gọi `findUser`. Mỗi worker thực hiện tối đa một lượt tra cứu cùng lúc. Yêu cầu có mã đối chiếu riêng, giới hạn mạng 12 giây và giới hạn chờ IPC 15 giây.

Kết quả `found` gồm `sourceId`, `name`, `avatarAvailable` và `lookupId`. UID phải là chuỗi số. `UserBasic` chưa có trường xác nhận quan hệ. Số điện thoại và URL nguồn không được ghi vào SQLite hoặc trả trong kết quả IPC.

`open_zalo_phone_chat` và `get_zalo_phone_avatar` nhận `lookupId` từ kết quả gần nhất, lưu trong RAM tối đa 5 phút và ràng buộc với tài khoản Zalo đang hoạt động. Backend lấy UID từ kết quả đã kiểm tra. Mở chat tái sử dụng đích theo tài khoản, UID và loại hội thoại. Nếu chưa có chat, backend tạo đích cục bộ để composer sử dụng. Avatar đi qua hàng đợi cache hiện có.

HTTP 401 và 429 do SDK báo lần lượt thành `session_expired` và `rate_limited`. Phản hồi 216, 403, dữ liệu rỗng hoặc sai cấu trúc giữ trạng thái `unavailable`. Đây là hợp đồng đã kiểm tra bằng mã SDK và fixture. Ca tra số thật vẫn chờ số được phép tra cứu.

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

`connectors/zalo/contact-contract.mjs` chuẩn hóa dữ liệu và kiểm tra sự kiện theo tài khoản. ID trùng hoặc sai làm hỏng lượt đọc snapshot. ID nguồn được giữ dưới dạng chuỗi số. Avatar URL đi qua bộ cache và kiểm tra hiện có trước khi phục vụ UI.

Khi host gửi `friendDirectoryEvents: true` trong frame `start`, worker gom các sự kiện hợp lệ trong cửa sổ 2 giây và phát tín hiệu `friend_directory_changed` với cờ `refreshContacts`. Tín hiệu chỉ yêu cầu đọc lại và không mang ID người dùng. Host giữ yêu cầu cho đúng phiên Zalo, chờ lượt đọc đang chạy hoàn tất rồi đưa danh bạ và cả hai chiều lời mời vào hàng đợi hiện có. Khi worker kết nối lần đầu, tín hiệu bổ sung lượt đọc lời mời. Khi socket kết nối lại, tín hiệu yêu cầu đọc lại cả danh bạ.

## Hợp đồng tích hợp đề xuất cho G4.2–G4.4

### Hàng đợi thao tác G4.4

`queue_zalo_friend_action` nhận tài khoản đang kết nối, `clientId` và loại thao tác. `send` dùng `lookupId` còn hạn và lời nhắn tùy chọn tối đa 512 byte. `accept` và `reject` dùng `contactId` của lời mời đã nhận, còn `undo` dùng lời mời đã gửi. Backend lấy UID từ dữ liệu đã xác minh. `get_zalo_friend_action` đọc trạng thái bằng tài khoản và ID thao tác.

SQLite lưu thao tác trước khi worker nhận lệnh. Mỗi tài khoản có tối đa một thao tác đang gửi. Lệnh trùng `clientId` trả lại bản ghi cùng đích và thao tác. Một kết quả `unknown` tiếp tục khóa các thao tác mới với cùng người dùng. Khi ngắt kết nối hoặc khởi động lại, mục đang chờ chuyển thành `not_dispatched`, mục đang gửi chuyển thành `unknown`.

Worker gọi đúng một API thay đổi quan hệ khi lượt đọc trước đó xác nhận điều kiện. Gửi yêu cầu ba cờ quan hệ đều bằng 0. Ba thao tác còn lại yêu cầu có UID trong danh sách đúng chiều. Phản hồi SDK thành công được lưu là `acknowledged`. Kết quả mơ hồ sau khi gọi API được lưu là `unknown`. Host lưu kết quả trước ACK và xếp lịch đọc lại danh bạ cùng hai danh sách. Cờ `isFriend`, `isRequested`, `isRequesting` được giữ riêng để đối soát theo phản hồi nguồn.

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

## Biệt danh và thành viên G4.5

- Zalo đọc `getAliasList` khi kết nối và mỗi 5 phút. Một snapshot hợp lệ đến trang cuối mới thay thế biệt danh đã lưu theo tài khoản và UID. Với nhóm, `getGroupInfo` cung cấp `currentMems`, `memberIds` hoặc `memVerList` theo định dạng `UID_phiên-bản`. Chỉ đối soát thành viên vắng mặt khi UID hợp lệ, duy nhất, khớp `totalMember` và `hasMoreMember=0`. `getGroupMembersInfo` bổ sung tên khi UID trong hồ sơ khớp UID đã yêu cầu.
- Messenger lấy biệt danh từ `LSAddParticipantIdToGroupThread` và lưu theo tài khoản, hội thoại và UID. Bản dựng sidecar giữ sự hiện diện của trường bằng Go overlay trên phiên bản đã khóa. Thiếu trường giữ giá trị đã lưu, còn chuỗi rỗng tường minh đưa tên về hồ sơ. Hội thoại E2EE chỉ nhận dữ liệu khi bản ghi thread có JID và loại thread phù hợp.
- Dữ liệu thật đã xác nhận biệt danh trên Zalo, Messenger thường và Messenger E2EE. Người dùng xác nhận Hinbox trở về tên gốc sau khi xóa biệt danh trên cả hai ứng dụng chính chủ. Kiểm tra trên hồ sơ hằng ngày xác nhận hai nhóm Messenger giữ biệt danh riêng cho cùng một thành viên. Xem [trạng thái nghiệm thu](../STATUS.md#g45--hoàn-thành-đồng-bộ-biệt-danh-và-thành-viên-13112026).

## Mention G4.6 — Đối chiếu nguồn và kiểm thử offline, 16/11/2026

Phạm vi lần kiểm chứng này là tin văn bản nhóm. SDK và schema dùng các phiên bản đã khóa ở đầu tài liệu. Bộ kiểm thử dùng UID tổng hợp và không gửi tin thật.

| Nền tảng | Gửi | Nhận | Đơn vị vị trí và mức xác minh |
|---|---|---|---|
| Zalo | `sendMessage({msg, mentions}, threadId, Group)` ghi mảng `{uid,pos,len,type}` vào `mentionInfo`. UID cá nhân có `type=0`; UID `-1` có `type=1`. Tin văn bản có mention đi qua `/api/group/mention`; SDK bỏ metadata trên chat cá nhân. | `GroupMessage.data.mentions` giữ mảng `TMention`. Listener dùng cùng kiểu cho tin mới và `old_messages`. | Fixture gọi SDK thật qua transport giả lập, kiểm tra một UID, hai UID và UID toàn nhóm. SDK giữ nguyên số vị trí và tính giới hạn tổng theo `String.length` của JavaScript. Đã kiểm tra cắt đúng theo UTF-16 trên fixture; đơn vị mà máy chủ chấp nhận vẫn cần đối chiếu trên app chính chủ. |
| Messenger thường | `SendMessageTask.MentionData` dùng bốn chuỗi CSV song song: UID, offset, length, type. `p` là cá nhân. Upstream đọc `t` như mention cả nhóm; ID gửi của `t`, quyền gửi và cách máy chủ xử lý vẫn cần kiểm tra. `a` là loại riêng cho thành viên đang hoạt động. | Bốn trường nằm trong record tin nhắn. `LSUpsertMessage.ToInsert` giữ chúng; trình chuyển đổi upstream tách vùng theo UTF-16. | Go fixture xác minh JSON gửi và đọc lại các trường lịch sử với UTF-16. Helper `MatrixHTMLParser.Parse` của upstream dùng `strings.Index` và `len` trên chuỗi Go, nên trả chỉ số byte. Khi tích hợp, tính UTF-16 riêng và thử live cả đầu gửi lẫn đầu nhận. |
| Messenger E2EE | `waCommon.MessageText` có `MentionedJID`, `Mentions` và `Commands`. Bridge upstream có đường gửi một hoặc nhiều JID với token `@<JID>`. Protobuf có lệnh `EVERYONE`, với offset, length và trường tùy chọn `ValidationToken`. | Bridge upstream đọc `MentionedJID` và nhận diện `EVERYONE`/`SILENT` từ `Commands`. Schema có thêm `Mentions` dạng cấu trúc. | Go fixture xác minh protobuf giữ cả danh sách JID, command và các trường vị trí. Đơn vị offset, cách dùng `Mentions` trên Messenger chính chủ, yêu cầu token và việc gửi `EVERYONE` vẫn cần dữ liệu live. |

**Quyền và giới hạn.** Zalo cung cấp `creatorId`, `adminIds`, `setting.lockSendMsg` và `setting.lockViewMember`. Messenger thường có quyền quản trị thành viên, `CannotReplyReason` và bitmask capability. Các trường này là đầu mối kiểm tra quyền gửi/quyền xem thành viên; chưa có bằng chứng ánh xạ trực tiếp sang quyền mention toàn nhóm của từng nền tảng. Chưa chốt số mention tối đa mỗi tin, ngưỡng kích thước nhóm, giới hạn tần suất hoặc điều kiện riêng của E2EE. Cần thử mỗi loại nhóm với quản trị viên và thành viên thường, nhóm có hạn chế gửi nếu có, rồi đối chiếu hiển thị và thông báo bên nhận. Lượt gửi phải dùng nhóm thử do người dùng chỉ định.

**Fixture UTF-16.** Trong `😀 @Ánh🚀 @An @Mọi người`, ba vùng có cặp (vị trí, độ dài) lần lượt là (3, 6), (10, 3) và (14, 10), tính từ 0. Vị trí mention đầu là byte thứ 5 theo UTF-8. Khi tích hợp cần kiểm tra vùng nằm trong chuỗi, không cắt đôi surrogate, không chồng lấn và gắn ID đúng thành viên. SDK Zalo chỉ lọc vị trí âm, UID trống, độ dài không dương và chặn tổng độ dài vượt chiều dài tin; đây chưa phải bộ kiểm tra từng vùng.

Kiểm thử tại `tests/g4/zalo-sdk.test.mjs` và `connectors/messenger-probe/mentions_contract_test.go`. Nguồn đối chiếu gồm `zca-js/dist/apis/{sendMessage,listen}.js`, `mautrix-meta/pkg/messagix/{socket/threads,table/messages}.go`, `mautrix-meta/pkg/msgconv/{to-whatsapp,from-whatsapp,textfmt/mentions,textfmt/from-matrix}.go` và `whatsmeow/proto/waCommon`.

**Đối chiếu live trên Messenger thường.** Trong một nhóm ba thành viên, nguồn xác nhận tài khoản thử là quản trị viên. Hai tin do người dùng gửi từ ứng dụng chính chủ mang metadata đầy đủ. Mention cá nhân dùng `p`. Mention toàn nhóm dùng `t` với ID trùng thread key. Cả hai có offset 0 và length 10, khớp vùng hiển thị. Một tin văn bản kiểm soát có cả bốn trường trống. Mẫu này xác nhận đường nhận metadata và ID toàn nhóm từ nguồn. Chưa có bằng chứng gửi từ Hinbox, hai mention trong cùng tin, vị trí sau emoji, quyền thành viên thường hoặc thông báo bên nhận.

**Zalo và E2EE.** Lượt Zalo chỉ kiểm tra thiết lập của nhóm ba thành viên. Tài khoản thử là thành viên thường, nhóm báo `lockSendMsg=0` và `lockViewMember=0`. Người dùng chọn chưa gửi tin thử vào nhóm Zalo. Nhóm Messenger đã chỉ định thuộc đường thường, nên kết quả live chưa bao phủ E2EE.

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
