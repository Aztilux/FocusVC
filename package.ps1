param([string]$OutputDirectory = 'build/release', [switch]$Verify)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
node.exe verify-release.js --verify-native-source
if ($LASTEXITCODE) { throw 'Native inputs are not up to date. Run build.ps1 -UpdateNative.' }
$hash = (Get-FileHash native/focusVC.dll -Algorithm SHA256).Hash.ToLowerInvariant()
$original = [IO.File]::ReadAllText("$PWD/focusVC.js")
$content = $original.Replace("`r`n", "`n")
if ($content -notmatch '(?m)^// @version ((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$') { throw 'Missing or invalid plugin version (MAJOR.MINOR.PATCH)' }
$version = $Matches[1]
$versionPattern = '(?m)^  const version = "[^"\r\n]+";$'
$hashPattern = '(?m)^  const sha256 = "[a-f0-9]{64}";$'
if ([regex]::Matches($content,$versionPattern).Count -ne 1 -or [regex]::Matches($content,$hashPattern).Count -ne 1) { throw 'Missing or duplicate version/hash constants in focusVC.js' }
$content = [regex]::Replace($content,$versionPattern,"  const version = `"$version`";")
$content = [regex]::Replace($content,$hashPattern,"  const sha256 = `"$hash`";")
if ($content -cne $original) {
    if ($Verify) { throw 'Root JS version/hash is stale. Run package.ps1 locally and commit the corrected JS.' }
    [IO.File]::WriteAllText("$PWD/focusVC.js",$content,[Text.UTF8Encoding]::new($false))
}
$dist = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
$package = Join-Path $PWD "build/package-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force $dist,"$package/native","$package/plugins" | Out-Null
$js = Join-Path $dist 'focusVC.js'
Copy-Item focusVC.js $js -Force
Copy-Item native/focusVC.dll $dist -Force
Copy-Item $js "$package/plugins/focusVC.js" -Force
Copy-Item native/focusVC.dll "$package/native/$hash.dll" -Force
$description = [regex]::Match($content,'(?m)^// @description (.+)').Groups[1].Value.Trim()
$entry = [ordered]@{
    name = 'focusVC'
    version = $version
    description = $description
    platform = 'windows-x86_64'
    warning = 'Requires native code and Discord Phoenix 2.0.101652.'
    url = "https://github.com/Aztilux/FocusVC/releases/download/v$version/focusVC.js"
    sha256 = (Get-FileHash $js -Algorithm SHA256).Hash.ToLowerInvariant()
}
[IO.File]::WriteAllText((Join-Path $dist 'external.json'), (ConvertTo-Json -InputObject @($entry)), [Text.UTF8Encoding]::new($false))
node.exe test.js --release-dir $dist
if ($LASTEXITCODE) { throw 'Plugin tests failed' }

$archive = "$dist/focusVC-$version-Windows-x64.zip"
Compress-Archive -LiteralPath "$package/native","$package/plugins","README.md" -DestinationPath $archive -Force
& "$PSScriptRoot/tests/verify-archive.ps1" -Archive $archive -Script $js -Dll "$dist/focusVC.dll" -Readme "$PSScriptRoot/README.md"
