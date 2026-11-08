# Hinbox Logo Kit v1.0

Bộ logo hoàn chỉnh dựa trên **round-06** đã được người dùng chọn: chữ h thường nghiêng, nét nối mỏng, đuôi chat bên phải. Màu chính indigo. Các thử nghiệm teal/coral được giữ trong các vòng thiết kế trước, không nằm trong bộ màu bàn giao chính.

## Bắt đầu

- Xem `guide/index.html` hoặc `guide/Hinbox-Brand-Guide.pdf` để xem logo và hướng dẫn.
- Logo mặc định: `svg/hinbox-horizontal-primary.svg`.
- Icon ứng dụng: `svg/hinbox-app-gradient.svg`.
- Logo tối giản: `svg/hinbox-mark-primary.svg`.
- Dùng SVG cho thiết kế và in; PNG cho tài liệu hoặc nơi không nhận SVG.

## Các file

| Thư mục | Nội dung |
|---|---|
| `svg/` | Logo ngang, dọc, biểu tượng, wordmark; primary, reverse, indigo, black, white; tagline tùy chọn; icon gradient/solid/dark/square/maskable |
| `png/` | PNG nền trong suốt theo SVG; mark và app icon rộng 512/1024 px, logo rộng 1200/2400 px |
| `icons/` | PNG 16, 20, 24, 32, 40, 48, 64, 96, 128, 180, 192, 256, 384, 512, 1024 px; Windows ICO đa kích thước; macOS ICNS |
| `web/` | Favicon SVG/ICO, Apple Touch 180 px, PWA 192/512 px, maskable icon, web manifest và ví dụ HTML |
| `fonts/` | Manrope WOFF2 (Latin, Latin Extended, Vietnamese) và giấy phép SIL OFL |
| `guide/` | Hướng dẫn HTML/PDF và ảnh tổng quan |
| `source/` | Hình học gốc, script tạo SVG, script xuất PNG/PDF và kiểm tra/đóng gói |

## Quy tắc

- Biểu tượng giữ đúng path và phép nghiêng của round-06. Không đổi tỷ lệ hoặc độ nghiêng.
- Wordmark chuẩn hóa bằng **Manrope 650**, tracking -25 đơn vị font. Mọi wordmark trong SVG đã chuyển thành path, không cần cài font.
- Primary: biểu tượng `#5260EB`, chữ `#222642`. Reverse: biểu tượng `#B3BAFF`, chữ trắng. Có bản hoàn toàn đen, trắng và indigo.
- Gradient `#5866ED` → `#4049D9` chỉ dùng cho nền app icon.
- Khoảng trống ngoài khung SVG: tối thiểu bằng chiều cao biểu tượng trong bố cục logo. Tránh đặt sát chữ hoặc hình khác.
- Logo ngang: từ 160 px/35 mm; mark từ 24 px. File 16–20 px dành cho favicon/tray, nét nối sẽ mảnh hơn khi hiển thị.
- Logo trắng và reverse cần nền tối. PNG logo có nền trong suốt; app icon có nền màu.
- Slogan tiếng Anh trong thư mục là **biến thể tùy chọn**, không phải phần bắt buộc của logo.
- SVG/PNG dùng sRGB. File logo vector có thể đưa vào phần mềm dàn trang và xuất PDF/CMYK theo profile của nhà in.

## Icon theo nền tảng

- `hinbox.ico`: 16, 20, 24, 32, 40, 48, 64, 128, 256 px, thiết kế nền bo góc.
- `hinbox.icns`: từ tile vuông 1024 px để bề mặt hệ thống quyết định mask.
- Apple Touch: nền vuông đục; PWA có tile thông thường và bản maskable với nội dung nằm trong vùng an toàn hình tròn trung tâm.
- Các file trong `web/` là ví dụ tích hợp; điều chỉnh URL, start_url và scope cho dự án thực tế.

## Tạo lại bộ file

Các script không sửa cấu hình ứng dụng hoặc thư mục icon đang dùng. Python cần `fonttools`, `brotli`, `pillow` và `pymupdf`; Node dùng `playwright-core` trong repo và Microsoft Edge cài trên máy.

```powershell
python -m pip install fonttools brotli pillow pymupdf
python designs/hinbox-logo/brand-kit/source/build.py
node designs/hinbox-logo/brand-kit/source/export.mjs
python designs/hinbox-logo/brand-kit/source/finalize.py
```

Nguồn font khi tạo lại nằm trong `node_modules/@fontsource-variable/manrope`; chạy cài dependency dự án trước. Bộ file bàn giao dùng độc lập, không cần chạy script hoặc truy cập mạng. `SHA256SUMS.txt` xác minh nội dung của toàn bộ kit; `source/validation.json` ghi kết quả kiểm tra xuất file.

Chưa thay icon trong ứng dụng, chưa tạo commit hoặc push cho bộ logo này.
