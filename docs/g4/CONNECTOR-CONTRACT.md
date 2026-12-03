# G4.1 — Hợp đồng connector, 07/11/2026

Cập nhật 08/11: G4.2 đã triển khai và đọc danh bạ thật 182 bạn/1 trang nguồn qua `getAllFriends`; xem [CONTACTS](CONTACTS.md). Kết quả source/offline và snapshot dưới đây giữ đúng phạm vi lượt G4.1; không dùng live đọc friends để nâng các API request/mutation khác thành C2.

## Phiên bản và mức chứng minh

- Zalo: npm `zca-js@2.4.0`, integrity theo `research/upstream-lock.json`; checkout nghiên cứu `602ff32d8b1f352631aa99f53a9fa206d896c3e1`. Snapshot của bản nâng cấp được đối chiếu ngày 03/12/2026 qua mã nguồn và kiểm thử offline.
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

## G4.7 — Hộp thư đặc biệt

Tại pin Messenger `a43d6ac3f831940a50a0810075756b7c9dd34831`, các bản ghi `LSDeleteThenInsertThread` và `LSUpdateOrInsertThread` cung cấp `FolderName`. Upstream đặt tên `archived`, `pending`, `spam` và có nhóm nhãn riêng cho `e2ee_cutover_*`. Probe chỉ đếm nhãn tường minh, loại quan sát mâu thuẫn trong cùng bảng và báo riêng bản ghi hybrid. `LSUpdateThreadsRangesV2` mang nhãn phạm vi. `LSUpsertSyncGroupThreadsRange` cung cấp `HasMoreBefore` theo sync group và parent key. Chưa xác định ánh xạ parent key cho từng hộp.

Lượt bootstrap chỉ đọc ngày 17/11/2026 trả `inbox` trên 14 hội thoại thường, 15 bản ghi ánh xạ hybrid và hai bản ghi phạm vi. Chưa thấy ba nhãn mục tiêu trong lượt này. Cần truy vấn riêng từng hộp để xác minh dữ liệu, trang cuối và độ bao phủ E2EE.

Zalo `getArchivedChatList` đọc `/api/archivedchat/list`. Các kiểu tin cá nhân và sự kiện tin mới/lịch sử đã rà chưa cho thấy trường phân loại người lạ được xác nhận. Trạng thái bạn bè và danh sách lưu trữ chưa đủ căn cứ để phân loại.

| Hộp | Thử nghiệm nguồn | Phân trang đã xác nhận |
|---|---|---|
| Messenger Lưu trữ | Parser bootstrap đường dẫn ứng viên `/messages/archived` chỉ thấy nhãn `inbox`. | Chưa có parent key mang nhãn `archived` và phạm vi trả về tương ứng. |
| Messenger Tin nhắn chờ | Parser bootstrap `/messages/requests` chỉ thấy nhãn `inbox`. | Chưa có parent key mang nhãn `pending` và phạm vi trả về tương ứng. |
| Messenger Spam | Parser không tải được hai đường dẫn ứng viên `/messages/spam` và `/messages/requests/spam` trong phiên thử. | Chưa xác định truy vấn đọc hoặc phạm vi phân trang. |
| Zalo Tin nhắn từ người lạ | SDK nhận lịch sử cá nhân và nhóm bằng `requestOldMessages(threadType,lastMsgId)`. Payload chỉ có `first`, `lastId` và `preIds`, cùng mã lệnh phân loại cá nhân/nhóm. `getHiddenConversations` đọc danh sách chat ẩn qua endpoint riêng. | Cursor `lastId` chỉ được dùng cho lịch sử chung. Chưa xác định nguồn phân loại, lịch sử riêng, sự kiện tin mới hoặc dấu hết trang của hộp người lạ. |

`--g47-mailbox-pages` chạy tối đa ba lượt mỗi sync group 1 và 95 qua `FetchMoreThreads`. Lượt thật dừng ở trang 2 của cả hai nhóm vì khóa lặp và không có bản ghi phạm vi. `--g47-mailbox-routes` thống kê nhãn trong bootstrap của các đường dẫn ứng viên. Hai probe không ghi nội dung, UID, khóa phân trang hoặc thông tin phiên.

Để xác minh một hộp Messenger, cần quan sát truy vấn do thao tác mở hộp trên app chính chủ tạo ra, khớp nhãn và phạm vi của phản hồi với đúng truy vấn, rồi kiểm tra cursor tiến và tín hiệu kết thúc. Nhóm thường và ánh xạ E2EE cần bằng chứng riêng. Phản hồi rỗng hoặc thiếu phạm vi được giữ ở trạng thái chưa xác định.

### Quan sát giao diện và WebSocket ngày 18/11/2026

