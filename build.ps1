param([string]$LLVM = $env:LLVM_BIN, [string]$OutputDirectory = 'build/release')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (!$LLVM) { $LLVM = Split-Path (Get-Command clang.exe).Source }
$clang = Join-Path $LLVM 'clang.exe'
$lld = Join-Path $LLVM 'lld.exe'
function Invoke-FocusTool([string]$Program, [string[]]$Parameters) {
    & $Program @Parameters
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
New-Item -ItemType Directory -Force build | Out-Null
Invoke-FocusTool $lld @('-flavor','link','/lib','/def:native\kernel32.def','/machine:x64','/out:build\kernel32.lib')
Invoke-FocusTool $lld @('-flavor','link','/lib','/def:native\winmm.def','/machine:x64','/out:build\winmm.lib')
foreach ($unit in @('test','voice')) {
    Invoke-FocusTool $clang @('--target=x86_64-pc-windows-msvc','-std=c17','-O2','-Wall','-Wextra','-Werror','-ffreestanding','-fno-builtin','-fno-strict-aliasing','-c',"native\$unit.c",'-o',"build\$unit.obj")
}
Invoke-FocusTool $lld @('-flavor','link','/subsystem:console','/entry:mainCRTStartup','/nodefaultlib','/out:build\test.exe','build\test.obj','build\kernel32.lib','build\winmm.lib')
Invoke-FocusTool '.\build\test.exe' @()
Invoke-FocusTool $lld @('-flavor','link','/dll','/noentry','/nodefaultlib','/dynamicbase','/nxcompat','/timestamp:0','/out:build\focusVC.dll','build\voice.obj','build\kernel32.lib','build\winmm.lib')

& "$PSScriptRoot/package.ps1" -OutputDirectory $OutputDirectory
