# Package only named project files. Never archive an existing workspace, a
# memory database, saved credentials or the developer's node_modules tree.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if ((node -p process.platform) -ne 'win32' -or (node -p process.arch) -ne 'x64') {
    throw 'Build the Windows x64 release on a Windows x64 machine.'
}
$version = (Get-Content -Raw -LiteralPath package.json | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid release version.' }
$dist = (Resolve-Path -LiteralPath 'dist').Path
if ((Get-Item -LiteralPath $dist).Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'The build directory must be a regular local folder.'
}
$name = "Velsa-$version-win-x64"
$archive = Join-Path $dist "$name.zip"
$stage = Join-Path $dist ("package-" + [guid]::NewGuid().ToString('N'))
$root = Join-Path $stage $name
$cache = Join-Path $PSScriptRoot '.npm-cache'

function Copy-ReleaseFile([string]$RelativePath) {
    $source = Get-Item -LiteralPath (Join-Path $PSScriptRoot $RelativePath)
    if ($source.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Link in release input $RelativePath" }
    $to = Join-Path $root $RelativePath
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($to)) | Out-Null
    Copy-Item -LiteralPath $source.FullName -Destination $to
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Directory]::CreateDirectory((Join-Path $root 'workspace')) | Out-Null
try {
    $files = @(
        'package.json','package-lock.json','velsa.cmd','README.md','START-HERE.txt',
        'dist/workspace-reader.exe','src/workspace/WorkspaceReader.cs','src/workspace/WorkspaceEdits.cs',
        'build-workspace.mjs','tsconfig.json','eslint.config.js','pack-release.ps1',
        'tests/WorkspaceFaults.cs','tests/bench.ts','tests/release-stage.ts'
    )
    foreach ($file in $files) { Copy-ReleaseFile $file }
    $modules = @(
        'cli','demo','core/diagnose','core/identity','core/intents','core/key-store','core/live-chat',
        'core/response','core/speech','memory/learning','memory/memory','memory/store','memory/vault',
        'providers/chatgpt','providers/chatgpt-auth','providers/chatgpt-session','providers/openrouter',
        'terminal/demo-request','terminal/keys','terminal/layout','terminal/orb','terminal/session',
        'terminal/sixel','terminal/text','terminal/writer','workspace/daily-plan','workspace/diff',
        'workspace/edits','workspace/focus','workspace/tools','workspace/writing'
    )
    foreach ($module in $modules) {
        Copy-ReleaseFile "src/$module.ts"
        Copy-ReleaseFile "dist/src/$module.js"
    }
    foreach ($test in 'chatgpt','communication','editor','edits','guided','live-terminal','memory','openrouter','release','terminal','workspace') {
        Copy-ReleaseFile "tests/$test.test.ts"
    }
    Push-Location -LiteralPath $root
    try {
        npm.cmd ci --omit=dev --offline --ignore-scripts --cache "$cache" --no-audit --no-fund --no-update-notifier
        if ($LASTEXITCODE -ne 0) { throw 'Install the locked packages with npm.cmd ci before packaging.' }
        if (!(Test-Path -LiteralPath 'node_modules/@napi-rs/keyring-win32-x64-msvc')) {
            throw 'Missing native Windows keyring bindings.'
        }
        node -e "if (typeof require('@napi-rs/keyring').Entry !== 'function') process.exit(1)"
        if ($LASTEXITCODE -ne 0) { throw 'Keyring bindings could not load.' }
    } finally { Pop-Location }

    $packed = Join-Path $stage "$name.zip"
    [IO.Compression.ZipFile]::CreateFromDirectory($root,$packed,[IO.Compression.CompressionLevel]::Optimal,$true)
    $verify = Join-Path $stage 'unpacked'
    [IO.Compression.ZipFile]::ExtractToDirectory($packed,$verify)
    $copy = Join-Path $verify $name
    if (!(Test-Path -LiteralPath (Join-Path $copy 'workspace') -PathType Container) -or
        (Get-ChildItem -LiteralPath (Join-Path $copy 'workspace') -Force) -or
        (Test-Path -LiteralPath (Join-Path $copy '.velsa'))) { throw 'Expected a clean release folder.' }
    & (Join-Path $copy 'velsa.cmd') --doctor
    if ($LASTEXITCODE -ne 0) { throw 'The unpacked application did not pass diagnostics.' }
    if (Test-Path -LiteralPath $archive) {
        if ((Get-Item -LiteralPath $archive).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid archive destination.' }
        [IO.File]::Replace($packed,$archive,(Join-Path $stage 'previous.zip'))
    } else { [IO.File]::Move($packed,$archive) }
    Write-Output "Verified $archive"
    $sha = [Security.Cryptography.SHA256]::Create()
    $inputStream = [IO.File]::OpenRead($archive)
    try {
        $hash = [BitConverter]::ToString($sha.ComputeHash($inputStream)).Replace('-', '').ToLowerInvariant()
        Write-Output "SHA256 $hash"
    } finally {
        $inputStream.Dispose()
        $sha.Dispose()
    }
} finally {
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ([IO.Path]::GetDirectoryName($resolved) -eq $dist -and [IO.Path]::GetFileName($resolved) -match '^package-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
