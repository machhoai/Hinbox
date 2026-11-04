# G2 — Nghiệm thu trên app thật

Ngày 04/11/2026. **Đạt cổng cơ bản, bỏ qua gửi nhóm Zalo theo người dùng.** Phân biệt bằng chứng live, native và integration. Không lưu nội dung riêng tư, cookie, QR, PIN hoặc ID nguồn vào báo cáo.

| Ca | Kết quả hiện có | Còn cần |
|---|---|---|
| Messenger cá nhân gửi text | “Tin nhắn test” accepted + echo; người dùng xác nhận đã nhận | Đã đạt ca gửi này |
| Messenger nhóm gửi text | “Tin nhắn test” accepted + echo; người dùng xác nhận đã nhận | Đã đạt ca gửi này |
| Zalo cá nhân gửi text | “Tin nhắn test” accepted + echo, người dùng xác nhận đúng một tin | Đã đạt ca gửi này |
| Zalo nhóm gửi text | Bỏ qua theo yêu cầu người dùng 04/11 | Không gửi nhóm Zalo; không gán ca này đạt |
| Nhận tin mới | Người dùng xác nhận Messenger/Zalo; Zalo nhận sự kiện mới trong lượt hiện tại | Aggregate có peer cá nhân/nhóm hai nền tảng; không gửi nhóm Zalo |
| Messenger history nhiều trang | Hai yêu cầu trang/hội thoại; cá nhân 40 tin, nhóm 19; 0 local ID trùng trong tập | Phạm vi có giới hạn, không cam kết toàn bộ lịch sử |
| Native IPC/migration | schema 3; snapshot/page; heartbeat/checkpoint/vault/shutdown diagnostic qua | Đã đạt kiểm tra native nền tảng |
| Restart/resume | Hai phiên DPAPI còn; kết nối lại không cần đăng nhập mới/PIN; received=0 sau replay; ba outbox vẫn accepted+echo | Đạt ca resume; xem lượt ngắt 317 giây |
| Mất mạng | Người dùng xác nhận tự kết nối lại sau 45 giây | Đã sửa lỗi phát hiện ở lượt đầu; lượt 317 giây tự nhận đúng một G2R2, không gọi history thủ công |
| Outbox gửi gián đoạn | Integration hai worker tổng hợp: unknown, không retry, không trộn account; late echo theo ID có test | Ca live mất ACK không tự giả lập là đã nghiệm thu |
| Thông báo Windows | Có opt-in, sink chỉ phát sau commit; callback mở hội thoại | Đã sửa tên nguồn/preview; người dùng xác nhận click mở đúng Messenger Quốc Hoài |

## Trình tự kiểm tra nhận bù

1. Bản dev hỗ trợ `test_connection_recovery` với `hold=true`, chỉ chặn socket/fetch của connector. Mạng hệ điều hành giữ nguyên. Supervisor không tự tạo worker khác để vượt qua khoảng ngắt kiểm thử.
2. Sau khi hai connector báo ngắt, người dùng gửi dấu `G2-OFFLINE-1104` từ thiết bị khác vào ba đích đã chọn, rồi báo hoàn tất.
3. Gọi lại command với `resume=true`, nối lại từng connector, đối chiếu dấu theo đúng hội thoại: đủ ba, mỗi dấu một lần. Không tự gửi thêm tin ra ngoài.
4. Nếu phải kết thúc lượt làm việc khi người dùng chưa gửi dấu, luôn mở lại kết nối và ghi ca chưa đủ bằng chứng. Có thể ngắt/kết nối lại trong app để thoát chế độ kiểm tra; xóa phiên không cần thiết.

## Thông báo

Người dùng bật thông báo trong Tài khoản và tự chấp nhận quyền Windows. Nhờ tin mới từ tài khoản khác, kiểm tra banner không có nội dung riêng tư, bấm banner đang hiện và đối chiếu mở đúng hội thoại. Không coi test sink hoặc callback giả là native banner đạt.
