# G3.5 — Khảo sát và probe 04/11/2026

Cập nhật lượt sau: đã xây và chạy importer chống trùng cho 3 hội thoại đang có, nhập 35.096 tin mới và nhập lại thêm 0 tin. Người dùng yêu cầu không tạo hội thoại mới, không đối chiếu thủ công 90 mục. Chi tiết, giới hạn và bằng chứng tại [IMPORT](IMPORT.md). Nội dung bên dưới là checkpoint khảo sát trước importer.

## Kết quả thật

Người dùng quét QR, xác nhận đăng nhập và thao tác yêu cầu đồng bộ trên điện thoại trong chat. Probe nhận `user_confirm` với `user_action=1`, sau đó nhận `syncmsg_info`. Chưa tự suy ra ý nghĩa mọi mã hành động của giao thức.

- Tải **22.436.660 byte**, đúng kích thước và checksum MD5 trong descriptor. Bằng chứng: [download](download-2026-11-04.json).
- Giải mã RSA PKCS#1 v1.5 → khóa AES; AES-256-CBC chia khối 64 KiB, IV reset mỗi khối; kiểm tra magic ZDB4.0, giải nén XZ có kiểm tra integrity.
- Đọc TOC dạng header 18 byte, count BE ở offset 14, mỗi mục `[u32BE name_length][name][u32BE size]`. Chỉ chấp nhận tên số `.db` hoặc `group_` + số `.db`; kiểm tra không trùng tên, ranh giới TOC/XZ và tổng kích thước.
- XZ giải nén **130.355.200 byte**, TOC có **393** DB: **307 tên dạng cá nhân, 86 tên dạng nhóm**. Đây là loại tên tệp, chưa phải hội thoại đã ánh xạ.
- **393/393** DB qua SQLite `quick_check`, tổng **124.092 dòng ChatContent**. Không phải số tin mới đã nhập. Schema có `SenderId`, `CliMsgId`, `GlbMsgId`, `TimeStamp`, `MsgContent`, `RefCliMsgId`, `BinNet`, `E2EE` và các trường trạng thái. [Bằng chứng cấu trúc](inspection-2026-11-04.json).
- Không ghi DB ứng dụng, không phát thông báo/unread và không gửi tin chat. Chưa giải nghĩa nội dung, sender/self, reply/reaction hoặc media; **0 tin được nhập**.

## Những lỗi đã quan sát và xử lý

1. Nhánh PR thiếu bản sửa multi-cookie đã có trong runtime app: tách `Set-Cookie` theo dấu phẩy làm mất phiên sau quét QR. Runtime thử nghiệm áp dụng riêng `headers.getSetCookie()`; không sửa dependency sản phẩm.
2. Tải URL không có cookie thất bại. Theo luồng upstream, chỉ gửi cookie phiên đến **đúng host `trans-bin.zaloapp.com` và đúng URL đã nhận**, từ chối redirect. Dữ liệu nhận được qua kiểm tra kích thước/checksum.
3. Lượt probe nhận `transfer_error` ngay sau thông tin tệp; không gọi lượt đó thành công trọn vẹn. [Evidence probe](probe-2026-11-04.json) giữ lỗi này. Tải tiếp riêng bằng descriptor và cặp khóa đã bảo vệ thành công, không gửi yêu cầu điện thoại lần nữa. Chưa xác định nguyên nhân `transfer_error`; bản probe sau đã bổ sung ghi mã lỗi số đã lọc, chưa kiểm chứng lại live.
4. SQLite có header WAL ở cả 393 DB. Chỉ đổi cờ journal trong **bản sao RAM** để `deserialize` kiểm tra được; không sửa nguồn. `quick_check` không chứng minh có đủ các bản ghi WAL chưa checkpoint. Cần đánh giá riêng khi đối chiếu tính đầy đủ.

## Pin, dependency và license

