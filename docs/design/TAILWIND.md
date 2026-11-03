# Tailwind CSS trong UnifiedInbox

Tailwind CSS 4.3.3 và @tailwindcss/vite 4.3.3 tích hợp trực tiếp với Vite, không dùng CDN. Utility đặt trực tiếp trong App.tsx và src/components/*.tsx. Không ghép tên utility từ nhiều chuỗi động; mỗi utility phải có tên đầy đủ trong source.

src/styles.css giữ entry Tailwind, font Manrope cục bộ, source/variant và base reset bằng @apply. src/generated/design-tokens.css được sinh từ design system; đổi màu ở designs/unified-inbox-glass/project/tokens.json rồi chạy pnpm design:sync. Theme dùng data-theme và giữ lựa chọn trên máy.

Giao diện tham chiếu mới đã thay thế ui/classes.ts và ui/styles.ts bằng utilities trực tiếp. Các script migrate-tailwind.mjs, verify-tailwind.mjs và báo cáo tailwind-verification.json là lịch sử chuyển đổi giao diện cũ, không dùng lại để xác nhận hình thức giao diện mới.

pnpm design:bundle build sáu component React thật và CSS qua cùng pipeline Tailwind; font được đóng gói trong artifact. pnpm design:check kiểm tra cấu trúc và pnpm design:open mở trình xem.

Kiểm tra hiện tại gồm UI/contract tests, typecheck, lint, build desktop, đối chiếu ảnh ở hai theme và cửa sổ 960–1440 px. Chi tiết thay đổi ở CHAT-REFERENCE.md. Kiểm tra UI không phải bằng chứng kết nối Messenger/Zalo.
