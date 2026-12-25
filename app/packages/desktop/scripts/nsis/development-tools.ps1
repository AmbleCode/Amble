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

function Get-AmbleRegisteredPackage([string]$PackageFullName) {
  # Empty SID is the current user, including the installer's current token.
  $manager = [Windows.Management.Deployment.PackageManager, Windows.Management.Deployment, ContentType=WindowsRuntime]::new()
  return $manager.FindPackageForUser('', $PackageFullName)
}

function ConvertTo-AmbleIntegrityTask($Operation) {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $bridge = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and
    $_.GetGenericArguments().Length -eq 1 -and $_.GetParameters().Length -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  } | Select-Object -First 1
  if (-not $bridge) { throw 'TOOL_SETUP_PACKAGE_VERIFICATION_UNAVAILABLE' }
  return $bridge.MakeGenericMethod([bool]).Invoke($null, @($Operation))
}

function Test-AmblePackageContents($Package) {
  $operation = $Package.VerifyContentIntegrityAsync()
  try {
    $task = ConvertTo-AmbleIntegrityTask $operation
    if (-not $task.Wait(15000)) { return $false }
    return $task.GetAwaiter().GetResult() -eq $true
  } finally {
    # The operation is owned by this verification attempt, never a foreign job.
    if ($operation.Status -eq 'Started') { $operation.Cancel() }
  }
}

function Test-AmblePackageIdentity($Registered, $Discovered) {
  return $Registered -and
    $Registered.Id.Name -ceq 'Microsoft.DesktopAppInstaller' -and
    $Registered.Id.PublisherId -ceq '8wekyb3d8bbwe' -and
    $Registered.Id.FullName -ceq $Discovered.PackageFullName -and
    $Registered.InstalledLocation.Path -ieq $Discovered.InstallLocation -and
    $Registered.SignatureKind.ToString() -in @('Store', 'System') -and
    $Registered.IsDevelopmentMode -eq $false -and $Registered.Status.VerifyIsOK()
}

function Test-AmbleMicrosoftPackageContents($Discovered) {
  try {
    if (-not $Discovered.PackageFullName -or -not $Discovered.InstallLocation) { return $false }
    $registered = Get-AmbleRegisteredPackage $Discovered.PackageFullName
    if (-not (Test-AmblePackageIdentity $registered $Discovered)) { return $false }
    # Integrity alone does not prove origin/status: require both independently.
    if (-not (Test-AmblePackageContents $registered)) { return $false }
    $current = Get-AmbleRegisteredPackage $Discovered.PackageFullName
    return [bool](Test-AmblePackageIdentity $current $Discovered)
  } catch {
    # Unknown API, access, identity, status, timeout and tamper all fail closed.
    return $false
  }
}

function Get-AmbleWinget {
  # Never execute winget.exe from the inherited PATH, especially when NSIS is
  # elevated. Require the installed Microsoft package and a verified executable
  # signature, or OS-verified package origin, status and content integrity.
  $packages = @(Get-AppxPackage -Name Microsoft.DesktopAppInstaller -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ceq 'Microsoft.DesktopAppInstaller' -and $_.PublisherId -ceq '8wekyb3d8bbwe' -and $_.SignatureKind -in @('Store', 'System') } |
    Sort-Object { [version]$_.Version } -Descending)
  foreach ($package in $packages) {
    $candidate = Join-Path $package.InstallLocation 'winget.exe'
    if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
    $signature = Get-AuthenticodeSignature -LiteralPath $candidate -ErrorAction SilentlyContinue
    if ($signature.Status -eq 'Valid' -and
        $signature.SignerCertificate.Subject -match '(^|,\s*)CN=Microsoft Corporation(,|$)') {
      return $candidate
    }
    if ($signature.Status -eq 'NotSigned' -and (Test-AmbleMicrosoftPackageContents $package)) {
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
