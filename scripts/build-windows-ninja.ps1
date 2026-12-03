param(
    [string]$QtRoot = 'C:\Qt\6.12.0\msvc2022_64',
    [string]$OpenSslRoot = 'C:\Program Files\OpenSSL-Win64',
    [string]$BuildDirectory = 'build-win-ninja',
    [string]$DeployDirectory = 'release-win',
    [int]$ParallelJobs = 4
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$BuildPath = Join-Path $RepoRoot $BuildDirectory
$DeployPath = Join-Path $RepoRoot $DeployDirectory
$QtRoot = (Resolve-Path $QtRoot).Path
$CMake = 'C:\Qt\Tools\CMake_64\bin\cmake.exe'
$Ninja = 'C:\Qt\Tools\Ninja\ninja.exe'
$QtBin = Join-Path $QtRoot 'bin'
$WindeployQt = Join-Path $QtBin 'windeployqt.exe'
$WebpPlugin = Join-Path $QtRoot 'plugins\imageformats\qwebp.dll'

if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
    throw 'Run this script from an x64 MSVC developer PowerShell with cl.exe available.'
}
if (-not (Test-Path $CMake)) {
    throw "CMake not found: $CMake"
}
if (-not (Test-Path $Ninja)) {
    throw "Ninja not found: $Ninja"
}
if (-not (Test-Path $WindeployQt)) {
    throw "windeployqt not found: $WindeployQt"
}
if (-not (Test-Path $WebpPlugin)) {
    throw "Qt WebP image-format plugin not found: $WebpPlugin"
}

$env:PATH = "$QtBin;$(Split-Path $Ninja);$env:PATH"

& $CMake -S (Join-Path $RepoRoot 'src') -B $BuildPath `
    -G Ninja `
    -DCMAKE_BUILD_TYPE=Release `
    "-DCMAKE_MAKE_PROGRAM=$Ninja" `
    "-DCMAKE_PREFIX_PATH=$QtRoot" `
    "-DOPENSSL_ROOT_DIR=$OpenSslRoot" `
    -DVERSION_PLATFORM=x64 `
    -DUSE_QSCINTILLA=0 `
    -DUSE_BREAKPAD=0
if ($LASTEXITCODE -ne 0) {
    throw 'CMake configuration failed.'
}

& $CMake --build $BuildPath --target sites --config Release --parallel $ParallelJobs
if ($LASTEXITCODE -ne 0) {
    throw 'Building site models failed.'
}

& $CMake --build $BuildPath --config Release --parallel $ParallelJobs
if ($LASTEXITCODE -ne 0) {
    throw 'Building Grabber failed.'
}

$GrabberExe = Join-Path $BuildPath 'gui\Grabber.exe'
if (-not (Test-Path $GrabberExe)) {
    throw "Grabber executable not found: $GrabberExe"
}

if (Test-Path $DeployPath) {
    Remove-Item -LiteralPath $DeployPath -Recurse -Force
}
New-Item -ItemType Directory -Path $DeployPath | Out-Null
Copy-Item -LiteralPath $GrabberExe -Destination $DeployPath

& $WindeployQt --release --qmldir (Join-Path $RepoRoot 'src\gui-qml') `
    --dir $DeployPath (Join-Path $DeployPath 'Grabber.exe')
if ($LASTEXITCODE -ne 0) {
    throw 'windeployqt failed.'
}

$RequiredWebEngineFiles = @(
    'Qt6WebEngineCore.dll',
    'Qt6WebEngineWidgets.dll',
    'QtWebEngineProcess.exe',
    'resources\icudtl.dat',
    'resources\qtwebengine_resources.pak',
    'translations\qtwebengine_locales\en-US.pak'
)
foreach ($File in $RequiredWebEngineFiles) {
    if (-not (Test-Path (Join-Path $DeployPath $File))) {
        throw "Qt WebEngine deployment file missing: $File"
    }
}

$ImageFormatsPath = Join-Path $DeployPath 'imageformats'
New-Item -ItemType Directory -Force -Path $ImageFormatsPath | Out-Null
Copy-Item -LiteralPath $WebpPlugin -Destination $ImageFormatsPath -Force

$CommonFiles = Join-Path $RepoRoot 'src\dist\common'
Copy-Item -Path (Join-Path $CommonFiles '*') -Destination $DeployPath -Recurse -Force
Copy-Item -LiteralPath (Join-Path $RepoRoot 'src\dist\windows\CDR.exe') -Destination $DeployPath
New-Item -ItemType File -Path (Join-Path $DeployPath 'settings.ini') -Force | Out-Null

$LanguagesPath = Join-Path $DeployPath 'languages'
New-Item -ItemType Directory -Force -Path $LanguagesPath | Out-Null
Copy-Item -Path (Join-Path $BuildPath 'languages\*.qm') -Destination $LanguagesPath -Force

$SitesPath = Join-Path $DeployPath 'sites'
$SourceSitesPath = Join-Path $RepoRoot 'src\sites'
& robocopy $SourceSitesPath $SitesPath /E `
    /XD node_modules resources Tumblr Gfycat Twitter `
    /XF *.ts package.json package-lock.json CMakeLists.txt exclude.txt exclude_xcopy.txt `
    .config.js tsconfig.json tslint.json jest.config.js
if ($LASTEXITCODE -ge 8) {
    throw "Copying site files failed (robocopy exit code $LASTEXITCODE)."
}

$OpenSslBin = Join-Path $OpenSslRoot 'bin'
foreach ($Pattern in @('libcrypto-3*.dll', 'libssl-3*.dll')) {
    $Dll = Get-ChildItem -Path $OpenSslBin -Filter $Pattern -File | Select-Object -First 1
    if (-not $Dll) {
        throw "Required OpenSSL runtime DLL matching '$Pattern' not found in $OpenSslBin."
    }
    Copy-Item -LiteralPath $Dll.FullName -Destination $DeployPath -Force
}

$CliExe = Join-Path $BuildPath 'cli\Grabber-cli.exe'
if (Test-Path $CliExe) {
    Copy-Item -LiteralPath $CliExe -Destination (Join-Path $DeployPath 'Grabber.com')
}
$CrashReporterExe = Join-Path $BuildPath 'CrashReporter\CrashReporter.exe'
if (Test-Path $CrashReporterExe) {
    Copy-Item -LiteralPath $CrashReporterExe -Destination $DeployPath
}

$ZipPath = Join-Path $RepoRoot 'Grabber-windows.zip'
if (Test-Path $ZipPath) {
    Remove-Item -LiteralPath $ZipPath -Force
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $DeployPath,
    $ZipPath,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $false
)

Write-Host "Deployment folder: $DeployPath"
Write-Host "Package: $ZipPath"
