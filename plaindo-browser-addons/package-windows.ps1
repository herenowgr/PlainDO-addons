#Requires -Version 5.0
# Builds and packages PlainDo Quick Capture for Chrome and Firefox on Windows.
# Place this file in the npm project root (plaindo-browser-addons).
# It only overwrites the packages listed below and firefox\source; it uploads nothing.
#
# Firefox installs only add-ons signed by Mozilla. Without -SignedXpi, this makes the two files to submit.
# With -SignedXpi, it checks the file that Mozilla returned and makes the Firefox packages from it.
param([string]$SignedXpi)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = (Get-Item -LiteralPath $PSScriptRoot).FullName
$chromeDist = Join-Path $root 'chrome\dist'
$firefoxDist = Join-Path $root 'firefox\dist'
$helper = Join-Path $root '..\plaindo-capture-helper'
$helperBuild = Join-Path $helper 'build.ps1'
$helperTarget = Join-Path $helper 'target'
# Each package has its own guide, for a reader who has already downloaded it.
$guides = Join-Path $root 'packaging'
$guide = 'INSTALL.txt'

$chromeZip = Join-Path $root 'chrome\PlainDo-Quick-Capture-Chrome.zip'
$chromeStoreZip = Join-Path $root 'chrome\PlainDo-Quick-Capture-Chrome-Web-Store.zip'
$firefoxXpi = Join-Path $root 'firefox\PlainDo-Quick-Capture-Firefox.xpi'
$firefoxSource = Join-Path $root 'firefox\PlainDo-Quick-Capture-Firefox-source.zip'
$firefoxZip = Join-Path $root 'firefox\PlainDo-Quick-Capture-Firefox-Windows.zip'
$firefoxTar = Join-Path $root 'firefox\PlainDo-Quick-Capture-Firefox-Linux.tar.gz'

$requiredDistFiles = @(
    'manifest.json', 'capture.html', 'styles.css', 'capture.js', 'background.js',
    'inline.html', 'inline.css', 'inline.js',
    'icon-32.png', 'icon-128.png', 'LICENSE', 'CORE-LICENSE.txt'
)

function Assert-File([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Required file not found: $Path"
    }
}

function Invoke-Checked([string]$Label, [string]$Command, [string[]]$Arguments) {
    Write-Host "== $Label"
    # In Windows PowerShell 5, redirected native stderr can raise errors under 'Stop'.
    # The exit code is what decides success here.
    $ErrorActionPreference = 'Continue'
    $global:LASTEXITCODE = 0
    & $Command @Arguments | Out-Host
    $succeeded = $?
    $code = $LASTEXITCODE
    if ($code -ne 0) { throw "$Label failed with exit code $code." }
    if (-not $succeeded) { throw "$Label could not be run." }
}

# Returns an ordered map of archive entry name -> source path, after checking the build.
function Get-DistEntries([string]$Dist) {
    foreach ($name in $requiredDistFiles) { Assert-File (Join-Path $Dist $name) }

    $manifestPath = Join-Path $Dist 'manifest.json'
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $sourceManifest = Join-Path (Split-Path -Parent $Dist) 'manifest.json'
    $expectedVersion = (Get-Content -LiteralPath $sourceManifest -Raw -Encoding UTF8 | ConvertFrom-Json).version
    if ($manifest.version -ne $expectedVersion) {
        throw "Expected version $expectedVersion in $manifestPath, found '$($manifest.version)'."
    }

    $entries = [ordered]@{}
    foreach ($name in $requiredDistFiles) { $entries[$name] = Join-Path $Dist $name }
    return $entries
}

# Builds the archive in memory first, so a failed read leaves the old package intact.
function Write-Archive([string]$Destination, [System.Collections.IDictionary]$Entries) {
    $stream = New-Object System.IO.MemoryStream
    try {
        $archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create, $true)
        try {
            foreach ($item in $Entries.GetEnumerator()) {
                [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $archive, $item.Value, $item.Key, [System.IO.Compression.CompressionLevel]::Optimal)
            }
        }
        finally { $archive.Dispose() }
        [System.IO.File]::WriteAllBytes($Destination, $stream.ToArray())
    }
    finally { $stream.Dispose() }
    Write-Host "Created $Destination"
}

