# Packs the shared helper with the MailCraft guide for Windows and Linux.
$ErrorActionPreference = 'Stop'
$helper = Join-Path $PSScriptRoot '..\plaindo-capture-helper'
$target = Join-Path $helper 'target'
$dist = Join-Path $PSScriptRoot 'dist'
& (Join-Path $helper 'build.ps1')

$stage = Join-Path $dist 'windows'
[void][System.IO.Directory]::CreateDirectory($stage)
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'packaging\INSTALL-Windows.txt') -Destination (Join-Path $stage 'INSTALL.txt')
Copy-Item -LiteralPath (Join-Path $target 'x86_64-pc-windows-msvc\release\plaindo-capture-helper.exe') -Destination (Join-Path $stage 'PlainDo-Capture-Helper.exe')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'LICENSE') -Destination (Join-Path $stage 'LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $target 'THIRD-PARTY-LICENSES.txt') -Destination $stage
$files = 'INSTALL.txt', 'PlainDo-Capture-Helper.exe', 'LICENSE.txt', 'THIRD-PARTY-LICENSES.txt' | ForEach-Object { Join-Path $stage $_ }
Compress-Archive -LiteralPath $files -DestinationPath (Join-Path $dist 'PlainDo-MailCraft-Windows.zip') -Force

node (Join-Path $helper 'package-linux.mjs') (Join-Path $dist 'PlainDo-MailCraft-Linux.tar.gz') 'PlainDo-MailCraft-Linux' `
    "plaindo-capture-helper=$(Join-Path $target 'x86_64-unknown-linux-musl\release\plaindo-capture-helper')" `
    "INSTALL.txt=$(Join-Path $PSScriptRoot 'packaging\INSTALL-Linux.txt')" `
    "LICENSE.txt=$(Join-Path $PSScriptRoot 'LICENSE')" `
    "THIRD-PARTY-LICENSES.txt=$(Join-Path $target 'THIRD-PARTY-LICENSES.txt')"
if ($LASTEXITCODE -ne 0) { throw 'The Linux package could not be created.' }
