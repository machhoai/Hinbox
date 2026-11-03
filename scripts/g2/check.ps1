$ErrorActionPreference = 'Stop'
Set-Location (Resolve-Path (Join-Path $PSScriptRoot '../..'))
function Invoke-G2Check([scriptblock]$Step) {
    & $Step
    if ($LASTEXITCODE -ne 0) { throw "G2 check failed (exit $LASTEXITCODE)" }
}
Invoke-G2Check { pnpm format:check }
Invoke-G2Check { pnpm lint }
Invoke-G2Check { pnpm build }
Invoke-G2Check { pnpm test:ui }
Invoke-G2Check { pnpm test:g2 }
Invoke-G2Check { pnpm test }
Invoke-G2Check { cargo fmt --manifest-path src-tauri/Cargo.toml --check }
Invoke-G2Check { cargo test --locked --manifest-path src-tauri/Cargo.toml --lib }
Invoke-G2Check { cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings }
Invoke-G2Check { powershell -ExecutionPolicy Bypass -File scripts/g2/messenger-build.ps1 }
Write-Output 'G2 offline checks passed. Live provider acceptance is recorded separately in docs/G2.md.'
