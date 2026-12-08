# Tiến độ Hinbox

## Bản Windows dùng hằng ngày, 08/12/2026

- Đã dựng gói Windows x64 với kết nối Zalo và Messenger, Node.js, Python nhúng và bộ đọc lịch sử Zalo. Bản đóng gói dùng hồ sơ `dev.unifiedinbox.desktop`. Dữ liệu đồng bộ từ điện thoại ghi vào `mobile-sync/runs` trong hồ sơ ứng dụng và cả Rust, connector lẫn bộ đọc dùng cùng đường dẫn.
- SQLite qua kiểm tra toàn vẹn sau khi mở bản mới và giữ lịch sử của hai nền tảng, gồm tin Messenger mã hóa đã lưu. Hệ thống báo **Đã kết nối** cho cả Zalo và Messenger sau khi phục hồi đúng phiên tài khoản. Bộ kiểm thử đồng bộ Zalo 18 Node và 16 Python đạt. Một lượt đồng bộ mới từ iPhone trên bản đóng gói vẫn cần người dùng xác nhận trên điện thoại.

## G4.10 — Bắt đầu kiểm tra tích hợp và nghiệm thu, 08/12/2026

- `pnpm check`, kiểm toán 50 dấu vết nguồn G4, kiểm thử và dựng connector Messenger, cùng Clippy nghiêm ngặt đều đạt. Bộ Rust đạt 107 ca trên bản sao executable có manifest Common Controls v6, còn 5 probe live bỏ qua.
- Hai migration mới đã qua kiểm tra bảo toàn dữ liệu và phạm vi tài khoản trên SQLite mẫu. Còn kiểm tra hồ sơ desktop, hiệu năng, giao diện và các ca trên ứng dụng chính chủ. [Kết quả và phạm vi G4.10](G4.md#g410--lượt-kiểm-tra-kỹ-thuật-ngày-08122026).

## Khôi phục phiên lịch sử Messenger, 07/12/2026

- Phiên desktop còn đăng nhập Messenger Web nhưng thiếu dữ liệu thiết bị mã hóa và thiết bị lịch sử. Khởi tạo phía Messenger trả HTTP 404 trước bước kiểm tra PIN. Đã phục hồi hai phần dữ liệu từ bản sao DPAPI của đúng tài khoản và giữ bản sao phiên trước thay đổi.
- Desktop đã báo lịch sử sẵn sàng sau khi mở lại. Lượt đọc trực tiếp từ bản sao lưu Messenger giải mã được 20 tin của một hội thoại cá nhân. Chưa kiểm tra toàn bộ lịch sử.

## Tắt thông báo theo hội thoại, 07/12/2026

- Menu hội thoại hiện **Bật thông báo** trực tiếp khi hội thoại đang tắt. Mục **Tắt thông báo** có 1 giờ, 4 giờ và đến 8:00 sáng theo giờ thiết bị trên Zalo, hoặc 15 phút, 1 giờ, 8 giờ và 24 giờ trên Messenger. Cả hai có **Đến khi tôi thay đổi**. Menu giới hạn theo khoảng trống của cửa sổ và cuộn bên trong khi danh sách dài.
- SQLite schema 31 lưu trạng thái theo hội thoại và khôi phục cột trạng thái nguồn cho hồ sơ đã chạy bản thử schema 30. Hinbox áp dụng lựa chọn ngay khi phát thông báo và tự tiếp tục thông báo sau khi hết hạn.
- Người dùng xác nhận tắt thông báo hoạt động với nhóm Messenger và cả chat cá nhân lẫn nhóm Zalo. Hinbox hiển thị khi thao tác đang chờ đồng bộ hoặc chưa được xác nhận.
- Messenger cá nhân mã hóa đầu cuối trước đó chỉ đổi trạng thái trong Hinbox ở ca thử. Đối chiếu thao tác tắt/bật trên Messenger Web tìm được nhóm đồng bộ 95. Connector dùng nhóm này và đọc lại đúng hội thoại khi phản hồi lệnh ghi thiếu trạng thái. Lượt thử connector trên tài khoản thật đã xác nhận tắt 15 phút và bật lại. Hội thoại thử được trả về trạng thái ban đầu. Ca Messenger cá nhân thường mới đối chiếu chiều đọc.
- Kiểm tra sau khi mở lại Hinbox xác nhận desktop nhận cả trạng thái tắt 15 phút lẫn bật lại từ Messenger trên cùng hội thoại thử. Kênh Web tiếp tục đồng bộ cài đặt khi khởi tạo kết nối tin nhắn mã hóa thất bại. Trong lượt này kết nối tin nhắn mã hóa trả HTTP 404 và lịch sử hiển thị trạng thái một phần.

## Kiểm chứng tắt thông báo theo hội thoại, 06/12/2026

- Công tắc thông báo hiện có áp dụng toàn bộ Hinbox. Thao tác theo hội thoại sẽ đồng bộ về Zalo hoặc Messenger. Phạm vi trên các thiết bị đăng nhập cùng tài khoản cần được đối chiếu trên ứng dụng chính chủ.
- Zalo có kiểm thử offline cho `getMute()` và `setMute()` ở chat cá nhân và nhóm, với tắt có thời hạn, vô thời hạn và bật lại. Probe chỉ đọc dừng ở đăng nhập vì phiên thử lưu sẵn bị từ chối.
- Messenger có kiểm thử offline cho mã hóa `MuteThreadTask` và giải mã `LSUpdateThreadMuteSetting`. Probe `--mute-watch` đọc dữ liệu khởi tạo và theo dõi sự kiện socket. Chưa có phiên thử lưu sẵn để chạy live. Chat thường và E2EE cần đối chiếu riêng.
- Đã chạy đạt 30 kiểm thử G4 Node và bộ kiểm thử Go của connector Messenger.
- Chưa bật thao tác trong Hinbox. Nghiệm thu live cần kiểm tra đọc trạng thái, tắt/bật lại trong cả hai chiều và nhận thông báo trên một thiết bị thứ hai, rồi khôi phục thiết lập ban đầu của hội thoại thử.

## Điều hướng, Yêu thích và nhóm hội thoại, 04/12/2026

- **Tin nhắn** luôn ở đầu thanh điều hướng. Trang **Yêu thích** dùng danh sách ghim hiện có và tải được cả hội thoại nằm ngoài trang đầu của hộp thư.
- Có thể tạo nhóm bằng tên và biểu tượng, kéo thả để đổi thứ tự, hoặc dùng nút **Lên** và **Xuống** trong hộp thoại chỉnh sửa. Nhấp đúp biểu tượng nhóm hoặc nhấn **F2** để mở hộp thoại. Hinbox yêu cầu xác nhận trước khi xóa nhóm và giữ các hội thoại trong **Tin nhắn**.
- Kéo hội thoại vào biểu tượng nhóm để thêm nhanh, hoặc mở menu chuột phải hay nút **⋯** để thêm hoặc gỡ khỏi nhóm. Menu cũng có thao tác ghim, bỏ ghim và đánh dấu đã đọc hoặc chưa đọc. Một hội thoại có thể thuộc nhiều nhóm. Tên, biểu tượng, thứ tự nhóm và thành viên được lưu trên thiết bị.
- SQLite schema 29 lưu dấu đọc hoặc chưa đọc đặt thủ công trong Hinbox. Dấu chưa đọc thủ công được lưu qua lần mở lại và hiển thị riêng với số tin chưa đọc. Thanh điều hướng, menu và hộp thoại dùng Liquid Glass UI. GSAP xử lý hiệu ứng đổi thứ tự nhóm theo tùy chọn giảm chuyển động.
- Kiểm tra build và lint đạt, cùng 152 kiểm thử giao diện và 97 kiểm thử Rust. Đã kiểm tra chuột, bàn phím, kéo thả và lưu nhóm qua lần mở lại trên Edge với dữ liệu mô phỏng.

## Cài đặt hệ thống, 04/12/2026

- Trang **Cài đặt hệ thống** gom thẻ kết nối tài khoản, thông báo và bộ nhớ đệm media vào bố cục thích ứng theo chiều rộng. Mục **Kiểm tra hệ thống** xuất hiện trong bản chạy phát triển.
- Các luồng đăng nhập và đồng bộ Zalo, khôi phục tin nhắn Messenger, cùng các công tắc thông báo dùng component Liquid Glass. Bộ kiểm thử giao diện bao gồm các luồng cài đặt này.

## Sửa lịch sử cuộc gọi trước G4.10, 01/12/2026

- Dòng gọi nhỡ trong chat cá nhân hiển thị người nhỡ và người gọi theo chiều tin. Đã kiểm tra dòng **Quốc Hoài đã nhỡ cuộc gọi thoại từ bạn** trong bản desktop.
- Cuộc gọi có thời lượng luôn kèm loại thoại/video, ví dụ **Gọi thoại 0:14**. Messenger E2EE đọc số giây từ dữ liệu cuộc gọi. Có thể tải lại lịch sử Messenger để bổ sung thời lượng cho bản ghi cũ.
- Đã đối chiếu và sửa 2.940 bản ghi Zalo đã nhập từ điện thoại theo đúng tài khoản, hội thoại, ID, thời điểm và người gửi. Có 34 bản ghi trước đó chỉ ghi `0:14`. Lần nhập sau đọc loại và thời lượng từ dữ liệu gốc.

## Hiển thị nội dung tin nhắn trước G4.10, 01/12/2026

- Timeline hiển thị riêng bản ghi gọi thoại/video, thời lượng hoặc trạng thái nếu có, cùng các thông báo hệ thống. Messenger thường giữ nguyên văn thông báo do nguồn trả. Messenger E2EE đọc đổi chủ đề, biệt danh, tên nhóm và ghim/bỏ ghim từ lịch sử đã giải mã. Zalo đọc bản ghi cuộc gọi và mẫu thông báo có sẵn từ nguồn.
- Thẻ link có tên, mô tả và thumbnail nếu có ảnh tải được qua đường media hiện dùng. Ảnh được tải theo vùng nhìn, lưu trong cache và tách khỏi thư viện ảnh của hội thoại. Link dạng văn bản cũng mở được qua trình duyệt mặc định bằng thao tác bấm.
- Schema 21 bổ sung bảng thẻ link. Nút **Tải lại nội dung tin cũ** yêu cầu trang lịch sử gần đây khi hội thoại Messenger có dòng chưa hỗ trợ. Hinbox bổ sung metadata theo ID nguồn khi nhận lại tin và giữ dòng dự phòng nếu nguồn chưa cung cấp nội dung.
- Nghiệm thu trên hồ sơ hằng ngày: thumbnail của link Messenger hiện trong timeline Nhóm Hoài test và đã vào cache. Tải lại hội thoại E2EE Quốc Hoài ghi nhận 43 thẻ link/chia sẻ và hiển thị thông báo đổi chủ đề. Còn 3 tin trong kho cục bộ của hội thoại này ở dạng chưa hỗ trợ.
- Đối chiếu mẫu đã lưu của Zalo qua bộ xử lý mới có 10 cuộc gọi có thời lượng, 2 cuộc gọi nhỡ và 2 thẻ link. Một thẻ có thumbnail đi qua đường media của Zalo. Kiểm thử Go, Rust và `pnpm check` đạt. Còn đối chiếu cuộc gọi và đổi biệt danh Messenger trên dữ liệu thật, mở link từ desktop và hiển thị mẫu Zalo sau khi kết nối lại.

## G4.9 — Tự áp dụng nền và làm mới theo sự kiện, 01/12/2026

- Nền Messenger tự hiện khi mở hội thoại có dữ liệu. Timeline không còn nút bật/tắt nền.
- Hinbox dùng ảnh trong SQLite khi mở lại chat. Mã cập nhật cache chỉ tăng khi connector nhận sự kiện đổi chủ đề của hội thoại hoặc khi phiên Messenger chuyển sang trạng thái đã kết nối. Hoạt động đọc tin và tin nhắn thường không yêu cầu tải lại nền.
- Khi kiểm tra lại sau khi kết nối hoặc khởi động, nếu mã chủ đề vẫn khớp cache thì connector không tải định nghĩa và ảnh lần nữa. Lượt thử trên The Odyssey xác nhận phản hồi mã không đổi và không trả lại ảnh. Còn nghiệm thu đổi và đặt lại chủ đề trên Messenger chính chủ.
- Bản native sau khi khởi động lại tự hiện The Odyssey trong hội thoại thử, với schema 20. Go tests, kiểm tra Rust, TypeScript, ESLint và 9 kiểm thử giao diện đạt.

## G4.9 — Đọc nền Messenger E2EE theo JID, 01/12/2026

- Xác minh dữ liệu khởi tạo trang Messenger E2EE chứa ánh xạ JID sang khóa hội thoại Web và trường có tên `theme_fbid` trên hàng hội thoại tương ứng. Connector đọc trường có tên để giữ ánh xạ độc lập với vị trí trường theme của bản SDK.
- Lượt đọc trên hồ sơ thật lấy được ảnh JPEG của The Odyssey và hai điểm màu gradient. Ảnh vượt giới hạn 2 MiB ban đầu. Giới hạn mới là 2.500.000 byte mỗi biến thể, giữ hai biến thể đã mã hóa dưới trần IPC 8 MiB. Bài kiểm thử xác nhận ghép đúng JID và giữ tín hiệu đặt lại khi nguồn trả mã 0. Còn đối soát đổi/đặt lại trực tiếp, nhóm E2EE và nghiệm thu sau reconnect.
- Đã xác nhận trên Hinbox desktop ảnh The Odyssey hiển thị trong timeline hội thoại thử ở giao diện tối. WebView dùng URL blob cục bộ cho ảnh. Khi một biến thể thiếu ảnh, Hinbox dùng ảnh của biến thể còn lại trong cùng chủ đề.

## G4.9 — Đối chiếu The Odyssey trên Messenger E2EE, 01/12/2026

- Messenger Web trả định nghĩa **The Odyssey** cho hội thoại thử, với ảnh nền và hai điểm màu gradient.
- Đường dẫn E2EE đang hoạt động trên Web dùng khóa khác với phần số trong JID Hinbox lưu. Đọc metadata trực tiếp bằng khóa Web cũng chưa trả nền cho connector. Chưa xác định nguồn gắn mã chủ đề với hội thoại E2EE theo cách có thể đồng bộ tự động.

## G4.9 — Bản thử hiển thị nền Messenger, 01/12/2026

- Hinbox đọc mã chủ đề theo hội thoại và lấy định nghĩa Messenger theo mã đã đối chiếu. Timeline dùng gradient nền và ảnh tĩnh khi nguồn trả dữ liệu phù hợp. Chọn biến thể sáng/tối khi có và dùng nền Hinbox nếu không có dữ liệu nền.
- Nút **Nền Messenger** trong tiêu đề chat lưu lựa chọn bật/tắt trên máy. Schema 19 giữ cache theo ID hội thoại. App đọc cache trước và kiểm tra lại định kỳ khi đang mở hội thoại.
- Phiên thật khớp mã định nghĩa cho 2 nhóm Messenger thường, trong đó 1 nhóm trả dữ liệu dựng nền và có cả hai biến thể sáng/tối. Bản desktop đã hiện nút điều khiển và lưu được phản hồi cache qua IPC.
- G4.9 còn nghiệm thu hiển thị ảnh trên hội thoại thật, đổi/đặt lại chủ đề từ Messenger, độ bao phủ E2EE và đồng bộ sự kiện. Luồng hiện tại làm mới bằng truy vấn theo chu kỳ.
- Khi hội thoại E2EE được báo không đổi nền, kiểm tra lại phiên thật xác nhận nguồn chưa trả ảnh hoặc gradient. Nút nay ghi **Bật nền** hoặc **Tắt nền** và có trạng thái riêng khi chưa nhận được dữ liệu.

## G4.9 — Xác minh nguồn dữ liệu của bộ chọn chủ đề, 26/11/2026

- Đã mở bộ chọn chủ đề từ một hội thoại có đường dẫn Messenger thường. Messenger Web gọi `MWPThreadThemeQuery_AllThemesQuery` với `version` để đọc danh mục và `MWPThreadThemeProviderQuery` với `id` để đọc định nghĩa. Cả hai trả HTTP 200.
- Phản hồi có biến thể `NORMAL` và `DARK`, màu hex, gradient nền, gradient bong bóng và tài nguyên nền. URL ảnh quan sát được thuộc CDN Messenger. Mã định nghĩa trả về khớp tham số `id` và phản hồi có trường `normal_theme_id`. Chưa xác nhận tham số `id` tương đương `ThemeFbid` cho các hội thoại có chủ đề tùy chỉnh.
- Phiên theo dõi WebSocket 150 giây kết thúc với 0 giao dịch cập nhật chủ đề. Chưa có ca đổi hoặc đặt lại được xác nhận trong cửa sổ đo. Go tests đạt.

## G4.9 — Bắt đầu xác minh chủ đề Messenger, 26/11/2026

- Bắt đầu G4.9 trước khi tiếp tục G4.8. Probe chỉ đọc của connector kiểm tra ánh xạ mã theme theo loại hội thoại và đếm metadata nguồn.
- Bootstrap quan sát 8 nhóm thường, 6 hội thoại cá nhân thường và 15 hội thoại cá nhân E2EE. Có 2 nhóm thường mang mã theme. Sau lượt WebSocket, tổng mẫu là 9 nhóm thường, 15 cá nhân thường và 30 cá nhân E2EE, với 3 nhóm thường mang mã theme. Chưa có mẫu nhóm E2EE.
- Lượt này chưa nhận được định nghĩa theme, gradient hoặc sự kiện đổi chủ đề. Giao diện Hinbox chưa áp dụng chủ đề. [Hợp đồng connector](g4/CONNECTOR-CONTRACT.md#g49--nền-và-chủ-đề-messenger)
- Phiên Messenger Web tách riêng hiển thị yêu cầu khôi phục lịch sử bằng PIN. Chưa mở được bộ chọn theme để đối chiếu. Kiểm thử Go của connector đạt sau khi thêm probe.

## G4.8 — Bắt đầu rà soát thao tác hộp thư đặc biệt, 26/11/2026

- Tạm hoãn các phần còn lại của G4.7 theo yêu cầu. G4.8 bắt đầu từ ba hộp Messenger đã có bản thử đọc.
- Rà soát ban đầu xác định `AcceptMessageRequestTask` và `DeleteThreadTask` trong bản `messagix` đang ghim. Cần xác minh phạm vi và hệ quả trên nền tảng trước khi bật thao tác. Luồng Người lạ Zalo chờ nguồn phân loại hội thoại đã xác minh.

## G4.7 — Đọc lịch sử Messenger trực tiếp theo hội thoại, 25/11/2026

- Tin nhắn chờ, Spam và Lưu trữ có nút **Đọc lịch sử từ Messenger** cho hội thoại thường, kể cả khi máy chưa lưu tin. Connector kiểm tra hội thoại còn xuất hiện trong đúng hộp trước mỗi lượt đọc. Mỗi trang lọc theo đúng hội thoại, bỏ nội dung đã thu hồi và chỉ báo hết khi nhận được tín hiệu nguồn.
- Phiên thật cho một hội thoại Spam và một hội thoại Lưu trữ trả 20 tin ở trang đầu và 20 tin ở trang kế, không trùng ID. Hội thoại Tin nhắn chờ thử trả 1 tin và có tín hiệu hết lịch sử. Phản hồi Spam và Lưu trữ có metadata đính kèm, hiện hiển thị chỉ báo tệp.
- G4.7 còn tải và mở media nhận trực tiếp, lịch sử E2EE theo hộp, đối soát đồng bộ khi hội thoại chuyển hộp và nguồn metadata Người lạ Zalo.

## G4.7 — Đọc lịch sử và tệp hiện có trong hộp Messenger, 25/11/2026

- Tin nhắn chờ, Spam và Lưu trữ có thể mở lịch sử cục bộ khi khớp đúng tài khoản, mã hội thoại và loại chat. Hinbox dùng định danh Messenger E2EE đã ánh xạ và giữ hội thoại gốc. Phần xem lịch sử có phân trang và dùng trình xem tệp hiện có.
- Đối chiếu hồ sơ thật tìm được lịch sử cho 6 trong 16 hội thoại Tin nhắn chờ, gồm 1 hội thoại E2EE và 1 hội thoại có tệp. Chưa tìm được lịch sử cục bộ khớp 4 hội thoại Spam hoặc 37 hội thoại Lưu trữ trong hồ sơ này.
- Go tests, bản build native, TypeScript, ESLint và 6 kiểm thử giao diện đều đạt. Kiểm thử giao diện xác nhận mở lịch sử E2EE cục bộ, đọc trang cũ và hiển thị trình xem ảnh. Lượt mở bản native mới bị chặn bởi chính sách thực thi, nên chưa xác nhận thao tác xem tệp trên native bằng dữ liệu thật.
- G4.7 còn luồng lấy thêm lịch sử và media từ Messenger, cập nhật khi hội thoại chuyển hộp và nguồn metadata Người lạ Zalo.

## G4.7 — Kiểm tra đồng bộ Người lạ Zalo, 25/11/2026

- Zalo Web chính chủ hiển thị 2 hàng hội thoại khi mở **Tin nhắn từ người lạ**. Lượt mở chỉ ghi nhận cập nhật đã xem hộp và trạng thái chưa đọc. Hai hàng vẫn hiện trong 8 giây mô phỏng offline và sau khi bật mạng lại. Chưa quan sát được WebSocket mới hoặc truy vấn làm mới metadata trong lượt đo này.
- Đã xác nhận từ mã nguồn Web rằng Sync v2 trả `respondedByMe` trong danh sách hội thoại chung. Bộ lọc đọc danh sách đã dựng cục bộ và điều chỉnh theo cấu hình. Hinbox chạy lại lịch sử cá nhân và nhóm khi socket kết nối, chưa có luồng đọc metadata tương đương.
- Đã chạy 16 kiểm thử SDK, lịch sử và chuẩn hóa. Mô phỏng mất kết nối trên listener xác nhận lần kết nối sau đợi khóa mới, bỏ lô cũ và bắt đầu lại truy vấn lịch sử. Hộp Người lạ chưa đủ căn cứ để bật trong Hinbox.

## G4.7 — Đối chiếu nguồn Người lạ Zalo, 25/11/2026

- Phiên Zalo Web đăng nhập thành công. Lượt quan sát ghi nhận đồng bộ tin chung qua WebSocket và một yêu cầu cập nhật trạng thái đã xem mục. Chưa thấy truy vấn trả riêng danh sách Người lạ, cursor hoặc dấu hết trang cho hộp này.
- Mã Web dựng danh sách từ metadata hội thoại. Luồng đồng bộ hội thoại của Web có trạng thái đã trả lời và phân trang danh sách hội thoại chung. Phân loại còn phụ thuộc quan hệ, trạng thái bên ngoài hộp và cấu hình hiển thị.
- Đã đối chiếu schema của bản chuyển lịch sử Zalo từng nhập ở G3.5. Bản mẫu có 308 cơ sở dữ liệu cá nhân và 88 cơ sở dữ liệu nhóm với các bảng tin nhắn, dữ liệu API và dấu nhập. Chưa có bảng metadata xác nhận hộp Người lạ. Hinbox chưa bật danh sách vì chưa có nguồn xác định hội thoại thuộc hộp.

## G4.7 — Bản thử Lưu trữ Messenger, 25/11/2026

- Hinbox có mục **Lưu trữ Messenger** với danh sách và bản xem trước. Mở mục tương ứng trong menu Messenger Web phát truy vấn cho parent `-10`. Bộ đọc khớp parent với cả phạm vi phân trang và bản ghi hội thoại.
- Lượt trực tiếp đọc 37 hội thoại thường. Nhóm 1 báo hết ở trang 8 và nhóm 95 báo hết ở trang 1. Messenger trả văn bản xem trước cho 22 hội thoại. Bản native hiển thị 20 mục ban đầu, mở được bản xem trước và hiện đủ 37 mục sau khi chọn **Xem thêm**. Mẫu này chưa có bản ghi E2EE trong phạm vi Lưu trữ.
- Với **Tin nhắn từ người lạ Zalo**, mã Zalo Web cho thấy bộ lọc dựa trên metadata hội thoại, gồm quan hệ, trạng thái bên ngoài hộp và đã trả lời. SDK đang ghim chưa cung cấp đủ metadata đó qua lịch sử chung. Chưa đủ dữ liệu để phân loại danh sách trong Hinbox và kiểm chứng độ bao phủ sau offline.
- G4.7 tiếp tục mở cho Người lạ Zalo, lịch sử và media theo hội thoại, độ bao phủ E2EE và đồng bộ sự kiện chuyển hộp.

## G4.7 — Bản thử Spam Messenger, 25/11/2026

- Hinbox có nút **Spam Messenger** để đọc danh sách và mở phần văn bản đi kèm. Connector nhận diện các hội thoại mang nhãn `other` thuộc parent `-2` và giữ trạng thái một phần khi thiếu bằng chứng phân loại hoặc tín hiệu hết trang.
- Đối chiếu phiên thật cho thấy 4 hội thoại thường trên nguồn chính chủ và 4 hội thoại trong Hinbox. Hai nhóm đồng bộ 1 và 95 đều báo hết ngay trang đầu. Bản native mở được phần xem trước.
- G4.7 còn hộp Lưu trữ Messenger và Tin nhắn từ người lạ Zalo. Lịch sử đầy đủ, nội dung E2EE, media và đồng bộ chuyển hộp còn chờ kiểm chứng. Mẫu Spam hiện tại chỉ có một trang và chưa có hội thoại E2EE.

## G4.7 — Bản thử Messenger Tin nhắn chờ, 25/11/2026

- Đã xác minh phân trang chỉ đọc với parent `-1` và nhãn `pending`. Sync group 1 trả ba trang có dữ liệu rồi báo hết ở lượt thứ tư. Sync group 95 báo hết ở trang đầu. Bộ đọc tổng hợp 16 mục trong mẫu, gồm một hội thoại có ánh xạ E2EE.
- Hinbox có nút **Tin nhắn chờ Messenger** trong danh sách hội thoại. Bộ đọc chạy khi mở hoặc làm mới hộp, loại các bản ghi ngoài `pending` và chỉ báo đã đọc đến cuối khi có tín hiệu kết thúc cho cả hai nhóm đồng bộ. Giao diện cho xem phần văn bản có trong phản hồi danh sách. Việc kiểm chứng lịch sử đầy đủ, nội dung E2EE và media còn mở.
- Bản dựng native đã mở hộp trên phiên thật, hiện đủ 16 mục và mở được phần xem trước. Bộ kiểm thử Go của sidecar, kiểm tra kiểu frontend và bản dựng Rust đều đạt.

## G4.7 — Quan sát ứng dụng chính chủ, 18/11/2026

- **Messenger Tin nhắn chờ.** Khi mở mục trên Facebook Web, đã thấy WebSocket gửi truy vấn có parent key, khóa hội thoại tham chiếu, thời điểm tham chiếu và cursor. Phản hồi ghép được nhãn `pending` với parent `-1`, sync group 1 báo còn trang và 95 báo đã hết. Chưa quan sát được yêu cầu trang tiếp theo có tham chiếu mới cho đúng phạm vi.
- **Messenger Spam.** Khi bấm tab Spam bên trong Tin nhắn chờ, giao diện phát truy vấn mới với parent `-2` cho cả sync group 1 và 95. Hai phản hồi cùng parent đều báo hết trang trong mẫu này. Chưa có mẫu nhiều trang hoặc bằng chứng độ bao phủ E2EE riêng.
- **Messenger Lưu trữ.** Đường dẫn web ứng viên trả HTTP 200 và có phản hồi đồng bộ, nhưng mẫu bắt được mang nhãn `pending`. Chưa ghép được truy vấn và phản hồi mang nhãn `archived`.
- **Zalo Tin nhắn từ người lạ.** Đã mở được danh sách chính chủ sau khi người dùng đăng nhập. Zalo PC bật bộ lọc **Người lạ**. Khi cuộn tiếp ở cuối danh sách quan sát được, giao diện giữ nguyên và không hiện nút tải thêm. Chưa thu được truy vấn, cursor hay tín hiệu hết trang ở tầng giao thức. [Chi tiết đối chiếu](g4/CONNECTOR-CONTRACT.md#g47--hộp-thư-đặc-biệt)

## G4.7 — Bắt đầu kiểm chứng hộp thư đặc biệt, 17/11/2026

- G4.6 đã có bản thử. Theo thống nhất với người dùng, nghiệm thu gửi và thông báo sẽ thực hiện sau. G4.7 bắt đầu trong khi G4.6 vẫn chờ nghiệm thu.
- Đã thêm probe chỉ đọc Messenger `--g47-mailboxes` để thống kê nhãn thư mục từ bootstrap, tách luồng thường và bản ghi ánh xạ E2EE. Lượt chạy trên phiên thật trả 14 hội thoại thường, 15 bản ghi ánh xạ E2EE và hai bản ghi phạm vi phân trang mang nhãn `inbox`. Bootstrap chưa cung cấp mẫu lưu trữ, chờ hoặc spam trong lượt này. Bộ kiểm thử Go đạt.
- Zalo SDK đã khóa có API danh sách lưu trữ. Chưa xác định được nguồn riêng cho hộp Tin nhắn từ người lạ trong API và kiểu sự kiện đã rà. Bước tiếp theo là đối chiếu luồng đọc đúng hộp trên ứng dụng chính chủ, xác minh truy vấn và phân trang trước khi nối danh sách trong Hinbox. [Hợp đồng connector](g4/CONNECTOR-CONTRACT.md#g47--hộp-thư-đặc-biệt)

Lượt kiểm chứng phân trang tiếp theo cho thấy sync group 1 và 95 đều trả phản hồi thiếu bản ghi phạm vi, rồi dừng vì khóa phân trang lặp. Bootstrap web thử cho Lưu trữ và Tin nhắn chờ chỉ trả nhãn `inbox`. Hai đường dẫn ứng viên cho Spam không tải được qua parser. Ba hộp Messenger vẫn chưa có nguồn đọc và dấu hết trang được xác nhận. Với Zalo, phân trang lịch sử qua `lastId` áp dụng chung theo loại chat, chưa có selector người lạ.

## G4.6 — Hoàn thiện dữ liệu mention trong bản nháp và outbox, 17/11/2026

- Bộ chọn `@` đã hoàn thành. Khi mở lại bản nháp nhóm, Hinbox đọc nội dung và metadata mention từ cùng một bản ghi SQLite và kiểm tra lại vùng UTF-16 trước khi khôi phục.
- Outbox kiểm tra lại từng UID theo danh sách thành viên đã đồng bộ ngay trước khi chuyển tin cho connector. Nếu thành viên đã rời nhóm, dữ liệu mention sai hoặc kiểu mention không còn được hỗ trợ, tin chuyển sang thất bại. Hàng đợi tiếp tục xử lý các tin hợp lệ. Tin có kết quả gửi chưa rõ tiếp tục dùng quy tắc đối soát hiện có.
- `pnpm check` đạt với 132 kiểm thử UI và 28 kiểm thử G4. Rust đạt 92 kiểm thử. Bản thử native kết nối cả hai nền tảng và đọc được cấu trúc bản nháp mention trong hai nhóm đã chỉ định. Lượt này không gửi tin thật.
- G4.6 còn chờ nghiệm thu gửi từ Hinbox và quan sát thông báo bên nhận. Ca thử ưu tiên là một tin tiếng Việt có emoji trước hai mention, sau đó thử **Mọi người** trên Zalo và Messenger thường với các vai trò nhóm có thể kiểm tra. E2EE cần nhóm thử riêng cho mention cá nhân. [Hợp đồng connector](g4/CONNECTOR-CONTRACT.md#mention-g46--đối-chiếu-nguồn-và-kiểm-thử-offline-16112026)

## G4.6 — Bản thử mention Zalo và Messenger, 16/11/2026

- **Kiểm chứng connector.** SDK Zalo mã hóa mention cá nhân, nhiều người và toàn nhóm qua `mentions`, với UID `-1` cho toàn nhóm. Messenger thường dùng `MentionData` và vùng UTF-16. Helper tạo vị trí của upstream dùng byte Go, nên Hinbox tính vùng UTF-16 riêng. Với E2EE, đã đối chiếu danh sách JID và lệnh `EVERYONE` trong protobuf. Các fixture dùng tiếng Việt và emoji. [Hợp đồng connector](g4/CONNECTOR-CONTRACT.md#mention-g46--đối-chiếu-nguồn-và-kiểm-thử-offline-16112026)
- **Soạn và hiển thị.** Bộ chọn `@` lấy thành viên đúng hội thoại, hỗ trợ bàn phím và tìm theo tên gốc hoặc biệt danh. Mỗi mục chỉ hiện một dòng, ưu tiên biệt danh và bỏ ảnh đại diện. Danh sách ẩn tài khoản đang dùng. Backend kiểm tra UID thuộc đúng nhóm và từ chối tự tag. SQLite schema 18 lưu UID và vùng UTF-16 cùng bản nháp, outbox và tin nhận. Sửa nội dung tag sẽ bỏ metadata của tag đó. Timeline làm nổi bật mention hợp lệ trong tin mới và lịch sử, giữ nguyên nội dung nguồn.
- **Gửi tin văn bản trực tiếp trong nhóm.** Zalo và Messenger thường có mention một người, nhiều người và **Mọi người**. Messenger thường dùng loại `p` cho cá nhân và loại `t` với ID nhóm cho toàn nhóm. Messenger E2EE có bản thử mention cá nhân theo danh sách JID. Tùy chọn gửi **Mọi người** ở E2EE vẫn tắt trong khi chờ xác minh hợp đồng gửi.
- **Đối chiếu trên hồ sơ hằng ngày.** Đã sao lưu SQLite schema 17 trước khi nâng lên 18. Bản thử kết nối cả hai nền tảng, SQLite có 0 lỗi khóa ngoại. Mỗi nhóm thử có ba thành viên, còn hai mục thành viên trong bộ chọn sau khi lọc tài khoản đang dùng. Tài khoản Zalo là thành viên thường, nhóm báo `lockSendMsg=0` và `lockViewMember=0`. Lượt Zalo dừng ở kiểm tra chỉ đọc theo lựa chọn của người dùng. Ở nhóm Messenger thường, tài khoản là quản trị viên và Hinbox nhận, lưu đúng hai tin từ app chính chủ, gồm một mention cá nhân và một mention toàn nhóm.
- **Kiểm thử và phạm vi còn lại.** Đã chạy `pnpm check`, 92 kiểm thử Rust, Clippy và bộ kiểm thử Go của sidecar. Sau khi bỏ avatar và dòng tên phụ, cả 13 kiểm thử liên quan đến ô soạn tin đều đạt. G4.6 chờ nghiệm thu gửi từ Hinbox trên Zalo và Messenger, nhiều mention và emoji trước tag trên dữ liệu thật, quyền thành viên thường, giới hạn nhóm, thông báo bên nhận và mẫu E2EE riêng. [Phạm vi G4.6](PLAN.md#bổ-sung-g4--danh-bạ-biệt-danh-mention-hộp-thư-đặc-biệt-và-nền-messenger-05112026)

## G4.5 — Hoàn thành đồng bộ biệt danh và thành viên, 13/11/2026

Schema 17 lưu biệt danh Messenger theo tài khoản, hội thoại và UID thành viên. Với E2EE, connector dùng JID được nguồn gắn với hội thoại để ánh xạ đúng đích. Bản dựng sidecar phân biệt trường `Nickname` bị thiếu với chuỗi rỗng tường minh. Trường thiếu giữ giá trị đã lưu. Chuỗi rỗng xóa biệt danh khỏi tên hiển thị. Chat cá nhân chỉ áp biệt danh cho UID trùng đích chat. Chat nhóm giữ tên nhóm và áp biệt danh cho tác giả trong đúng nhóm.

Zalo đọc thành viên từ `currentMems`, `memberIds` và `memVerList`. Worker bổ sung tên từ cache và hồ sơ có UID khớp. Host chỉ xóa mục cũ khi danh sách hợp lệ khớp tổng số thành viên và nguồn báo đã hết trang. Lượt đối chiếu với dữ liệu thật khớp số thành viên ở cả năm nhóm mẫu. Hồ sơ hằng ngày đã lưu 1.775 dòng thành viên nhóm Zalo, một biệt danh Zalo, 17 biệt danh Messenger thường và sáu biệt danh Messenger E2EE.

Đã triển khai đọc phân trang `getAliasList` theo phiên bản SDK đã khóa. Worker đọc khi kết nối và định kỳ mỗi 5 phút. Schema 16 lưu biệt danh riêng theo tài khoản và UID. Host chỉ đối soát xóa sau lượt đọc hợp lệ đến trang cuối. Dữ liệu trùng, lỗi đọc hoặc phiên bản snapshot thay đổi giữa các trang giữ bản đã lưu.

Biệt danh được áp dụng vào danh bạ, inbox, tiêu đề chat cá nhân và tên tác giả khi đọc tin đã lưu. Danh bạ và danh sách thành viên tìm theo cả tên gốc và biệt danh. Tin nhắn gốc được giữ nguyên. Bộ chọn mention dùng dữ liệu thành viên ở G4.6.

Sau khi khởi động lại, hai kết nối phục hồi. Kiểm tra qua IPC trên hồ sơ hằng ngày xác nhận biệt danh Zalo và Messenger E2EE hiển thị trong Inbox. Ở nhóm Messenger thường được thử, tiêu đề nhóm giữ nguyên, biệt danh xuất hiện trong danh sách thành viên và trên tin nhắn đã lưu. Mẫu danh bạ mỗi nền tảng tìm được theo tên hiển thị và mở lại đúng hội thoại đã lưu. SQLite schema 17 đạt `quick_check` và có 0 lỗi khóa ngoại.

`pnpm check` đạt với 129 kiểm thử UI và 27 kiểm thử G4. Sidecar Messenger đạt kiểm thử giải mã. Backend đạt 90 kiểm thử Rust, 5 ca thăm dò live để chạy riêng, và Clippy. Quy tắc xử lý trường rỗng Messenger và snapshot Zalo đã có kiểm thử tự động.

Người dùng xác nhận biệt danh hiển thị đúng và Hinbox trở về tên gốc sau khi xóa biệt danh trên cả Zalo và Messenger chính chủ. Kiểm tra IPC trên hồ sơ hằng ngày xác nhận cùng một thành viên Messenger hiển thị hai biệt danh khác nhau ở hai nhóm, với tiêu đề của cả hai nhóm giữ nguyên. G4.5 hoàn thành trong phạm vi đọc, đồng bộ và hiển thị. Bộ chọn mention tiếp tục ở G4.6.

## G4.4 — Bắt đầu đồng bộ lời mời kết bạn Zalo, 12/11/2026

Worker đã tích hợp `friend_event` để yêu cầu làm mới danh bạ và hai danh sách lời mời. Host gom yêu cầu theo tài khoản và giữ yêu cầu làm mới nếu đang có lượt đọc. Lúc kết nối, worker yêu cầu đọc lại lời mời. Khi socket kết nối lại trong cùng worker, danh bạ cũng được làm mới. Kết quả lỗi giữ cache từ lượt thành công trước. [Hợp đồng connector](g4/CONNECTOR-CONTRACT.md)

Đã thêm hàng đợi SQLite schema 15 và IPC cho **gửi, chấp nhận, từ chối và thu hồi**. Gửi dùng kết quả tra số còn hạn. Ba thao tác trên lời mời dùng mục trong cache cùng tài khoản và đúng chiều. Worker đọc lại trạng thái hoặc danh sách nguồn trước khi gọi API, sau đó đọc cờ quan hệ và yêu cầu làm mới danh bạ cùng hai chiều lời mời. Kết quả chưa rõ giữ khóa theo người dùng để tránh phát lại.

Đã nối giao diện: gửi lời mời kèm lời nhắn từ kết quả tra số, chấp nhận và từ chối trong Đã nhận, thu hồi trong Đã gửi. Mỗi thao tác có xác nhận theo người nhận. Giao diện theo dõi hàng đợi và hiển thị phản hồi từ backend, gồm trạng thái chưa rõ.

`pnpm check` đạt với 129 kiểm thử UI và 23 kiểm thử G4. Backend đạt 87 kiểm thử Rust và Clippy từ lượt triển khai hàng đợi. Kiểm thử UI xác nhận cả bốn thao tác chỉ được xếp hàng sau xác nhận.

Bản thử native đã sao lưu SQLite schema 14 trước khi nâng lên 15. Kiểm tra `quick_check` đạt và có 0 lỗi khóa ngoại. Hai nền tảng kết nối, nguồn Zalo trả 5 lời mời Đã nhận và 0 Đã gửi trong lượt đọc đầu. Bản release cục bộ đã được dựng lại với schema 15.

G4.4 còn chờ đối chiếu bốn thao tác trên Zalo chính chủ, sự kiện từ thiết bị khác và độ bao phủ của hai danh sách.

## G4.3 — Tra số Zalo và mở chat, 12/11/2026

Đã triển khai mục **Tra số điện thoại** trong **Danh bạ → Zalo**. Lượt tra cứu dùng tài khoản đang chọn, chuẩn hóa số trước khi gọi `findUser` và xử lý lỗi theo phản hồi của SDK. Hồ sơ trả về hiển thị tên, UID và avatar qua cache hiện có khi nền tảng cung cấp. Quan hệ bạn bè chưa xác định từ `UserBasic`. [Hợp đồng connector](g4/CONNECTOR-CONTRACT.md)

**Mở chat** dùng mã tra cứu có hạn 5 phút để lấy UID đã xác minh. Backend dùng lại hội thoại cùng tài khoản và UID hoặc tạo một đích cục bộ. Thao tác mở sử dụng composer và outbox hiện có. Kiểm thử tự động xác nhận việc mở lại giữ cùng ID, giữ dữ liệu chat cũ và việc tạo đích mới giữ nguyên số lượng danh bạ, tin nhắn, outbox và operations.

Đã thử trên hồ sơ hằng ngày với số do người dùng nhập trực tiếp trong Hinbox. Tra cứu trả kết quả, lệnh mở chat thành công và màn hình soạn tin hiển thị. IPC native từ chối số sai định dạng và mã tra cứu không hợp lệ. Nghiệm thu live gồm một ca thành công đến bước mở chat. Quyền gửi tin cho người lạ và phản hồi riêng tư của từng tài khoản vẫn cần ca riêng.

`pnpm check` đạt với 125 kiểm thử UI và 20 kiểm thử G4. Rust đạt 84 kiểm thử, 5 probe live được bỏ qua theo cấu hình mặc định. Clippy với `-D warnings` đạt.

## Hiệu năng — index trạng thái attachment, 10/11/2026

Đã thêm migration **schema 14** với partial index `download_history_latest` cho kết quả download gần nhất, gồm cả completed/failed. Query plan của lookup không còn scan operations/sort tạm. Trên bản sao nhất quán, lookup trung vị **2,466 → 0,006 ms**, không đổi hàng dữ liệu. Native hằng ngày đã nâng 13 → 14 sau backup, SQLite/khóa ngoại đạt và không mất khóa bản ghi/bản nháp baseline; cả hai nền tảng connected.

Cùng trang 100 tin/77 attachment, median IPC live **647,9 → 136,4 ms** sau khi hai phiên connected; mẫu lúc vừa mở app còn cao và trang nhẹ chưa cải thiện ổn định. Đây là kết quả live có ảnh hưởng đồng bộ nền, không phải cam kết tăng tốc toàn app. **74 Rust tests**, Clippy nghiêm ngặt và native build đạt; phủ migration giữ dữ liệu, thứ tự kết quả mới nhất/tie timestamp, query plan, reopen và WAL importer schema 14. Các mục N+1, polling/render, hàng đợi/thumbnail và login vẫn còn. [Báo cáo](PERFORMANCE-AUDIT-2026-11-10.md), [bằng chứng](PERFORMANCE-INDEX-2026-11-10.json).

## G4.2 — Đã nghiệm thu có giới hạn trên hồ sơ hằng ngày, 10/11/2026

**Đã hoàn tất bước chốt G4.2 trên hồ sơ `dev.unifiedinbox.desktop`**: kiểm tra/bổ sung dữ liệu SQLite chính, đồng bộ danh bạ, tìm tên, phân trang, mở chat và khởi động lại. Đây là nghiệm thu phạm vi đã triển khai với giới hạn nguồn được công bố, không phải xác nhận lấy đủ mọi hồ sơ Facebook hoặc toàn bộ lịch sử/media. Phần lời mời Zalo **hoãn theo yêu cầu người dùng, quay lại sau và chưa nghiệm thu**.

### SQLite chính

Ứng dụng hằng ngày đang dùng kho chính khỏe, schema 13, có 125.139 tin Zalo và 3.046 tin Messenger trước bảo trì. Tệp `malformed` được ghi nhận trước đây nằm ở vùng ảo hóa Windows cũ; giữ nguyên tệp đó, không dùng ứng viên phục hồi ít dữ liệu để thay kho hiện tại. Đã đóng app, tạo backup nhất quán của SQLite cùng 4.790 tệp vault, rồi đối chiếu các backup bằng khóa nền tảng/tài khoản/hội thoại/tin nhắn.

Phát hiện và bổ sung **60 tin thật còn thiếu: 8 Zalo, 52 Messenger**, kèm 13 attachment, 47 context, 22 reaction và 6 metadata tệp media. Thực hiện trên bản sao trước, rồi thêm vào kho chính bằng transaction; không ghi đè bản ghi hiện hữu hoặc khôi phục hàng chờ gửi cũ. Bản sao sau bổ sung không thiếu khóa tin thật nào từ **21 backup hợp lệ**. Chat, draft, danh bạ, outbox và operations có sẵn giữ nguyên ở bước phục hồi. Có 5 cache media cũ không có bytes, đưa về pending để tránh báo ready giả; khả năng tải lại từng tệp vẫn tùy nguồn.

Sau nghiệm thu và trước restart: **125.149 tin Zalo / 3.098 tin Messenger, 454 hội thoại**; phần tăng Zalo ngoài 8 tin phục hồi là 2 tin live trong lượt này. `integrity_check=ok`, FTS integrity đạt, 0 lỗi khóa ngoại, 0 tham chiếu private thiếu, 0 fixture, 0 outbox; không mất tin/bản nháp của baseline. Có backup trước bảo trì và sau nghiệm thu tại `maintenance-backups/g42-20261110-bb5477dd` trong hồ sơ chính.

### Nghiệm thu native trên hồ sơ chính

- Hai nền tảng connected; tab/tài khoản tách biệt. Làm mới danh bạ đạt **157 bạn Zalo / 341 hồ sơ Messenger đã lưu**, tìm được người ở cuối cache và chuyển trang local đúng.
- Messenger Đã nhận/Đã gửi làm mới thành công **152/59** ở lượt hiện tại; không làm mới lời mời Zalo. Các số ở snapshot trước là kết quả tại thời điểm đó.
- Qua **7 ca IPC và click UI**: Zalo chat cũ/mới; Messenger chat thường/E2EE/đích mới và cả hai chiều lời mời. Đúng account/peer/kind, mở lại cùng ID; API mở không làm đổi trạng thái chat cũ hoặc tạo tin/operation. Tạo 4 đích local cho những người được chọn chưa có chat trong kho chính. Không gửi tin hoặc lời mời thử. UI hiển thị tin thật tiếp tục dùng chính sách đọc hiện hành.
- Ngắt kết nối vẫn xem danh bạ và mở cache; kết nối lại cả hai thành công. Đã xem giao diện sáng/tối và màn hình chat.
- Đã đọc đủ **60 tin phục hồi qua IPC**, khởi động lại đúng kho chính rồi đọc lại đủ 60; cả 7 đích chat giữ ID, cache 157/341 còn nguyên, hai phiên tự phục hồi. Kiểm tra SQLite sau restart vẫn đạt, 0 khóa ngoại và 0 outbox. App đang mở lại trên hồ sơ hằng ngày.

Kiểm tra trạng thái workspace hiện tại: **`pnpm check` đạt với 110 UI tests**, G0/G2/G3/G4 đạt; **73 Rust tests**, Go tests/build và Clippy `-D warnings` đạt. 5 probe live Rust bị bỏ qua trong bộ mặc định; kết quả probe từng phần đã ghi riêng trước đó. Xem [bằng chứng nghiệm thu](g4/g42-daily-acceptance-2026-11-10.json).

**Theo dõi sau G4.2:** quay lại lời mời Zalo (5/24, ca đã gửi có dữ liệu/lỗi 112); tiếp tục điều tra độ đầy đủ nguồn Messenger (341 hồ sơ cache so với 417 ở lượt đối chiếu Facebook trước, không gán toàn bộ phần thiếu cho tài khoản vô hiệu hóa). Gửi/chấp nhận/từ chối/thu hồi lời mời vẫn ở G4.4; tra số ở G4.3. Nghiệm thu mở đích local không thay kiểm chứng gửi tới người mới.

## Điều chỉnh phạm vi G4.2 — 10/11/2026

Theo yêu cầu người dùng, **tạm hoãn chức năng lời mời kết bạn Zalo và quay lại ở lượt sau**. Các điểm theo dõi gồm danh sách đã nhận 5/24, đã gửi có dữ liệu và lỗi 112; các thao tác gửi/chấp nhận/từ chối/thu hồi vẫn thuộc G4.4. Đây là hạng mục hoãn, không đánh dấu đã nghiệm thu và không dùng làm điều kiện chặn chốt G4.2 trong lượt này. Giữ code/cache hiện có, chưa gỡ giao diện hoặc tự thực hiện thao tác quan hệ.

Bước chốt đã hoàn thành trên **hồ sơ sử dụng hằng ngày**, xem mục nghiệm thu ngày 10/11 phía trên. Giới hạn nguồn Messenger tiếp tục được ghi rõ; nghiệm thu phần danh bạ đọc được không có nghĩa đã chứng minh đủ 417 hồ sơ.

## G4.2 — Mở chat Messenger, 10/11/2026

Đã bật **Mở chat** trong tab Messenger cho **Bạn bè, Đã nhận và Đã gửi**. IPC dùng local contact ID, lấy peer từ cache đúng tài khoản; không tìm đích bằng tên. Nếu có chat E2EE `peer@msgr` thì dùng lại; tiếp đến chat thường `peer`; nếu chưa có cả hai thì tạo đích E2EE **chỉ trên máy**. Khi hai loại cùng tồn tại, ưu tiên E2EE, không gộp/xóa lịch sử. Chỉ chấp nhận peer ID số dương trong miền int64, không nhận ID opaque, địa chỉ nhóm hoặc ID tràn miền.

Đã kiểm tra nguồn upstream đúng pin và bổ sung audit lên **50 tệp**. Luồng sản phẩm hiện dùng numeric thread ID cho chat thường và `ThreadJID@msgr` cho E2EE cá nhân. Probe chỉ đọc chọn ba hồ sơ từ danh bạ: có chat thường, có chat E2EE và chưa có thread trong danh mục khởi tạo; cả ba khớp ID/tên từ `GetContactsFullTask`, đồng thời khớp ánh xạ JID. Probe không gọi tạo thread hoặc gửi tin.

Nghiệm thu native trên hồ sơ thử riêng: tái sử dụng đúng ID chat thường/E2EE thật; tạo đích mới theo peer chính xác và mở lại cùng ID; mở từ cả hai chiều lời mời; click đủ năm ca trên UI offline và mở lại đích mới sau khi connector kết nối. So sánh DB trước/sau **IPC mở** cho thấy chat cũ/bản nháp giữ nguyên, không thêm message/outbox/operation/read marker; đích mới có preview rỗng, updated_at=0, unread=0. Việc hiển thị các tin thật sau đó vẫn áp dụng chính sách đánh dấu đã đọc hiện hành của UI. SQLite sau đóng bản thử có `quick_check=ok`, 0 lỗi khóa ngoại, 0 outbox. Đã xem màn hình đích chat và nút Mở chat.

Phạm vi nghiệm thu là **định danh, tái sử dụng và tạo đích chat local**, không phải tạo thread remote hoặc chứng minh người nhận cho phép nhận tin. Không gọi `CreateThreadTask`/`CreateWhatsAppThreadTask` khi mở, không bump thời gian máy chủ, không gửi tin thử hay thay đổi quan hệ. Lỗi mở hiển thị tại danh bạ, cho thử lại; không điều hướng sang một chat khác. Mở cache được khi offline; tài khoản không còn active không được dùng để gửi.

Kiểm tra: `pnpm check` đạt (109 UI tests cùng G0/G2/G3/G4); sau bổ sung ca lỗi/thử lại, 10 tests ContactsPane, TypeScript và lint đạt. **73 Rust tests** đạt, 5 live tests bỏ qua trong bộ mặc định; riêng probe ánh xạ live đã chạy đạt. Go tests/build, `pnpm g4:check` và Clippy nghiêm ngặt đạt. Kiểm thử Rust phủ hai transport cùng tồn tại, trùng tên, khác tài khoản, va chạm ID nhóm, đích mới/idempotency, offline, ID sai và giữ nguyên draft/preview/unread/hoạt động. Xem [bằng chứng](g4/g42-messenger-open-chat-2026-11-10.json).

**G4.2 còn mở**: độ đầy đủ danh bạ Messenger 340/417, nguồn đủ 24 lời mời đã nhận Zalo (hiện 5), ca đã gửi Zalo có dữ liệu/lỗi 112 và phục hồi SQLite chính. Phần mở chat Messenger từ danh bạ/lời mời đã hoàn tất trong phạm vi nêu trên; không thay kho chính bằng hồ sơ thử.

## G4.2 — Bạn bè Messenger, 10/11/2026

Đã tích hợp mục **Bạn bè** vào tab Messenger: bộ đọc sản phẩm → protocol → SQLite → IPC → React. Có tìm tên trong toàn cache, phân trang local 50 mục, làm mới và cache offline theo tài khoản. Hồ sơ Messenger hiện chỉ đọc; mở chat tiếp tục chờ xác minh. Schema giữ ở 13.

Nguồn Facebook đi hết **18 trang**, trả **340 User có ID số và 3 RestrictedUser có ID opaque**, không có node null hoặc ID trùng. Bộ đọc sản phẩm chỉ nhận `User` có `friendship_status=ARE_FRIENDS`; bỏ qua RestrictedUser vì chưa có ID dùng để định danh peer Messenger. Facebook chính chủ vẫn hiển thị **417 bạn**. Giả thuyết tài khoản bị khóa/vô hiệu hóa có thể liên quan, nhưng chỉ xác minh được 3 hồ sơ bị hạn chế; **74 hồ sơ chênh lệch còn lại chưa giải thích được**. Truy vấn danh sách vô hiệu hóa vẫn không thành công, kể cả sau khi thêm viewer ID theo entrypoint công khai; không dùng giả thuyết để đánh dấu đã đủ 417.

Một lượt đồng bộ chỉ ghi cache sau khi đọc hết nguồn và kiểm tra hợp lệ. Với Messenger, chỉ thêm/cập nhật hồ sơ đọc được, giữ hồ sơ đã lưu nếu lượt sau không trả lại vì nguồn chưa chứng minh đầy đủ. Do đó danh bạ đã lưu có thể gồm hồ sơ cũ; UI nêu rõ giới hạn này. Lỗi/timeout/trang lặp/dữ liệu sai giữ cache cũ. Đồng bộ bạn bè và lời mời cùng tài khoản được chạy lần lượt.

Nghiệm thu native trên **hồ sơ thử riêng**: 340 bạn `ready`, tìm người ở trang cuối qua ô tìm kiếm, chuyển trang rồi quay lại, hàng Messenger chỉ đọc, xem cache sau ngắt kết nối, chuyển nền tảng vẫn giữ 157 bạn Zalo. Hai danh sách lời mời cache Messenger 152/59 vẫn hiển thị; probe nguồn mới ngày 10/11 trả 153 đã nhận/59 đã gửi, không diễn giải cache cũ thành số hiện tại. Đã xem giao diện sáng/tối. SQLite `quick_check=ok`, 0 lỗi khóa ngoại, 0 mục outbox. Bản thử trước nằm trong vùng ảo hóa của Windows; đã sao lưu bằng SQLite backup sang đường dẫn hồ sơ thử hiện tại và chép vault DPAPI của hồ sơ thử khi app đóng; không thay kho chính.

Kiểm tra: `pnpm check` đạt (109 UI tests cùng G0/G2/G3/G4); 72 Rust tests đạt, 4 live tests bỏ qua ở bộ mặc định; Clippy với `-D warnings` đạt; Go tests/build đạt. Hai live probes được chạy riêng: phân trang nguồn và bộ đọc bạn bè sản phẩm (340, `ready`). Xem [bằng chứng tổng hợp](g4/g42-messenger-friends-2026-11-10.json).

**G4.2 chưa nghiệm thu tổng.** Tiếp tục: xác minh mở chat Messenger cũ/mới và mapping thường/E2EE; giải thích/đọc đủ nguồn 417 bạn; nguồn 24 lời mời đã nhận Zalo (API hiện 5), ca đã gửi có dữ liệu/lỗi 112 và phục hồi kho SQLite chính. Không coi 340 là danh sách đầy đủ, không thay kho chính bằng bản phục hồi còn thiếu dữ liệu.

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
