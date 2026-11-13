$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$goBinary = Join-Path $projectRoot '.tools/go/bin/go.exe'
if (-not (Test-Path -LiteralPath $goBinary)) { throw 'Run scripts/g0/setup.ps1 to install the pinned Go toolchain and upstream source first.' }
$pins = Get-Content (Join-Path $projectRoot 'research/upstream-lock.json') -Raw | ConvertFrom-Json
$actual = & git -C (Join-Path $projectRoot 'research/upstream/mautrix-meta') rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $actual -ne $pins.repositories.'mautrix-meta'.commit) { throw 'Messenger upstream pin mismatch' }
Push-Location (Join-Path $projectRoot 'connectors/messenger-probe')
$overlayDir = Join-Path ([IO.Path]::GetTempPath()) ('hinbox-messenger-' + [guid]::NewGuid().ToString('N'))
try {
 # Preserve the distinction between an absent nickname and an explicit empty string.
 New-Item -ItemType Directory -Path $overlayDir | Out-Null
 $threadSource = Join-Path $projectRoot 'research/upstream/mautrix-meta/pkg/messagix/table/threads.go'
 $threadOverride = Join-Path $overlayDir 'threads.go'
 $source = [IO.File]::ReadAllText($threadSource)
 $pattern = '(?m)^(\s*Nickname\s+)string(\s+`index:"5")'
 if ([regex]::Matches($source, $pattern).Count -ne 1) { throw 'Pinned participant nickname field changed' }
 [IO.File]::WriteAllText($threadOverride, [regex]::Replace($source, $pattern, '$1*string$2'))
 $overlay = Join-Path $overlayDir 'overlay.json'
 $replacements = @{ Replace = @{} }
 $replacements.Replace[$threadSource] = $threadOverride
 [IO.File]::WriteAllText($overlay, ($replacements | ConvertTo-Json -Compress))
 & $goBinary test -mod=readonly "-overlay=$overlay" ./...
 if ($LASTEXITCODE -ne 0) { throw 'Messenger tests failed' }
 $buildTarget = Join-Path (Get-Location) 'bin/messenger-g2.exe'
 $stagingTarget = Join-Path (Get-Location) ('bin/messenger-g2-check-' + [guid]::NewGuid().ToString('N') + '.exe')
 try {
  & $goBinary build -mod=readonly "-overlay=$overlay" -o $stagingTarget .
  if ($LASTEXITCODE -ne 0) { throw 'Messenger G2 build failed' }
  function Get-BinaryHash([string]$BinaryPath) {
   $stream = [IO.File]::OpenRead($BinaryPath)
   $hasher = [Security.Cryptography.SHA256]::Create()
   try { return [BitConverter]::ToString($hasher.ComputeHash($stream)) }
   finally { $stream.Dispose(); $hasher.Dispose() }
  }
  $sameBuild = (Test-Path -LiteralPath $buildTarget) -and ((Get-BinaryHash $buildTarget) -eq (Get-BinaryHash $stagingTarget))
  if ($sameBuild) { Write-Output 'Messenger build verified; running binary is already current.' }
  else {
   try { Move-Item -LiteralPath $stagingTarget -Destination $buildTarget -Force }
   catch { throw 'Messenger binary is in use. Disconnect Messenger in the app, then run pnpm g2:messenger again.' }
  }
 } finally {
  if (Test-Path -LiteralPath $stagingTarget) { Remove-Item -LiteralPath $stagingTarget }
 }
} finally {
 if (Test-Path -LiteralPath $overlayDir) {
  foreach ($overlayFile in @('threads.go', 'overlay.json')) {
   $file = Join-Path $overlayDir $overlayFile
   if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
  }
  [IO.Directory]::Delete($overlayDir)
 }
 Pop-Location
}