Facebook Web chính chủ phát frame có `parent_thread_key`, `reference_thread_key`, `reference_activity_timestamp` và `cursor`. Đối chiếu chỉ giữ tên trường, nhóm đồng bộ, số khóa hệ thống và quan hệ trùng khóa. Giá trị tham chiếu và cursor không ghi trong tài liệu.

### Bộ đọc Tin nhắn chờ ngày 25/11/2026

`FetchThreadsTask` chạy cho parent `-1`, với phạm vi riêng cho sync group 1 và 95. Phản hồi chứa phạm vi có thể đến bất đồng bộ trên WebSocket. Chỉ tiến trang khi `LSUpsertSyncGroupThreadsRange` và `LSUpdateThreadsRangesV2` khớp parent, nhãn `pending` và khóa tham chiếu. Các phạm vi có khóa lặp hoặc thiếu bằng chứng sẽ giữ trạng thái chưa đủ. Việc đọc danh sách dừng ở giới hạn thời gian hoặc 12 trang mỗi nhóm.

Lượt trực tiếp ghi nhận 15 hội thoại thường và một bản ghi ánh xạ E2EE. Nhóm 1 trả hết ở trang 4 và nhóm 95 trả hết ở trang 1. Hinbox chỉ đưa các hội thoại có nhãn `pending` vào bản xem riêng. Bản xem hiển thị văn bản từ phản hồi danh sách và báo giới hạn dữ liệu cho E2EE. Cần xác minh riêng lịch sử theo hội thoại và media trước khi bật các luồng đó.

### Bộ đọc Spam ngày 25/11/2026

Messenger Web gửi `FetchThreadsTask` cho parent `-2`, với khóa hội thoại và thời điểm tham chiếu ban đầu đều là `9223372036854775807`. Connector sử dụng cùng tham chiếu cho sync group 1 và 95. Nhãn `other` chỉ có giá trị xác định Spam khi bản ghi thuộc parent `-2`. Phạm vi đang tải, thiếu tín hiệu kết thúc hoặc có hội thoại chưa phân loại sẽ giữ trạng thái một phần.

Phiên kiểm chứng trả 4 hội thoại thường có văn bản trong nhóm 1. Nhóm 1 và 95 đều kết thúc ở trang đầu. Hinbox hiển thị 4 hội thoại và mở được phần xem trước. Chưa có mẫu Spam nhiều trang hoặc E2EE để đối chiếu trực tiếp.

### Bộ đọc Lưu trữ và nguồn Người lạ ngày 25/11/2026

Thao tác **Đoạn chat đã lưu trữ** trong menu Messenger Web phát hai `FetchThreadsTask` với parent `-10`, sync group 1 và 95. Cả khóa hội thoại và thời điểm tham chiếu ban đầu đều là `9223372036854775807`. Phạm vi mang nhãn `inbox` dưới đúng parent này. Các hàng hội thoại quan sát được có nhãn rỗng và parent `-10`. Bộ đọc yêu cầu parent tương ứng và bỏ qua nhãn `e2ee_cutover_archived`.

Connector đọc được 37 hội thoại thường, trong đó 22 hội thoại có văn bản xem trước. Nhóm 1 kết thúc ở trang 8 và nhóm 95 kết thúc ở trang 1. Chưa có bằng chứng về độ bao phủ hội thoại E2EE của hộp Lưu trữ.

### Lịch sử cục bộ của các hộp Messenger

Bộ đọc giữ mã nguồn và loại hội thoại để tra hội thoại hiện có trong SQLite theo đúng chủ tài khoản Messenger. Hội thoại E2EE chỉ nối lịch sử khi có ánh xạ JID. Hinbox dùng lại ID hội thoại, API phân trang tin nhắn và trình xem tệp. Mở lịch sử cục bộ không đánh dấu đã đọc. Đối chiếu hồ sơ thật khớp 6 hội thoại Tin nhắn chờ, trong đó 1 hội thoại E2EE và 1 hội thoại có tệp đính kèm. Spam và Lưu trữ chưa có lịch sử khớp trong hồ sơ dùng để thử. Tín hiệu hết trang ở đây chỉ áp dụng cho lịch sử có trên máy.

### Lịch sử từ Messenger cho hội thoại thường

Bộ đọc xác nhận hội thoại thuộc hộp trên phiên hiện tại trước khi gọi `CreateThreadTask` hoặc `FetchMessagesTask`. Phản hồi lệnh và giao dịch WebSocket đến sau đều có thể mang dữ liệu. Trang dùng phạm vi tin nhắn của đúng hội thoại và cursor của nguồn. Nếu cursor không tiến hoặc thiếu phạm vi, Hinbox giữ trạng thái chưa xác nhận hết lịch sử. Luồng này chỉ đọc và giữ kết quả trong cửa sổ hộp thư. Với tệp trực tiếp, Hinbox chỉ hiển thị chỉ báo có đính kèm.

