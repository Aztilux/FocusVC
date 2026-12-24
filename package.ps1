$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$hash = (Get-FileHash build/focusVC.dll -Algorithm SHA256).Hash.ToLowerInvariant()
$content = [IO.File]::ReadAllText("$PWD/focusVC.js").Replace("`r`n", "`n")
if ($content -notmatch '(?m)^// @version (\d+\.\d+\.\d+)$') { throw 'Missing plugin version' }
$version = $Matches[1]
$content = $content.Replace('__DLL_HASH__', $hash).Replace('__VERSION__', $version)
$dist = Join-Path $PWD 'build/release'
$package = Join-Path $PWD "build/package-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force $dist,"$package/native","$package/plugins" | Out-Null
$js = Join-Path $dist 'focusVC.js'
[IO.File]::WriteAllText($js,$content,[Text.UTF8Encoding]::new($false))
Copy-Item build/focusVC.dll $dist -Force
Copy-Item $js "$package/plugins/focusVC.js" -Force
Copy-Item build/focusVC.dll "$package/native/$hash.dll" -Force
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
node.exe test.js
if ($LASTEXITCODE) { throw 'Plugin tests failed' }

Compress-Archive -LiteralPath "$package/native","$package/plugins","README.md" -DestinationPath "$dist/focusVC-$version-Windows-x64.zip" -Force
