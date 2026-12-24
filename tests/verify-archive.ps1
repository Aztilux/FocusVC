param(
    [Parameter(Mandatory)][string]$Archive,
    [Parameter(Mandatory)][string]$Script,
    [Parameter(Mandatory)][string]$Dll,
    [Parameter(Mandatory)][string]$Readme
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$hash = (Get-FileHash -LiteralPath $Dll -Algorithm SHA256).Hash.ToLowerInvariant()
$expected = @{
    'plugins/focusVC.js' = $Script
    "native/$hash.dll" = $Dll
    'README.md' = $Readme
}
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
try {
    $files = @($zip.Entries | Where-Object { $_.Name -ne '' })
    if ($files.Count -ne $expected.Count) { throw 'Manual ZIP must contain exactly the plugin JS, hash-named DLL and README' }
    foreach ($entry in $files) {
        $name = $entry.FullName.Replace('\', '/')
        # Require the exact name and reject unexpected or duplicated entries.
        if ($name -cnotin $expected.Keys) { throw "Unexpected ZIP entry: $name" }
        $stream = $entry.Open()
        try {
            $actual = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash
            $wanted = (Get-FileHash -LiteralPath $expected[$name] -Algorithm SHA256).Hash
            if ($actual -cne $wanted) { throw "ZIP entry differs from its source: $name" }
        } finally { $stream.Dispose() }
        $expected.Remove($name)
    }
    if ($expected.Count -ne 0) { throw "Missing ZIP entries: $($expected.Keys -join ', ')" }
} finally { $zip.Dispose() }
Write-Host 'OK: manual ZIP names and SHA-256 digests verified'
