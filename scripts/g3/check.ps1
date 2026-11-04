$ErrorActionPreference = 'Stop'
Set-Location (Resolve-Path (Join-Path $PSScriptRoot '../..'))
& powershell -ExecutionPolicy Bypass -File scripts/g2/check.ps1
if ($LASTEXITCODE -ne 0) { throw 'G2 regression check failed' }
pnpm test:g3
if ($LASTEXITCODE -ne 0) { throw 'G3 media/operation checks failed' }
Write-Output 'G3 offline checks passed. Live acceptance and capability gaps are recorded separately in docs/G3.md.'
