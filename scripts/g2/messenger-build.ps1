$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$goBinary = Join-Path $projectRoot '.tools/go/bin/go.exe'
if (-not (Test-Path -LiteralPath $goBinary)) { throw 'Run scripts/g0/setup.ps1 to install the pinned Go toolchain and upstream source first.' }
$pins = Get-Content (Join-Path $projectRoot 'research/upstream-lock.json') -Raw | ConvertFrom-Json
$actual = & git -C (Join-Path $projectRoot 'research/upstream/mautrix-meta') rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $actual -ne $pins.repositories.'mautrix-meta'.commit) { throw 'Messenger upstream pin mismatch' }
Push-Location (Join-Path $projectRoot 'connectors/messenger-probe')
try {
 & $goBinary test -mod=readonly ./...
 if ($LASTEXITCODE -ne 0) { throw 'Messenger tests failed' }
 & $goBinary build -mod=readonly -o bin/messenger-g2.exe .
 if ($LASTEXITCODE -ne 0) { throw 'Messenger G2 build failed' }
} finally { Pop-Location }
