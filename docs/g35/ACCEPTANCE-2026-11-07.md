# Đánh giá nghiệm thu G3.5 và điều kiện bắt đầu G4 — 07/11/2026

## Kết luận

**G3.5 chưa hoàn tất nghiệm thu tổng theo PLAN hiện hành.** Đã đạt cổng lịch sử/định danh trong phạm vi bản export iPhone nhận được; chưa đủ bằng chứng đạt yêu cầu toàn bộ lịch sử điện thoại, media và các ca avatar bổ sung.

**Chưa đủ điều kiện chốt G3.5 rồi chuyển toàn bộ sang G4 theo lịch tuần tự.** Có thể bắt đầu phần khảo sát mã nguồn/hợp đồng dữ liệu của G4.1 trong khi hoàn tất G3.5; đây là khuyến nghị tổ chức công việc, không phải thay đổi phạm vi hoặc xác nhận G3.5 đã qua cổng. Chưa triển khai G4 trong lượt đánh giá này.

## Phạm vi kiểm tra

- Checkout: `7bbadd3`, working tree sạch trước kiểm tra.
- Đọc STATUS.md, PLAN.md, G3.5.md, FEATURES.md và báo cáo/evidence G3.5 liên quan; đối chiếu mã importer, điều phối sync, avatar, giải mã ảnh và kiểm thử.
- Chạy lại bộ kiểm tra tự động ngày 07/11/2026. Không sửa mã chức năng hoặc định dạng để làm thay đổi kết quả kiểm tra.
- Bằng chứng native/live và xác nhận người dùng được kế thừa từ hồ sơ ngày 05/11, **không phải lượt thử iPhone/native mới ngày 07/11**. Không gửi tin, thay avatar hoặc gọi thao tác tài khoản thật trong lượt này.

## Đối chiếu tiêu chí

| Hạng mục | Kết quả | Căn cứ và phần còn thiếu |
|---|---|---|
| Một nút đồng bộ → xác nhận iPhone → tự tải/ánh xạ/nhập, giữ kết nối Zalo | Đạt trong ca live đã ghi | IDENTITY và SYNC-CWD ghi lượt tự động complete; sửa cwd có kiểm thử chạy từ `src-tauri`. Chưa thay bằng kết luận mọi nhánh lỗi đều qua live. |
| Định danh cá nhân/nhóm/sender, đúng tài khoản và không ghép theo tên | Đạt trong tập đã đối soát | 788 user IDs/86 group IDs xác minh; 124.130/124.131 dòng nguồn trong 393 hội thoại, một tin thu hồi giữ nguyên. Bộ đối soát ghi sai sender/chiều/thời gian/nội dung chưa sửa = 0. Người dùng xác nhận mẫu một cá nhân và một nhóm. Một số hồ sơ còn thiếu tên. |
| Nhập lại không trùng, giữ unread và dữ liệu cũ | Đạt trên bằng chứng hiện có | Lượt lặp +0, không trùng khóa hội thoại, unread cũ không đổi, SQLite/khóa ngoại đạt. Rust kiểm tra tài khoản/ID trước ghi, sao lưu, transaction theo lô 100 tin và checkpoint. Preview/thứ tự có thể cập nhật theo lịch sử mới nhất thực có; không khẳng định mọi lượt import giữ nguyên thứ tự tuyệt đối. |
| Hủy, timeout, tệp hỏng, mất mạng/đầy đĩa, restart và tin live xen kẽ | Đạt kiểm thử kỹ thuật; chưa đủ nghiệm thu live tổng | Node có kiểm tra hủy/checksum/kích thước/URL/retry có giới hạn; Rust có rollback/checkpoint/restart và ghi live xen kẽ. Chưa có ma trận live đầy đủ cho tất cả các ca lỗi bắt buộc. |
| Toàn bộ lịch sử trên iPhone đã xuất đủ và xuất hiện trong chat chính | Chưa chứng minh | Evidence ghi `descriptorIsFullTransfer=0`; chưa có số lượng hoặc mốc lịch sử đối chiếu độc lập từ điện thoại. Cờ này không tự chứng minh thiếu tin, nhưng không đủ để khẳng định export đầy đủ. |
| Media lịch sử: ảnh/video/audio/file; reply/reaction và nội dung riêng | Chưa nghiệm thu đầy đủ | Descriptor không chứng minh byte còn tải/mở được; URL cũ có thể hết hạn, một số nội dung còn placeholder/thiếu renderer. ID local không bền vững chỉ dùng đọc/dedup, không dùng làm đích reply/react/recall. JPEG XL đã có giải mã và bằng chứng native sửa cache, còn xác nhận trực quan sau sửa. |
| Avatar Zalo/Messenger, cache/fallback/migration | Đạt phần cơ bản; còn ca bắt buộc | Native 8/8 mẫu và cache 29/29 qua restart; test namespace, phản hồi cũ/sai tài khoản, gỡ ảnh và lỗi tạm đã có. Chưa nghiệm thu live thay/gỡ avatar và URL hết hạn riêng từng nền tảng. |
| Chạy độc lập ngoài môi trường phát triển | Chưa sẵn sàng phát hành | `mobile_sync.rs` còn phụ thuộc đường dẫn repo, `.g35/venv/Scripts/python.exe` và runtime nghiên cứu. Đây là khoản cần theo dõi tới G6; installer chưa có không tự nó là lý do chặn nghiên cứu G4.1. |