# The signed file must be the submitted add-on plus Mozilla's signature in META-INF. Mozilla may reformat manifest.json.
function Assert-SignedXpi([string]$Path, [System.Collections.IDictionary]$Entries) {
    Assert-File $Path
    $archive = [System.IO.Compression.ZipFile]::OpenRead((Get-Item -LiteralPath $Path).FullName)
    try {
        $names = @($archive.Entries | ForEach-Object { $_.FullName } | Where-Object { -not $_.EndsWith('/') })
        if ('META-INF/mozilla.rsa' -notin $names) { throw "Mozilla has not signed $Path." }
        $unexpected = @($names | Where-Object { $_ -notlike 'META-INF/*' -and $_ -notin @($Entries.Keys) })
        if ($unexpected.Count) { throw "Unexpected files in the signed add-on: $unexpected" }
        foreach ($item in $Entries.GetEnumerator()) {
            $entry = $archive.GetEntry($item.Key)
            if (-not $entry) { throw "The signed add-on has no $($item.Key)." }
            $content = $entry.Open()
            try {
                if ($item.Key -eq 'manifest.json') {
                    $reader = New-Object System.IO.StreamReader($content, [System.Text.Encoding]::UTF8)
                    $signed = $reader.ReadToEnd() | ConvertFrom-Json | ConvertTo-Json -Depth 20 -Compress
                    $built = Get-Content -LiteralPath $item.Value -Raw -Encoding UTF8 | ConvertFrom-Json | ConvertTo-Json -Depth 20 -Compress
                    $same = $signed -ceq $built
                }
                else { $same = (Get-FileHash -InputStream $content -Algorithm SHA256).Hash -ceq (Get-FileHash -LiteralPath $item.Value -Algorithm SHA256).Hash }
            }
            finally { $content.Dispose() }
            if (-not $same) { throw "$($item.Key) differs from this build. Sign the current version first." }
        }
    }
    finally { $archive.Dispose() }
}

Assert-File (Join-Path $root 'package.json')
Assert-File $helperBuild
foreach ($name in 'Chrome', 'Firefox-Windows', 'Firefox-Linux') { Assert-File (Join-Path $guides "INSTALL-$name.txt") }

Push-Location -LiteralPath $root
try {
    Invoke-Checked 'Extension build' 'npm.cmd' @('run', 'build')
    Invoke-Checked 'Helper build' 'powershell.exe' @('-NoProfile', '-File', $helperBuild)
}
finally { Pop-Location }

$windowsHelper = Join-Path $helperTarget 'x86_64-pc-windows-msvc\release\plaindo-capture-helper.exe'
$linuxHelper = Join-Path $helperTarget 'x86_64-unknown-linux-musl\release\plaindo-capture-helper'
$notices = Join-Path $helperTarget 'THIRD-PARTY-LICENSES.txt'
Assert-File $windowsHelper
Assert-File $linuxHelper
Assert-File $notices
$chromeEntries = Get-DistEntries $chromeDist
$firefoxEntries = Get-DistEntries $firefoxDist
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version

Write-Archive $chromeStoreZip $chromeEntries
$chromeEntries[$guide] = Join-Path $guides 'INSTALL-Chrome.txt'
Write-Archive $chromeZip $chromeEntries
if (-not $SignedXpi) {
    Write-Archive $firefoxXpi $firefoxEntries
    Invoke-Checked 'Source for Mozilla' 'node.exe' @((Join-Path $root 'stage-source.mjs'))
    $source = Join-Path $root 'firefox\source'
    $sourceEntries = [ordered]@{}
    foreach ($file in Get-ChildItem -LiteralPath $source -Recurse -File | Sort-Object FullName) {
        $sourceEntries[$file.FullName.Substring($source.Length + 1).Replace('\', '/')] = $file.FullName
    }
    Write-Archive $firefoxSource $sourceEntries
    Write-Host "PlainDo Quick Capture $version for Chrome is packaged. Submit the XPI and the source ZIP to Mozilla, then run this again with -SignedXpi."
    return
}
Assert-SignedXpi $SignedXpi $firefoxEntries
$SignedXpi = (Get-Item -LiteralPath $SignedXpi).FullName
Write-Archive $firefoxZip ([ordered]@{
    'PlainDo-Quick-Capture-Firefox.xpi' = $SignedXpi
    'PlainDo-Capture-Helper.exe'        = $windowsHelper
    $guide                              = (Join-Path $guides 'INSTALL-Firefox-Windows.txt')
    'LICENSE'                           = (Join-Path $root 'LICENSE')
    'THIRD-PARTY-LICENSES.txt'          = $notices
})
Invoke-Checked 'Linux package' 'node.exe' @(
    (Join-Path $helper 'package-linux.mjs'), $firefoxTar, 'PlainDo-Quick-Capture-Firefox-Linux',
    "plaindo-capture-helper=$linuxHelper",
    "PlainDo-Quick-Capture-Firefox.xpi=$SignedXpi",
    "$guide=$(Join-Path $guides 'INSTALL-Firefox-Linux.txt')",
    "LICENSE=$(Join-Path $root 'LICENSE')",
    "THIRD-PARTY-LICENSES.txt=$notices"
)

Write-Host "PlainDo Quick Capture $version packaged with the signed Firefox add-on. Nothing was published."
