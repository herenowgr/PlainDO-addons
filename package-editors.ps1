# Builds the packages for Obsidian, VS Code, Vim, Emacs and Notepad++ into plaindo-editor-addons/dist.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$editors = Join-Path $PSScriptRoot 'plaindo-editor-addons'
$obsidian = Join-Path $PSScriptRoot 'plaindo-obsidian'
$vscode = Join-Path $editors 'gtdtxt-vscode'
$dist = Join-Path $editors 'dist'
# Each ZIP has its own guide, for a reader who has already downloaded it.
$guide = 'INSTALL.txt'

function Invoke-Checked([string]$Folder, [string]$Command, [string[]]$Arguments) {
    Push-Location -LiteralPath $Folder
    try {
        # Build tools report progress on stderr. The exit code decides success.
        $ErrorActionPreference = 'Continue'
        & $Command @Arguments 2>&1 | ForEach-Object { "$_" } | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "$Command $Arguments failed in $Folder." }
    }
    finally { Pop-Location }
}

function Write-Archive([string]$Name, [System.Collections.IDictionary]$Files) {
    $stream = New-Object System.IO.MemoryStream
    try {
        $archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create, $true)
        try {
            foreach ($item in $Files.GetEnumerator()) {
                [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $item.Value, $item.Key)
            }
        }
        finally { $archive.Dispose() }
        [System.IO.File]::WriteAllBytes((Join-Path $dist $Name), $stream.ToArray())
    }
    finally { $stream.Dispose() }
    Write-Host "Created $Name"
}

New-Item -ItemType Directory -Force $dist | Out-Null
Invoke-Checked $obsidian 'npm.cmd' @('run', 'build')
Invoke-Checked $vscode 'npm.cmd' @('run', 'build')

$version = (Get-Content -LiteralPath (Join-Path $obsidian 'manifest.json') -Raw | ConvertFrom-Json).version
$files = [ordered]@{ "plaindo/$guide" = Join-Path $obsidian $guide; 'plaindo/LICENSE.txt' = Join-Path $obsidian 'LICENSE' }
foreach ($name in 'main.js', 'manifest.json', 'styles.css', 'CORE-LICENSE.txt') { $files["plaindo/$name"] = Join-Path $obsidian "dist\$name" }
Write-Archive "GTD.txt-for-Obsidian-$version.zip" $files

$vim = Join-Path $editors 'vim'
$files = [ordered]@{ $guide = Join-Path $vim $guide; 'LICENSE.txt' = Join-Path $vim 'LICENSE' }
foreach ($name in 'autoload', 'ftdetect', 'syntax') { $files["$name/gtdtxt.vim"] = Join-Path $vim "$name\gtdtxt.vim" }
Write-Archive "GTD.txt-for-Vim-Neovim-$version.zip" $files

$emacs = Join-Path $editors 'emacs'
Write-Archive "GTD.txt-for-Emacs-$version.zip" ([ordered]@{ $guide = Join-Path $emacs $guide; 'gtdtxt-mode.el' = Join-Path $emacs 'gtdtxt-mode.el'; 'LICENSE.txt' = Join-Path $emacs 'LICENSE' })

$notepad = Join-Path $editors 'notepadpp'
Write-Archive "GTD.txt-for-NotepadPlusPlus-$version.zip" ([ordered]@{ $guide = Join-Path $notepad $guide; 'gtdtxt_syntax.py' = Join-Path $notepad 'gtdtxt_syntax.py'; 'LICENSE.txt' = Join-Path $notepad 'LICENSE' })

$version = (Get-Content -LiteralPath (Join-Path $vscode 'package.json') -Raw | ConvertFrom-Json).version
Invoke-Checked (Join-Path $vscode 'dist') 'npx.cmd' @('--yes', '@vscode/vsce@3', 'package', '--no-dependencies', '--allow-missing-repository', '--out', (Join-Path $dist "gtdtxt-vscode-$version.vsix"))