Mẫu trực tiếp ghi nhận 20 tin ở trang đầu và 20 tin ở trang kế trên mỗi hội thoại thử của Spam và Lưu trữ. Hai lượt tải trang kế không trùng ID với trang đầu. Hội thoại thử Tin nhắn chờ trả 1 tin và tín hiệu hết. Kết quả chưa bao phủ tải tệp trực tiếp hoặc lịch sử E2EE theo hộp.

Mã ứng dụng Zalo Web tính danh sách Người lạ từ metadata hội thoại. Điều kiện quan sát được xét cả loại hội thoại, trạng thái bên ngoài hộp, quan hệ và đã trả lời. Zalo còn điều chỉnh giao diện theo cấu hình tài khoản và hội thoại ghim. Kiểu sự kiện SDK và truy vấn lịch sử chung chưa cung cấp đủ trạng thái để tái hiện danh sách với độ bao phủ đã xác nhận.

Lượt Zalo Web đăng nhập thật quan sát được lệnh 590 và 591 của luồng đồng bộ tin chung, cùng yêu cầu `/api/subtab/seen` cập nhật trạng thái đã xem mục. Chưa quan sát được phản hồi dành riêng cho danh sách Người lạ. Worker đồng bộ hội thoại của Web có metadata `respondedByMe` và phân trang theo thời gian cho danh sách hội thoại chung. Chưa xác nhận nguồn đọc qua connector có đủ các trường và thiết lập mà bộ lọc dùng.

Đối chiếu một bản chuyển dữ liệu điện thoại đã xác thực từ G3.5 cho thấy schema của 308 cơ sở dữ liệu cá nhân và 88 cơ sở dữ liệu nhóm đều gồm `ChatContent`, `ApiSafe` và `MigrateFootPrint`. Bản chuyển giữ lịch sử tin nhắn theo hội thoại. Chưa có bằng chứng bảng nào cung cấp trạng thái thành viên hộp Người lạ. Việc kiểm tra chỉ ghi schema và tổng số.

#### Metadata lần đầu và sau kết nối lại

| Phạm vi | Bằng chứng | Độ bao phủ cho Hinbox |
|---|---|---|
| Đồng bộ hội thoại của Zalo Web | Worker Sync v2 đọc các lô hội thoại chung theo khoảng thời gian. Bản ghi có định danh, loại hội thoại, `respondedByMe` và mốc tin cuối. Worker lấy cursor từ thời điểm của hàng cuối và suy ra còn trang theo kích thước lô. | Có metadata phản hồi trong luồng riêng của ứng dụng chính chủ. Cần thêm trạng thái quan hệ, thiết lập của tài khoản và trạng thái hội thoại để tái tạo bộ lọc. |
| Mở hộp Người lạ trên Zalo Web | Trình điều khiển dựng danh sách từ `listStrangers` trong bộ nhớ và lọc theo cấu hình tài khoản. Đường cập nhật đã xem chỉ đồng bộ thời điểm xem hộp. | Tín hiệu đã xem không cung cấp định danh hội thoại hoặc độ bao phủ danh sách. |
| Kết nối lại trong Hinbox | `startListener` khởi động lại `bootstrapHistory` khi socket kết nối. `requestOldMessages` chờ khóa phiên rồi đọc lịch sử cá nhân và nhóm với `lastId`. Worker nhận các lô tin nhắn và có luồng làm mới danh bạ riêng. | Vòng đọc cũ không nhận bản ghi metadata hội thoại. Trang lịch sử đã hết chưa xác nhận danh sách Người lạ đã đủ. |

Trên phiên Web đã đăng nhập, mở qua **Phân loại → Tin nhắn từ người lạ** làm xuất hiện hai hàng hội thoại. Quan sát mạng ghi một lần cập nhật đã xem và một sự kiện liên quan trạng thái chưa đọc. Sau 8 giây mô phỏng offline và 14 giây theo dõi khi bật lại mạng, cả hai hàng vẫn hiển thị. WebSocket tiếp tục có ping/pong, chưa quan sát thấy thiết lập phiên socket mới hay đọc lại metadata. Kết quả xác nhận giao diện giữ danh sách đã đồng bộ trong lượt mất mạng ngắn.

Mô phỏng vòng đời listener của Hinbox xác nhận sự kiện ngắt kết nối hủy lượt lịch sử cũ. Lượt tiếp theo đợi khóa mới rồi đọc lại lịch sử cá nhân từ đầu và tiếp tục sang nhóm. 16 kiểm thử SDK, lịch sử và chuẩn hóa đều đạt. Nghiệm thu nguồn hộp còn cần bằng chứng về một lần thiết lập lại kết nối thật và cập nhật metadata khi danh sách thay đổi trong lúc offline.

