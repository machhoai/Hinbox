$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
Set-Location -LiteralPath $projectRoot
$pins = Get-Content -LiteralPath research/upstream-lock.json -Raw | ConvertFrom-Json
foreach ($repository in $pins.repositories.PSObject.Properties) {
    $repositoryPath = Join-Path $projectRoot "research/upstream/$($repository.Name)"
    if (-not (Test-Path -LiteralPath $repositoryPath)) {
        & git clone --no-checkout $repository.Value.url $repositoryPath
        if ($LASTEXITCODE -ne 0) { throw "Clone failed: $($repository.Name)" }
        & git -C $repositoryPath checkout --detach $repository.Value.commit
        if ($LASTEXITCODE -ne 0) { throw "Checkout failed: $($repository.Name)" }
    }
    $actualCommit = & git -C $repositoryPath rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $actualCommit -ne $repository.Value.commit) {
        throw "Upstream pin mismatch: $($repository.Name). Existing checkout has not been changed."
    }
}
& pnpm install --frozen-lockfile --ignore-scripts
if ($LASTEXITCODE -ne 0) { throw 'Node dependency installation failed' }
$goBinary = Join-Path $projectRoot '.tools/go/bin/go.exe'
if (-not (Test-Path -LiteralPath $goBinary)) {
    New-Item -ItemType Directory -Force -Path .tools | Out-Null
    $archivePath = Join-Path $projectRoot '.tools/go1.27.3.windows-amd64.zip'
    Invoke-WebRequest -Uri 'https://go.dev/dl/go1.27.3.windows-amd64.zip' -OutFile $archivePath
    $actualHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $pins.toolchain.goWindowsArchiveSha256) { throw 'Go archive checksum mismatch' }
    Expand-Archive -LiteralPath $archivePath -DestinationPath .tools
}
if ((& $goBinary version) -notmatch 'go1\.27\.3 windows/amd64') { throw 'Unexpected Go toolchain' }
Push-Location -LiteralPath connectors/messenger-probe
try {
    & $goBinary mod verify
    if ($LASTEXITCODE -ne 0) { throw 'Go module verification failed' }
    & $goBinary build -mod=readonly -o bin/messenger-e2ee-probe.exe .
    if ($LASTEXITCODE -ne 0) { throw 'Messenger probe build failed' }
} finally { Pop-Location }
& pnpm test
if ($LASTEXITCODE -ne 0) { throw 'G0 privacy checks failed' }
& pnpm g0:doctor
if ($LASTEXITCODE -ne 0) { throw 'G0 environment check failed' }
