# PowerShell 7. Exercise only the installers from a trusted local build.
param([Parameter(Mandatory)][string]$BuildDir)
$ErrorActionPreference = 'Stop'
$build = (Resolve-Path -LiteralPath $BuildDir).ProviderPath
$version = [regex]::Match((Get-Content -LiteralPath (Join-Path $PSScriptRoot 'setup.nsi') -Raw),
    '(?m)^!define VERSION "(\d+\.\d+\.\d+)"').Groups[1].Value
if (!$version) { throw 'Missing installer version' }
if ((Get-Process -Name Zhiye,Xiansuo -ErrorAction SilentlyContinue) -or
    (Get-NetTCPConnection -LocalPort 4494 -State Listen -ErrorAction SilentlyContinue)) {
    throw 'Close the installed app before testing a portable copy.'
}
function Invoke-XiansuoCheck([string]$Exe, [string]$Options) {
    $proc = Start-Process -FilePath $Exe -ArgumentList $Options -WindowStyle Hidden -PassThru -WorkingDirectory (Split-Path -Parent $Exe)
    if (!$proc.WaitForExit(120000)) { throw "Timed out running $Exe $Options" }
    if ($proc.ExitCode -ne 0) { throw "Failed ($($proc.ExitCode)) running $Exe $Options" }
}
$checkDb = @'
const db = new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
const assert = require("node:assert/strict");
try {
  assert.equal(db.prepare("PRAGMA quick_check").get().quick_check,"ok");
  for (const table of ["users","media","social","share_accounts","share_links"])
    assert.equal(db.prepare("SELECT count(*) AS n FROM "+table).get().n,0,table);
} finally { db.close(); }
'@
foreach ($edition in 'Lite','Offline') {
    $name = "Xiansuo-$edition-$version-x64.exe"
    $installer = Join-Path $build $name
    $digest = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash
    if ((Get-Content -LiteralPath "$installer.sha256" -Raw).Trim() -ne "$digest  $name") {
        throw "Checksum or filename mismatch for $name"
    }
    $target = Join-Path $build ("test $edition " + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $target | Out-Null
    $app = Join-Path $target 'app'
    $exe = Join-Path $app 'Xiansuo.exe'
    $db = Join-Path $target 'data\studio.sqlite'
    $link = Join-Path $target '线索.lnk'
    Write-Output "$name - installing in a new portable directory"
    Invoke-XiansuoCheck $installer "/S /PORTABLE /D=$target"
    if (!(Test-Path -LiteralPath (Join-Path $target 'Zhiye.portable')) -or
        (Test-Path -LiteralPath $db) -or !(Test-Path -LiteralPath $link)) { throw 'Unexpected portable layout' }
    if ((New-Object -ComObject WScript.Shell).CreateShortcut($link).TargetPath -ne $exe) { throw 'Wrong shortcut' }
    $info = (Get-Item -LiteralPath $exe).VersionInfo
    if ($info.FileVersion -ne "$version.0" -or $info.ProductName -ne '线索') { throw 'Wrong desktop build' }
    if (!(Test-Path -LiteralPath (Join-Path $app 'public\xiansuo.svg')) -or
        (Test-Path -LiteralPath (Join-Path $app 'Zhiye.exe')) -or (Test-Path -LiteralPath (Join-Path $target '织页.lnk'))) {
        throw 'Unexpected branding or an obsolete launcher was bundled'
    }
    $models = @(Get-ChildItem -LiteralPath (Join-Path $app 'models') -File -Filter '*.onnx')
    $lite = $edition -eq 'Lite'
    if ($models.Count -ne $(if ($lite) { 0 } else { 3 }) -or
        (Test-Path -LiteralPath (Join-Path $app 'models\lite')) -ne $lite) { throw 'Wrong model bundle' }
    if (Get-ChildItem -LiteralPath $app -File -Recurse -Include '*.sqlite*','*.db','*.env','*.log') {
        throw 'Unexpected user data in installation'
    }
    foreach ($mode in '--check-runtime','--check','--check-demo') {
        Write-Output "$edition $mode"
        Invoke-XiansuoCheck $exe $mode
    }
    & (Join-Path $app 'runtime\node.exe') -e $checkDb $db
    if ($LASTEXITCODE -ne 0) { throw 'Fresh launch must not create user content' }
    $before = (Get-FileHash -LiteralPath $db).Hash
    Invoke-XiansuoCheck (Join-Path $target 'Uninstall.exe') '/S'
    for ($attempt=0; $attempt -lt 100 -and (Test-Path -LiteralPath $app); $attempt++) {
        Start-Sleep -Milliseconds 200
    }
    if ((Test-Path -LiteralPath $app) -or (Test-Path -LiteralPath $link) -or
        (Get-FileHash -LiteralPath $db).Hash -ne $before) { throw 'Uninstall did not preserve the database or left app files' }
    Write-Output "$edition passed - fresh editor, read-only demo, empty library and data-preserving uninstall"
}
