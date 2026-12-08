# Hướng dẫn phát hành Hinbox miễn phí

Lộ trình đề xuất là beta Windows x64 có cả Zalo và Messenger, thử với 3–5 người trước khi mở tải công khai. Hướng dẫn này giả định bạn muốn đánh giá phương án mã nguồn mở cho bản đầy đủ. Việc chọn giấy phép cho mã Hinbox thuộc về người có quyền cấp phép. `v0.1.0-beta.1` là tên minh họa.

## 1. Chốt quyền phân phối trước khi chia sẻ

- [ ] **Mã Hinbox.** Xác định ai có quyền cấp phép mã dự án và các phần đóng góp. Chốt giấy phép cho phần mã thuộc quyền của dự án sau khi rà tính tương thích với AGPL. Nếu muốn giữ mã Hinbox đóng, chốt phạm vi nghĩa vụ hoặc có ngoại lệ phù hợp trước khi phân phối bản chứa Messenger. Repo công khai tự nó không cấp giấy phép. [Ghi nhận trong dự án](G0.md#nguồn-được-khóa) · [GitHub về giấy phép repo](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)
- [ ] **Connector Messenger.** Xác định phạm vi mã thuộc AGPL trong bản phân phối. Go sidecar liên kết với `mautrix-meta`, và quy trình dựng dùng overlay thay đổi trường biệt danh. Chuẩn bị mã nguồn tương ứng với binary, gồm đúng mã upstream và thay đổi cần để tái dựng, script build, cấu hình và thông báo bản quyền cần giữ. Cung cấp quyền truy cập mã nguồn theo mục 6 của AGPL ngay khi chuyển bản cho người thử. Nếu còn vướng quyền cấp phép, thu hẹp phạm vi beta về các connector đã được rà soát hoặc dùng dữ liệu mẫu. [Pin upstream](../research/upstream-lock.json) · [Script dựng Messenger](../scripts/g2/messenger-build.ps1) · [AGPL, mục 1 và 4–6](https://spdx.org/licenses/AGPL-3.0-or-later.html)
- [ ] **Tài nguyên và phụ thuộc.** Lập bảng kê tên, phiên bản hoặc commit, giấy phép, nơi lấy và thông báo cần giữ cho những gì thực sự nằm trong gói. Bao gồm Node.js, Python và các gói đi kèm, phụ thuộc Go/Rust/JavaScript, font, biểu tượng và ảnh. Dùng emoji hệ thống cho beta nếu chưa xác nhận quyền phân phối ảnh Apple. Kiểm tra bản build để bảo đảm sprite Apple đã được loại khỏi gói. [Emoji hiện tại của Hinbox](EMOJI.md) · [Ghi chú bản quyền của bộ emoji](https://github.com/iamcal/emoji-data#license)
- [ ] **Điều khoản nền tảng.** Rà việc đăng nhập, đọc lịch sử và thao tác tự động của từng connector theo điều khoản hiện hành của Zalo và Meta. Giấy phép mã nguồn và quyền sử dụng dịch vụ là hai việc riêng. Ghi lại luồng nào đã xác nhận được quyền sử dụng, rồi giới hạn phạm vi phát hành theo kết quả. [Điều khoản Zalo](https://zalo.me/policy/thongbaoxulydulieu/) · [Meta về truy cập tự động](https://about.fb.com/news/2021/04/how-we-combat-scraping/)

Đầu ra của bước này là giấy phép đã chốt cho mã Hinbox, `THIRD-PARTY-NOTICES.txt` hoặc thư mục giấy phép tương đương, và cách cung cấp mã nguồn của đúng bản phát hành. Cùng một bộ tài liệu đi kèm bản thử theo lời mời và bản tải công khai.

## 2. Chuẩn bị phiên bản để dựng

1. Chọn phạm vi beta và ghi giới hạn vào release notes. Chỉ mô tả những luồng đã thử trên gói đóng phiên bản. Dùng [hồ sơ nghiệm thu G4](G4.md) và [sổ lỗi](BUG-REPORTS.md) để nhận diện việc còn mở. Phần lịch sử Zalo phụ thuộc dữ liệu Zalo cung cấp. Lịch sử Messenger mã hóa có thể yêu cầu khôi phục bằng PIN.
2. Đồng bộ phiên bản ứng dụng trong `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` và lockfile bị ảnh hưởng. Giữ định danh desktop nếu bản dùng thử cần nâng cấp hồ sơ Hinbox hiện có. Kiểm tra nâng cấp trên bản sao trước khi dùng với dữ liệu hằng ngày.
3. Commit mã, lockfile, giấy phép và công cụ đóng gói. Dựng từ checkout sạch của commit đó. Pin và ghi phiên bản công cụ dựng cùng commit. Các mã nguồn upstream có thay đổi hoặc được lấy ngoài repo cần được ghi rõ cách tái dựng và đưa vào bản mã nguồn tương ứng khi giấy phép yêu cầu.

## 3. Dựng ZIP portable cho Windows x64

Trên máy dựng có Node.js, pnpm, Rust MSVC và bộ công cụ Windows cho Tauri, chạy các lệnh hiện có từ thư mục gốc repo. Script G0 chuẩn bị các checkout upstream đã ghim và Go. Script G3.5 dựng runtime Zalo phục vụ đồng bộ từ điện thoại. [Script chuẩn bị G0](../scripts/g0/setup.ps1) · [Script chuẩn bị G3.5](../scripts/g35/prepare.mjs) · [Tài liệu đóng gói Windows của Tauri](https://v2.tauri.app/distribute/windows-installer/)

```powershell
powershell -File scripts/g0/setup.ps1
pnpm g35:prepare
pnpm check
pnpm g2:messenger
node --test tests/g35/*.test.mjs
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
pnpm exec tauri build --no-bundle
```

Chạy thêm bộ Rust và bộ Python G3.5 trên máy dựng. Môi trường Python dưới đây dùng để chạy kiểm thử. Bản ZIP cần tự mang theo Python nhúng riêng. Nếu gặp lỗi Windows thiếu manifest Common Controls ở executable kiểm thử Rust, ghi rõ cách chạy harness và kết quả như lần đã ghi trong hồ sơ G4.10. [Bằng chứng kiểm thử trước đây](G4.md#g410--lượt-kiểm-tra-kỹ-thuật-ngày-08122026)

```powershell
py -3.12 -m venv .g35/venv
& .g35/venv/Scripts/python.exe -m pip install -r scripts/g35/requirements.txt
& .g35/venv/Scripts/python.exe -m unittest discover -s tests/g35 -p 'test_*.py'
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

Lệnh Tauri hiện chỉ tạo executable. Repo chưa có lệnh duy nhất tái tạo ZIP đã dùng trên máy phát triển. Trước beta, đưa bước ghép tài nguyên vào script được commit và chạy script đó từ checkout sạch. Gói dùng layout sau nếu giữ đường dẫn runtime hiện tại. [Đường dẫn connector](../src-tauri/src/lib.rs) · [Đường dẫn bộ đọc Zalo](../src-tauri/src/mobile_sync.rs)

```text
Hinbox-0.1.0-beta.1-windows-x64/
  Hinbox.exe
  LICENSE
  THIRD-PARTY-NOTICES.txt
  DOC-TRUOC-KHI-MO.txt
  _up_/
    node.exe
    node_modules/
    connectors/
      zalo/
      messenger/
      messenger-probe/bin/messenger-g2.exe
      protocol/
    scripts/g0/private.mjs
    scripts/g35/
    .g35/upstream/runtime/
    python/
```

- Dùng executable release (`src-tauri/target/release/unified-inbox.exe`) làm `Hinbox.exe`. Đưa phiên bản Node, dependency runtime của hai worker và binary Messenger từ chính lượt dựng vào `_up_`. Dùng dependency đã khóa và các tệp thật. Kiểm tra junction hoặc symlink trỏ ra ngoài gói, nhất là junction do package manager tạo.
- Nếu beta có đồng bộ Zalo từ điện thoại, kèm runtime G3.5 và các script đọc cần thiết. Kèm Python nhúng cùng dependency đã ghim theo [requirements G3.5](../scripts/g35/requirements.txt), rồi kiểm tra Python nhúng import được các module trong gói. Mở gói từ thư mục ngoài repo để phát hiện phụ thuộc tình cờ vào môi trường phát triển.
- Tạo ZIP từ danh sách tài nguyên phát hành. Loại hồ sơ ứng dụng, phiên DPAPI, SQLite, `.env`, khóa ký, thư mục chạy đồng bộ Zalo, tệp log và ảnh có tin nhắn thật. Kiểm tra danh sách file bên trong ZIP và tính SHA-256 cho cả ZIP binary và gói mã nguồn. Nếu sau này chuyển sang installer, khai báo tài nguyên Tauri và thử installer riêng. [Tauri Windows installer](https://v2.tauri.app/distribute/windows-installer/)

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath 'release/Hinbox-0.1.0-beta.1-windows-x64.zip', 'release/Hinbox-0.1.0-beta.1-source.zip' |
  ForEach-Object { '{0}  {1}' -f $_.Hash.ToLowerInvariant(), (Split-Path -Leaf $_.Path) } |
  Set-Content -Encoding ascii -LiteralPath 'release/SHA256SUMS.txt'
```

## 4. Nghiệm thu trên máy Windows sạch

- [ ] Giải nén gói trên máy hoặc hồ sơ Windows khác có WebView2 và mở `Hinbox.exe`. Xác nhận đường dẫn có dấu hoặc khoảng trắng vẫn chạy và app dùng các runtime trong ZIP. Xem Windows có cảnh báo hoặc chặn bản chưa ký trên cấu hình cần hỗ trợ. Nếu có, xác định cách phát hành đã ký hoặc giới hạn môi trường beta. [Tauri về ký mã Windows](https://v2.tauri.app/distribute/sign/windows/)
- [ ] Trên tài khoản thử được chỉ định, đăng nhập từng nền tảng, gửi và nhận tin văn bản cùng một tệp, mở lại app và thử kết nối lại sau gián đoạn. Thử riêng đồng bộ Zalo có xác nhận trên điện thoại và khôi phục Messenger bằng PIN khi cần.
- [ ] Thử nâng cấp trên bản sao hồ sơ cũ và kiểm tra hội thoại, lịch sử, bản nháp, phiên và dữ liệu riêng giữa tài khoản. Lặp lại ca lỗi chuyển nhóm trong sổ lỗi và ghi kết quả hoặc giới hạn được công bố.
- [ ] Cập nhật ghi chú cho người thử. Nêu phiên bản, Windows đã kiểm tra, cách mở app, dữ liệu lưu ở đâu, tính năng đang hỗ trợ, giới hạn đã biết và kênh báo lỗi. Yêu cầu che thông tin cá nhân khỏi ảnh minh họa và chỉ gửi dữ liệu cần để tái hiện.

## 5. Mời nhóm beta và gom phản hồi

Chia sẻ gói đã qua các bước trên cho 3–5 người qua kênh mời riêng, kèm đường dẫn đến mã nguồn tương ứng. Mỗi người dùng tài khoản của mình. Đề nghị họ ghi phiên bản Hinbox, phiên bản Windows, nền tảng, các bước tái hiện và kết quả mong đợi. Gom các báo cáo vào [sổ lỗi](BUG-REPORTS.md) và ưu tiên trước các lỗi mất dữ liệu, đăng nhập, đồng bộ hoặc gửi tin. Gắn phiên bản mới cho mỗi đợt sửa để đối chiếu phản hồi với đúng binary.

## 6. Đăng GitHub Release khi sẵn sàng

Sau khi chốt quyền chia sẻ mã và kiểm chứng ZIP, tạo tag từ chính commit đã dựng. Repo Hinbox công khai sẽ cho phép người dùng truy cập tag đã đẩy lên. Bản nháp release dùng để kiểm tra nội dung và tệp tải trước khi công bố. Mã nguồn tự động của GitHub chỉ chụp nội dung trong tag, vì vậy hãy đính kèm gói mã nguồn tương ứng nếu cần thêm upstream, bản sửa hoặc script nằm ngoài snapshot đó. [Quản lý GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository) · [GitHub CLI](https://cli.github.com/manual/gh_release_create)

Ví dụ PowerShell dưới đây giả định đang đứng đúng commit đã dựng, `origin` trỏ tới repo phát hành và bốn tệp trong `release/` đã sẵn sàng.

```powershell
$tag = 'v0.1.0-beta.1'
git status --porcelain
git rev-parse HEAD
# Đối chiếu commit với bản dựng và dừng nếu checkout còn thay đổi.
git tag -a $tag -m 'Hinbox 0.1.0 Beta 1'
git push origin "refs/tags/$tag"

gh release create $tag `
  'release/Hinbox-0.1.0-beta.1-windows-x64.zip' `
  'release/Hinbox-0.1.0-beta.1-source.zip' `
  'release/SHA256SUMS.txt' `
  --notes-file 'release/RELEASE-NOTES.md' `
  --title 'Hinbox 0.1.0 Beta 1' --verify-tag --draft --prerelease
```

Kiểm tra bản nháp trên GitHub, gồm đúng tag, tên tệp, mã nguồn, checksum và hướng dẫn báo lỗi. Sau khi công bố, mở trang bằng phiên chưa đăng nhập, tải ZIP rồi so SHA-256 với giá trị công bố. Nếu phát hiện lỗi nghiêm trọng sau phát hành, ghi cảnh báo trên trang release, dừng phát bản lỗi nếu cần và phát bản sửa với tag mới.