Yêu cầu toàn bộ lịch sử/media là tiêu chí hiện hành tại [PLAN](../PLAN.md), phần “Yêu cầu nghiệm thu bổ sung 05/11 — đồng bộ từ iPhone”; các ca avatar là phần bổ sung G3.5 cùng tài liệu. Không tự chuyển các tiêu chí này sang G4/G5 để tuyên bố hoàn thành.

## Kiểm tra chạy lại ngày 07/11

| Lệnh | Kết quả |
|---|---|
| `pnpm check` | Đạt: lint, TypeScript/build, 98 UI tests/26 files, 12 G0, 16 G2, 18 G3. Build còn cảnh báo chunk lớn. |
| `pnpm g35:check` | **Không đạt**: ESLint qua, Prettier báo 10 tệp sai định dạng rồi dừng trước bước test. |
| `node --test tests/g35/*.test.mjs` | Đạt 18/18; chạy riêng do lệnh tổng dừng tại Prettier. |
| `.g35/venv/Scripts/python.exe -m unittest discover -s tests/g35 -p test_*.py` | Đạt 13/13. |
| `cargo test --locked --manifest-path src-tauri/Cargo.toml --lib` | Đạt 59/59. |
| `cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | Đạt. |
| `.tools/go/bin/go.exe test -mod=readonly ./...` tại `connectors/messenger-probe` | Đạt; dùng toolchain của repo vì `go` không có trong PATH. |
| `git diff --check` trước thêm biên bản | Đạt. |

10 tệp Prettier báo: `scripts/g35/{desktop-authenticate,desktop-transfer,probe,staging,transfer-lifecycle}.mjs` và `tests/g35/{mobile-identities,run-paths,shared-connection,staging,transfer-lifecycle}.test.mjs`. Đây là lỗi kiểm tra chất lượng, không phải bằng chứng lỗi nhập tin; vẫn phải sửa và chạy lại trước khi ghi mọi check đều đạt.

## Công việc để đóng G3.5

1. Đối chiếu độ đầy đủ của export với iPhone: tách cá nhân/nhóm, mốc cũ nhất/mới nhất và khoảng trống; xác minh ý nghĩa/giới hạn transfer. Nếu provider không cung cấp đủ, ghi rõ kết quả và xử lý phạm vi công khai, giữ trạng thái chưa đạt yêu cầu hiện hành.
2. Hoàn tất ma trận media lịch sử cá nhân/nhóm: tải và mở ảnh/video/audio/file thật, ảnh JPEG XL sau sửa, URL hết hạn và nội dung không hỗ trợ; ghi riêng reply/reaction theo dữ liệu thực có. Không khôi phục nội dung đã thu hồi/hết hạn để đạt số lượng.
3. Bổ sung nghiệm thu live avatar thay/gỡ/hết hạn và các ca lỗi sync còn thiếu, trên đối tượng thử phù hợp. Kiểm tra dữ liệu trước/sau, unread, dedup, restart và kết nối live.
4. Sửa lỗi Prettier, chạy lại `pnpm g35:check`, cập nhật báo cáo nghiệm thu và trạng thái tổng. Không dùng số test đạt thay kết quả đối chiếu iPhone.

G4.1 có thể khảo sát API/schema và lập ma trận capability ngay. Khi đi vào triển khai G4, cần giữ các điểm phụ thuộc G3.5 rõ ràng: định danh/cache avatar và persistence; không mở rộng kết luận hỗ trợ từ tên API. Ước lượng G4 2–3 tuần trong PLAN là mốc cơ sở trước các bổ sung, cần đánh giá lại sau G4.1. Emoji/GIF/composer làm sớm không chứng minh các nhánh danh bạ, nhóm, nhiều tài khoản, hộp thư đặc biệt hoặc theme Messenger đã đạt.

## Hồ sơ tham chiếu

- [STATUS](../STATUS.md), [PLAN](../PLAN.md), [G3.5](../G3.5.md), [FEATURES](../FEATURES.md).
- [IDENTITY](IDENTITY.md), [identity-evidence](identity-evidence.json): kết quả hiện hành về lịch sử/ID, thay các kết luận ID chưa giải của snapshot cũ.
- [SYNC-CWD](SYNC-CWD.md), [sync-cwd-evidence](sync-cwd-evidence.json): lượt sau có 124.143 bản ghi xử lý; đây là lượt dữ liệu khác, không phải 124.143 tin mới hoặc bằng chứng phủ toàn bộ điện thoại.
- [AVATARS](AVATARS.md), [avatar-evidence](avatar-evidence.json), [BIN-IMAGES](BIN-IMAGES.md).

STATUS/PLAN còn chứa các snapshot cũ “chưa ánh xạ/nhập phần khớp/chưa triển khai”. Đọc theo thứ tự cập nhật và báo cáo hiện hành; không lấy các snapshot này làm lỗi còn tồn tại, cũng không dùng cập nhật mới để xóa các khoảng thiếu vẫn được ghi rõ.
