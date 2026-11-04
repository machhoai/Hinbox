# Nghiệm thu G3 — 04/11/2026

Kết quả: **đạt cổng media/tương tác cơ bản theo capability, có giới hạn và ngoại lệ người dùng**. Đây không phải nghiệm thu tương đương đầy đủ Messenger/Zalo hoặc nâng tất cả dòng trong FEATURES lên I3.

| Phần việc | Bằng chứng sản phẩm | Phạm vi đạt |
|---|---|---|
| PNG/TXT/PDF/MP4/M4A | 5 loại × Messenger cá nhân/nhóm và Zalo cá nhân; accepted + self echo, người dùng xác nhận mở/phát đúng | Ba đích được cho phép; không thử nhóm Zalo |
| Download/preview | 10 self round-trip thật; ảnh peer mã hóa; ảnh/video/file/sticker peer nhóm Messenger tải/mở được | Peer audio và peer media Zalo chưa đầy đủ |
| Album | Một album 2 ảnh ở Messenger thường và Zalo cá nhân; accepted/echo, người dùng xác nhận đúng | Connector chưa hỗ trợ album Messenger mã hóa |
| Ghi âm | MP4 tổng hợp qua MediaRecorder/stage/đọc metadata; người dùng ghi bằng micro thật và nghe trước được | Chưa gửi bản ghi tiếng nói riêng của người dùng ra ngoài |
| Sticker | Nhận/gửi lại Messenger cá nhân, accepted/echo và người dùng xác nhận; peer sticker nhóm tải/mở được | Zalo sticker bỏ qua theo chỉ dẫn mới; chưa có catalog/GIF |
| Reply | Cả ba đích accepted/echo, quote giải được đúng local message và vẫn có liên kết sau thu hồi | Không tuyên bố toàn bộ quote/forward ở mọi định dạng |
| Reaction/sửa | Native nhóm nhận cập nhật; ca cuối Messenger mã hóa hiện sửa/❤️ trong app, người dùng xác nhận nội dung sửa/❤️ trên app chính chủ | Chưa có đầy đủ actor list từ nguồn chỉ trả aggregate |
| Gỡ/thu hồi | Các lệnh được chấp nhận; native tombstone, không còn reaction ở tin thử cuối | Không thử sửa Zalo; không thao tác tin kinh doanh hay tin cũ |
| Queue/cache/lỗi | Quota 256 MiB, TTL 7 ngày, 20 MiB/tệp, UUID path, SHA-256, Range, hủy queued/download; không retry mutation unknown | TTL dọn khi mở/stage hoặc thủ công; không có upload-cancel sau dispatch |
| Kiểm tra | `pnpm g3:check` qua: 29 UI, 23 Rust, 6 Node G3, 12 Node G2, 12 Node G0; Go ghim phiên bản (18 hàm test); format/lint/build/Clippy | Live và offline tách bằng chứng |

Hai lỗi đã phát hiện và sửa trong lượt nghiệm thu: ID UUID không hợp lệ cho Messenger mã hóa (đổi sang ID số ổn định, chỉ thử lại sau cho phép riêng); self-edit đã được chấp nhận nhưng native chưa đổi cờ/nội dung (bổ sung own-ACK patch và phép thử cuối được xác nhận riêng).

Không gửi thử nhóm Zalo. Không gửi sticker Zalo sau khi người dùng yêu cầu bỏ qua. Không tự gửi lại khi kết quả chưa rõ. Bộ thử cuối chỉ sửa/thả/gỡ/thu hồi tin mới được chỉ định; đã thu hồi sau khi người dùng xác nhận nội dung sửa.

G4 tiếp tục catalog/GIF/chuyển tiếp/presence và chức năng riêng theo PLAN/FEATURES. G6 tiếp tục ổn định dài, sleep/wake và installer; không quy kết nối hiện tại thành đạt các cổng đó. [Evidence](evidence.json) chỉ chứa role nền tảng/loại hội thoại, trạng thái và aggregate đã lọc.
