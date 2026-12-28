# PowerShell 7. Run in a clean checkout with Node.js 24 x64, the three release
# models, .NET Framework 4.x and NSIS 3.13 (Unicode).
param([string]$MakeNSIS = 'makensis.exe')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).ProviderPath
Set-Location -LiteralPath $root
$MakeNSIS = (Get-Command $MakeNSIS -CommandType Application).Source
if ((& $MakeNSIS /VERSION) -notmatch '^v3\.13') { throw 'NSIS 3.13 required' }
git diff --exit-code --quiet HEAD -- src public launcher.cjs models/README.md models/artifacts.json models/vocab.txt package.json package-lock.json README.md docs packaging/windows
if ($LASTEXITCODE -ne 0) { throw 'Commit or isolate the build inputs before packaging.' }
$work = Join-Path $root ('.cache/build-' + [Guid]::NewGuid().ToString('N'))
$payload = Join-Path $work 'payload'
$deps = Join-Path $work 'dependencies'
New-Item -ItemType Directory -Path $work,$payload,$deps | Out-Null
Write-Output "Building under $work"
function Assert-Publisher([string]$File,[string]$Name) {
    $sig = Get-AuthenticodeSignature -LiteralPath $File
    if ($sig.Status -ne 'Valid' -or !$sig.SignerCertificate.Subject.StartsWith("CN=$Name,")) {
        throw "Invalid publisher signature on $File"
    }
}
Assert-Publisher (Get-Command node.exe).Source 'OpenJS Foundation'
Copy-Item -LiteralPath package.json,package-lock.json -Destination $deps
npm.cmd ci --prefix $deps --ignore-scripts --omit=dev --no-audit --no-fund --prefer-offline
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }

$ort = @{
    'LICENSE' = '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c'
    'ThirdPartyNotices.txt' = 'e9e90971a8e75a9a8ac0c6412e29c1202d079998389915aa485f46c816c3b4cc'
}
foreach ($f in $ort.Keys) {
    $local = Join-Path $work "ort-$f"
    Invoke-WebRequest -Uri "https://raw.githubusercontent.com/microsoft/onnxruntime/v1.22.0/$f" -OutFile $local
    if ((Get-FileHash -LiteralPath $local).Hash -ne $ort[$f]) { throw "Invalid notice $f" }
}
$vc = Join-Path $work 'vc_redist.x64.exe'
# The Microsoft short URL redirects to a distribution host. Retry interrupted
# transfers with the same Windows HTTPS client used for the WebView2 SDK.
& "$env:WINDIR\System32\curl.exe" -q -fsSL --proto '=https' --proto-redir '=https' --retry 3 --max-time 180 -o $vc 'https://aka.ms/vc14/vc_redist.x64.exe'
if ($LASTEXITCODE -ne 0) { throw 'Failed to download the Microsoft Visual C++ runtime' }
Assert-Publisher $vc 'Microsoft Corporation'
node packaging/windows/stage.cjs $work $payload
if ($LASTEXITCODE -ne 0) { throw 'Failed to stage application' }
& $MakeNSIS /INPUTCHARSET UTF8 /V3 "/DWORK=$work" "/DPAYLOAD=$payload" packaging/windows/setup.nsi
if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed' }
& $MakeNSIS /INPUTCHARSET UTF8 /V3 /DLITE "/DWORK=$work" "/DPAYLOAD=$payload" packaging/windows/setup.nsi
if ($LASTEXITCODE -ne 0) { throw 'Lite installer compilation failed' }
$packages = @(Get-ChildItem -LiteralPath $work -File -Filter 'Xiansuo-*-x64.exe')
if ($packages.Count -ne 2) { throw 'Expected both Windows installers' }
foreach ($exe in $packages) {
$hash = (Get-FileHash -LiteralPath $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText($exe.FullName + '.sha256', $hash + '  ' + $exe.Name + [Environment]::NewLine, [Text.Encoding]::ASCII)
Write-Output $exe.FullName
Write-Output $hash
}
