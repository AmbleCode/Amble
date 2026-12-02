# Modified by Amble Contributors. See app/MODIFICATIONS.md.
# Windows dev launcher: mirrors scripts/dev.sh's essentials (EXPO dev URL + build:main + runner).
$ErrorActionPreference = "Stop"
$desktopDir = Split-Path -Parent $PSScriptRoot
$rootDir = Resolve-Path (Join-Path $desktopDir "..\..")
$env:PATH = "$rootDir\node_modules\.bin;$env:PATH"

$development = node "$PSScriptRoot\dev-windows-config.mjs" "$rootDir"
if ($LASTEXITCODE -ne 0) { throw "Windows development configuration failed; build was not started." }
$settings = $development | ConvertFrom-Json
foreach ($setting in $settings.PSObject.Properties) {
  [System.Environment]::SetEnvironmentVariable($setting.Name, [string]$setting.Value, "Process")
}
New-Item -ItemType Directory -Force -Path $env:PASEO_ELECTRON_USER_DATA_DIR | Out-Null

Write-Host "Amble Desktop Dev (Windows)"
Write-Host "  Metro:    $env:EXPO_DEV_URL"
Write-Host "  Daemon:   $env:PASEO_LISTEN"
Write-Host "  Home:     $env:PASEO_HOME"
Write-Host "  userData: $env:PASEO_ELECTRON_USER_DATA_DIR"

Set-Location $desktopDir
npm run build:main
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node "$desktopDir\scripts\dev-runner.mjs"