| Hộp | Trang đầu | Trang kế tiếp và kết thúc |
|---|---|---|
| Messenger Tin nhắn chờ | Khi mở mục chính chủ, `updateThreadsRangesV2` gắn nhãn `pending` với parent `-1`. Cùng parent xuất hiện trong `upsertSyncGroupThreadsRange` cho nhóm 1 và 95. Parent `-28` cũng được đồng bộ nhưng chưa ghép được với nhãn hộp. | Nhóm 1 báo `HasMoreBefore=true`, nhóm 95 báo `false`. Lượt cuộn chưa tạo được yêu cầu cùng parent với tham chiếu tiến. |
| Messenger Spam | Khi chọn tab Spam trong Tin nhắn chờ, app phát truy vấn mới cho parent `-2`, nhóm 1 và 95. Hai phản hồi chứa phạm vi cùng parent. | Cả hai phạm vi báo `HasMoreBefore=false` và `IsLoadingBefore=false` ở mẫu này. Chưa quan sát mẫu nhiều trang hoặc phạm vi E2EE riêng. |
| Messenger Lưu trữ | Đường dẫn ứng viên tải được, phản hồi có phạm vi `pending`. | Chưa xác nhận truy vấn `archived`, cursor hoặc dấu hết trang. |
| Zalo Tin nhắn từ người lạ | Mục tổng hợp trên Zalo PC mở danh sách với bộ lọc **Người lạ**. | Giao diện giữ nguyên sau lần cuộn tiếp ở cuối danh sách và không hiện nút tải thêm. Chưa thu được phản hồi phân trang từ ứng dụng native. |

## G4.9 — Nền và chủ đề Messenger

Bản `messagix` đang ghim khai báo `ThemeFbid` trong hai kiểu bản ghi hội thoại, `LSUpsertTheme` cho định nghĩa và `LSUpsertGradientColor` cho điểm màu. `LSUpdateThreadTheme` có khóa hội thoại và hai trường chưa xác định nghĩa. Probe `--g49-themes` so khớp dữ liệu và chỉ xuất số lượng theo loại hội thoại, kể cả khi thiếu định nghĩa cho mã theme đã thấy.

Ngày 26/11/2026, bootstrap có 2 nhóm thường mang mã theme. Mẫu gộp bootstrap và WebSocket có 3 nhóm thường mang mã theme trên 9 nhóm, cùng 15 hội thoại cá nhân thường và 30 hội thoại cá nhân E2EE chưa thấy mã theme dương. Chưa quan sát nhóm E2EE, định nghĩa theme, gradient hoặc sự kiện đổi theme trong lượt này. Số liệu chưa đủ để xác định chủ đề của các hàng thiếu mã hoặc dựng nền.

Mở bộ chọn chủ đề trên Messenger Web ở một hội thoại có đường dẫn thường cho thấy hai truy vấn thành công. `MWPThreadThemeQuery_AllThemesQuery` gửi `version` và trả mảng `messenger_thread_themes`. `MWPThreadThemeProviderQuery` gửi `id` và trả `messenger_thread_theme`. Hai phản hồi có `app_color_mode` với các giá trị `NORMAL` và `DARK`, `background_gradient_colors`, màu riêng cho bong bóng và `fallback_color` dạng hex. Danh mục chứa `background_asset` và URL tài nguyên trên `fbcdn.net`. Mẫu truy vấn định nghĩa riêng chưa chứa ảnh nền. Việc nối `ThemeFbid` của hội thoại với tham số `id` và chọn đúng biến thể vẫn cần đối chiếu theo mẫu.

Truy vấn riêng trả mã định nghĩa khớp mã yêu cầu và có trường `normal_theme_id`. Probe `--g49-theme-watch` theo dõi giao dịch WebSocket trong 150 giây và chỉ báo số lượng cùng kết quả so khớp trường. Việc mở bộ chọn đã được quan sát riêng với thao tác đổi hoặc đặt lại chủ đề.

Trong bootstrap Messenger Web E2EE, `verifyHybridThreadExists` và `updateThreadAuthorityAndMappingWithOTIDFromJID` nối JID với khóa hội thoại Web. `updateOrInsertThread` của cùng khóa chứa `theme_fbid` trong JSON thuộc tính. Connector chỉ dùng mã từ hàng khớp với JID trong cùng payload. Lượt thử đã dùng đường này để đọc The Odyssey. Khi nguồn trả mã 0 tường minh, connector trả nền mặc định.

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
