# Builds the helper for Windows and Linux, with the licenses of its libraries.
# Rust needs the targets x86_64-pc-windows-msvc and x86_64-unknown-linux-musl.
$ErrorActionPreference = 'Stop'
# The programs must not contain folder names from this computer.
$cargo = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
$flags = @('-C', 'target-feature=+crt-static', "--remap-path-prefix=$cargo=cargo", "--remap-path-prefix=$PSScriptRoot=helper", "--remap-path-prefix=$env:USERPROFILE=home")
$env:CARGO_ENCODED_RUSTFLAGS = $flags -join [char]0x1f
Push-Location -LiteralPath $PSScriptRoot
try {
    foreach ($target in 'x86_64-pc-windows-msvc', 'x86_64-unknown-linux-musl') {
        # Cargo reports progress on stderr. The exit code decides success.
        $ErrorActionPreference = 'Continue'
        cargo build --release --locked --target $target 2>&1 | ForEach-Object { "$_" }
        $ErrorActionPreference = 'Stop'
        if ($LASTEXITCODE -ne 0) { throw "The helper build failed for $target." }
    }
    node notices.mjs
    if ($LASTEXITCODE -ne 0) { throw 'The license list could not be created.' }
}
finally {
    Pop-Location
    $env:CARGO_ENCODED_RUSTFLAGS = $null
}
