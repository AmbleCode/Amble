param([ValidateSet('node', 'git')][string]$Tool)

# Optional system tooling, invoked only by the interactive installer's explicit
# selection. Provider-specific private runtimes retain their existing owner.
$ErrorActionPreference = 'Stop'

function Get-AmbleToolState([string]$Tool) {
  # Inspect files without executing an arbitrary PATH entry from an elevated
  # installer. Include freshly persisted PATH values: NSIS predates tool setup.
  $directories = @($env:PATH, [Environment]::GetEnvironmentVariable('Path', 'Machine'),
    [Environment]::GetEnvironmentVariable('Path', 'User')) -join ';'
  $directories = @($directories.Split(';') | Where-Object { $_ } |
    ForEach-Object { [Environment]::ExpandEnvironmentVariables($_.Trim('"')) })
  $product = if ($Tool -eq 'node') { 'Node.js' } else { 'GitForWindows' }
  foreach ($hive in @('HKCU', 'HKLM')) {
    foreach ($view in @('SOFTWARE', 'SOFTWARE\WOW6432Node')) {
      $key = Get-ItemProperty -LiteralPath "${hive}:\$view\$product" -ErrorAction SilentlyContinue
      $directory = $key.InstallPath
      if ($directory) { $directories += $directory }
    }
  }
  foreach ($programRoot in @($env:ProgramW6432, $env:ProgramFiles, ${env:ProgramFiles(x86)})) {
    if ($programRoot) {
      $directories += Join-Path $programRoot $(if ($Tool -eq 'node') { 'nodejs' } else { 'Git' })
    }
  }
  $foundNode = $false
  $foundNpm = $false
  foreach ($directory in ($directories | Select-Object -Unique)) {
    if ($Tool -eq 'git') {
      foreach ($relative in @('git.exe', 'cmd\git.exe', 'bin\git.exe')) {
        if (Test-Path -LiteralPath (Join-Path $directory $relative) -PathType Leaf) { return 'ready' }
      }
    } else {
      if (Test-Path -LiteralPath (Join-Path $directory 'node.exe') -PathType Leaf) { $foundNode = $true }
      if (Test-Path -LiteralPath (Join-Path $directory 'npm.cmd') -PathType Leaf) { $foundNpm = $true }
    }
  }
  if ($foundNode -and $foundNpm) { return 'ready' }
  if ($foundNode -or $foundNpm) { return 'incomplete' }
  return 'missing'
}

function Get-AmbleWinget {
  # Never execute winget.exe from the inherited PATH, especially when NSIS is
  # elevated. Resolve the installed Microsoft package and verify its signature.
  $packages = @(Get-AppxPackage -Name Microsoft.DesktopAppInstaller -ErrorAction SilentlyContinue |
    Where-Object { $_.PublisherId -eq '8wekyb3d8bbwe' -and $_.SignatureKind -in @('Store', 'System') } |
    Sort-Object { [version]$_.Version } -Descending)
  foreach ($package in $packages) {
    $candidate = Join-Path $package.InstallLocation 'winget.exe'
    $signature = Get-AuthenticodeSignature -LiteralPath $candidate -ErrorAction SilentlyContinue
    if ($signature.Status -eq 'Valid' -and
        $signature.SignerCertificate.Subject -match '(^|,\s*)CN=Microsoft Corporation(,|$)') {
      return $candidate
    }
  }
  return $null
}

function Invoke-AmbleWinget([string]$Executable, [string]$PackageId) {
  # WinGet retains manifest/hash validation, architecture selection, publisher
  # installer execution and OS elevation. Do not force or upgrade existing tools.
  & $Executable install --id $PackageId --exact --source winget --scope machine `
    --no-upgrade --silent --disable-interactivity --accept-source-agreements `
    --accept-package-agreements *> $null
  return $LASTEXITCODE
}

function Install-AmbleDevelopmentTool([ValidateSet('node', 'git')][string]$Tool) {
  try {
    $state = Get-AmbleToolState $Tool
    if ($state -eq 'ready') {
      Write-Output 'TOOL_SETUP_ALREADY_AVAILABLE'
      return 0
    }
    if ($state -eq 'incomplete') {
      Write-Output 'TOOL_SETUP_EXISTING_INCOMPLETE'
      return 13
    }
    $winget = Get-AmbleWinget
    if (-not $winget) {
      Write-Output 'TOOL_SETUP_WINGET_UNAVAILABLE'
      return 10
    }
    $packageId = if ($Tool -eq 'node') { 'OpenJS.NodeJS.LTS' } else { 'Git.Git' }
    $code = Invoke-AmbleWinget $winget $packageId
    if ($code -eq 3010 -or $code -eq 1641) {
      Write-Output 'TOOL_SETUP_RESTART_REQUIRED'
      return 14
    }
    if ($code -ne 0) {
      Write-Output 'TOOL_SETUP_INSTALL_FAILED'
      return 11
    }
    if ((Get-AmbleToolState $Tool) -ne 'ready') {
      Write-Output 'TOOL_SETUP_NOT_DETECTED'
      return 12
    }
    Write-Output 'TOOL_SETUP_AVAILABLE'
    return 0
  } catch {
    # Installer output must never expose paths, downloaded content or raw errors.
    Write-Output 'TOOL_SETUP_FAILED'
    return 11
  }
}

if ($MyInvocation.InvocationName -ne '.') {
  if (-not $Tool) { Write-Output 'TOOL_SETUP_INVALID_REQUEST'; exit 15 }
  $result = @(Install-AmbleDevelopmentTool $Tool)
  $result | Select-Object -SkipLast 1 | Write-Output
  exit $result[-1]
}
