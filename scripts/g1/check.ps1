$ErrorActionPreference = 'Stop'
Set-Location (Resolve-Path (Join-Path $PSScriptRoot '../..'))
function Invoke-Check([scriptblock]$Step) {
    & $Step
    if ($LASTEXITCODE -ne 0) { throw "G1 check failed (exit $LASTEXITCODE)" }
}
Invoke-Check { pnpm format:check }
Invoke-Check { pnpm lint }
Invoke-Check { pnpm build }
Invoke-Check { pnpm test:ui }
Invoke-Check { pnpm test }
Invoke-Check { cargo fmt --manifest-path src-tauri/Cargo.toml --check }
Invoke-Check { cargo test --locked --manifest-path src-tauri/Cargo.toml --lib }
Invoke-Check { cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings }
Write-Output 'G1 automated checks passed. Native UI acceptance is recorded separately in docs/G1.md.'
