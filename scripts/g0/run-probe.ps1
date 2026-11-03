param([ValidateSet('zalo', 'messenger')][string]$Platform = 'zalo')
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
Set-Location -LiteralPath $projectRoot
$Host.UI.RawUI.WindowTitle = "UnifiedInbox G0 - $Platform"
& node (Join-Path $PSScriptRoot "$Platform.mjs")
Write-Host "Probe stopped. Exit code: $LASTEXITCODE"
Read-Host 'Press Enter to close'