- [PR #269](https://github.com/RFS-ADRENO/zca-js/pull/269): open, chưa merged khi kiểm tra; pin `29d01c4732391cf1b68a6630cd715199ef46348a`.
- [PR #370](https://github.com/RFS-ADRENO/zca-js/pull/370): open, chưa merged; head khảo sát `4eeceafad031ce4f594c4532e3363dbdf01450b0`. Chưa dùng `getrecentv2` trong sản phẩm.
- [Issue #129](https://github.com/RFS-ADRENO/zca-js/issues/129): khoảng thiếu cloud history vẫn được ghi nhận, không thay bằng kết quả đọc tệp.
- Source pin có MIT LICENSE. `prepare.mjs` giữ LICENSE trong runtime, transpile bằng TypeScript đã khóa của dự án, dùng dependency đã cài của zca-js 2.2.0; không chạy script cài đặt/build từ upstream. Runtime chỉ nằm trong `.g35/`, không đóng gói cùng app.
- Thuật toán đọc tệp tham khảo [bình luận và tài liệu tác giả](https://github.com/RFS-ADRENO/zca-js/pull/269#issuecomment-4368174622). Bộ đọc được viết riêng từ mô tả định dạng; không đưa mã/script hoặc dữ liệu ví dụ trong zip vào Git. Ghi nhận định dạng mới được kiểm chứng trên **một** bộ dữ liệu live.
- Python thử nghiệm tách trong `.g35/venv`, dependency khóa ở `scripts/g35/requirements.txt` (cryptography 46.0.3, cffi 2.1.1, pycparser 3.12). Không thêm dependency cho app desktop. Chưa phải rà giấy phép cho bản phân phối G6.

## Chạy lại trên Windows

```powershell
pnpm g35:prepare
python -m venv .g35/venv
.g35/venv/Scripts/python -m pip install -r scripts/g35/requirements.txt
pnpm g35:probe
pnpm g35:check
```

Chỉ chạy probe khi người dùng có điện thoại để xác nhận. QR mở bằng trang loopback của harness G0; sau đăng nhập, yêu cầu đồng bộ được gửi một lần khi listener có cipher key. Probe không chạy chung với listener Zalo desktop để tránh tranh chấp phiên. Không chạy lại probe chỉ để kiểm tra code.

Mỗi lượt giữ khóa và descriptor DPAPI dưới `.g35/runs/<run-id>/`; tệp tải được bảo vệ DPAPI trong staging của lượt đó. Có thể dùng `pnpm g35:download <run-id>` để thử lại tải từ descriptor còn hiệu lực, rồi `pnpm g35:inspect <run-id>` để kiểm tra trong RAM. Lệnh tải kiểm tra tài khoản phiên hiện tại khớp tài khoản tạo khóa. Không đọc dữ liệu Zalo PC chính chủ.

Probe hết hạn sau 5 phút, Ctrl+C để hủy. Tải tạm giới hạn 256 MiB/tệp; giải nén tối đa 512 MiB với bộ nhớ decoder 256 MiB. Đây là giới hạn vùng nghiên cứu, không phải quota kho media G3. Tệp tạm hiện **giữ lại để nghiên cứu**, không tự dọn; không gửi chúng vào Git/evidence. Chưa có UI quản lý vòng đời staging. Đầy đĩa/ghi kho lỗi không báo đã nhập.

## Cổng và bước tiếp theo

| Bước | Trạng thái |
|---|---|
| G3.5-1 pin/nghiên cứu | Có source pin, luồng và kiểm tra định dạng; cần thêm mẫu |
| G3.5-2 yêu cầu/xác nhận | Có tương tác điện thoại thật; chưa phủ từ chối/hết hạn/hủy và lỗi transfer |
| G3.5-3 tải/đọc | Tải, giải mã, XZ/TOC/schema/count đạt trên một bộ live; chưa giải nghĩa nội dung |
| G3.5-4 ánh xạ | Chưa đạt: short ID điện thoại khác ID connector; không ghép theo tên |
| G3.5-5 importer/UI | Chưa bắt đầu; chờ ánh xạ chắc chắn trước khi ghi SQLite |
| G3.5-6 nghiệm thu | Chưa đạt; fixture không thay kiểm chứng sản phẩm |

Tiếp theo: giữ một nguồn dữ liệu gốc, lấy mẫu đối chiếu server/listener theo `GlbMsgId`/`CliMsgId`/thời gian, đánh giá xung đột và sender độc lập. Chỉ ghi ánh xạ khi có bằng chứng duy nhất, cách ly phần mơ hồ. Sau đó giải nghĩa `MsgContent`/`BinNet`, lập preview và xây importer Rust có transaction/checkpoint/dedup, không tăng unread/đổi thứ tự inbox vì tin cũ. Không hạ tiêu chí để nhập nhanh 124.092 dòng.

Kiểm thử mới: 4 Node tests (URL/cookie, kích thước/checksum, hủy/lỗi staging) và 3 Python tests (TOC/SQLite tổng hợp, lỗi XZ/TOC, RSA/AES qua nhiều chunk và sai khóa). Kết quả live và kiểm thử tự động được ghi riêng.

Kiểm tra chốt: `pnpm g35:check` và `pnpm check` đều qua; lint/build ứng dụng, 51 UI + 12 G0 + 13 G2 + 13 G3 Node, 4 Node G3.5 + 3 Python G3.5. `git diff --check` qua. Không đổi mã ứng dụng/Rust/Go, chưa chạy lại native/Rust/Go ở lượt này. [Checkpoint](checkpoint-2026-11-04.json).
