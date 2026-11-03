$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'UnifiedInbox G0 - Messenger secure storage PIN'
Add-Type -AssemblyName System.Security
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
Write-Host 'Enter your 6-digit Messenger secure storage PIN. It will not be displayed or sent into the chat.'
Write-Host 'Close this window to cancel. This does not change your PIN.'
$securePin = Read-Host 'Messenger secure storage PIN' -AsSecureString
$pinPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePin)
try {
    $pinText = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pinPointer)
    if ($pinText -notmatch '^\d{6}$') { throw 'Expected exactly 6 digits; no request has been sent.' }
    $payload = @{ pin = $pinText } | ConvertTo-Json -Compress
    $protected = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($payload), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    $destination = Join-Path $projectRoot '.g0/messenger-pin.dpapi'
    [IO.File]::WriteAllText($destination, [Convert]::ToBase64String($protected))
    Write-Host 'PIN is protected locally. The probe will consume it once and delete this temporary encrypted file.'
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pinPointer)
    $pinText = $null
    $payload = $null
    $securePin.Dispose()
}
