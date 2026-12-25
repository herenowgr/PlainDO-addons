$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Write-Archive([string]$Path, [System.Collections.IDictionary]$Files) {
    $stream = New-Object System.IO.MemoryStream
    try {
        $archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create, $true)
        try {
            foreach ($item in $Files.GetEnumerator()) {
                [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $item.Value, $item.Key)
            }
        }
        finally { $archive.Dispose() }

        $stream.Position = 0
        $archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Read, $true)
        try {
            if ($archive.Entries.Count -ne $Files.Count) { throw "Unexpected entries in $Path." }
            foreach ($item in $Files.GetEnumerator()) {
                $entry = $archive.GetEntry($item.Key)
                if (-not $entry) { throw "Missing $($item.Key) in $Path." }
                $content = $entry.Open()
                try { $actual = (Get-FileHash -InputStream $content -Algorithm SHA256).Hash }
                finally { $content.Dispose() }
                if ($actual -cne (Get-FileHash -LiteralPath $item.Value -Algorithm SHA256).Hash) {
                    throw "Archive hash mismatch: $($item.Key)"
                }
            }
        }
        finally { $archive.Dispose() }

        [System.IO.File]::WriteAllBytes($Path, $stream.ToArray())
    }
    finally { $stream.Dispose() }
}

$dist = Join-Path $PSScriptRoot 'dist'
[void][System.IO.Directory]::CreateDirectory($dist)
$xpi = Join-Path $dist 'PlainDo-Thunderbird.xpi'
$shared = Join-Path $PSScriptRoot '..\plaindo-browser-addons'
$helper = Join-Path $PSScriptRoot '..\plaindo-capture-helper'
$target = Join-Path $helper 'target'
& (Join-Path $helper 'build.ps1')

$extension = [ordered]@{}
foreach ($name in 'manifest.json', 'background.mjs', 'capture.html', 'capture.css', 'capture.mjs', 'popup.mjs', 'setup.html', 'setup.mjs') {
    $extension[$name] = Join-Path $PSScriptRoot $name
}
$extension['LICENSE'] = Join-Path $PSScriptRoot 'LICENSE'
$extension['icon-32.png'] = Join-Path $shared 'assets\icon-32.png'
Write-Archive $xpi $extension

$common = [ordered]@{
    'PlainDo-Thunderbird.xpi' = $xpi
    'LICENSE.txt' = Join-Path $PSScriptRoot 'LICENSE'
    'THIRD-PARTY-LICENSES.txt' = Join-Path $target 'THIRD-PARTY-LICENSES.txt'
}
# Each package has its own guide, for a reader who has already downloaded it.
$guide = 'INSTALL.txt'
$windows = [ordered]@{
    $guide = Join-Path $PSScriptRoot 'packaging\INSTALL-Windows.txt'
    'PlainDo-Capture-Helper.exe' = Join-Path $target 'x86_64-pc-windows-msvc\release\plaindo-capture-helper.exe'
}
foreach ($item in $common.GetEnumerator()) { $windows[$item.Key] = $item.Value }
Write-Archive (Join-Path $dist 'PlainDo-Thunderbird-Windows.zip') $windows

$linux = @("plaindo-capture-helper=$(Join-Path $target 'x86_64-unknown-linux-musl\release\plaindo-capture-helper')", "$guide=$(Join-Path $PSScriptRoot 'packaging\INSTALL-Linux.txt')")
$linux += $common.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }
node (Join-Path $helper 'package-linux.mjs') (Join-Path $dist 'PlainDo-Thunderbird-Linux.tar.gz') 'PlainDo-Thunderbird-Linux' @linux
if ($LASTEXITCODE -ne 0) { throw 'The Linux package could not be created.' }
