param(
  [Parameter(Mandatory = $true)][string]$InstallDir,
  [string]$PreviousInstallDir = '',
  [string]$PerUserInstallDir = '',
  [ValidateRange(0, 2147483647)][int]$InstallerProcessId = 0,
  [string]$InstallerPath = '',
  [ValidateRange(100, 30000)][int]$WindowCloseTimeoutMs = 30000,
  # Quitting stops the background host first, which can take minutes on a slow computer.
  # Once the windows have closed, wait this long for the processes. Nothing is force-killed.
  [ValidateRange(100, 180000)][int]$ProcessExitTimeoutMs = 180000,
  [ValidateRange(100, 20000)][int]$CliStopTimeoutMs = 20000,
  # How long inspect waits for the installation to become free before refusing.
  [ValidateRange(0, 180000)][int]$ExitWaitMs = 0,
  [string]$BlockedReportPath = '',
  [Parameter(Mandatory = $true)][ValidateSet('inspect', 'stop')][string]$Action
)

$ErrorActionPreference = 'Stop'

# The desktop executable is Amble.exe (renamed 2026-11-06). An install being upgraded from a
# Lyre build is still running Lyre.exe, one from 0.1.9 or earlier Lyre Foundation.exe (ADR-0092),
# and an Amble.exe install can be reinstalled over. Accept all three until at least 2027-10-27.
$DesktopExecutableNames = @('Amble.exe', 'Lyre.exe', 'Lyre Foundation.exe')

function Initialize-LongPath {
  if ('LyreInstallerPaths' -as [type]) { return }
  Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class LyreInstallerPaths {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern uint GetLongPathNameW(string shortPath, System.Text.StringBuilder longPath, uint length);
}
'@
}

# A user name longer than eight characters makes Windows hand out 8.3 TEMP paths
# such as C:\Users\LYRETE~1\... while the process list reports the long form.
# Compare both sides in long form. A path that does not exist keeps its
# unresolved leaf and expands the nearest existing parent.
function ConvertTo-LongPath([string]$Path) {
  $full = [System.IO.Path]::GetFullPath($Path)
  if ($full.IndexOf('~') -lt 0) { return $full }
  Initialize-LongPath
  $builder = New-Object System.Text.StringBuilder 32768
  $length = [LyreInstallerPaths]::GetLongPathNameW($full, $builder, [uint32]$builder.Capacity)
  if ($length -gt 0 -and $length -lt $builder.Capacity) { return $builder.ToString() }
  $parent = [System.IO.Path]::GetDirectoryName($full)
  if (-not $parent) { return $full }
  return Join-Path (ConvertTo-LongPath $parent) ([System.IO.Path]::GetFileName($full))
}

function Get-InstalledProcesses {
  $roots = @($InstallDir, $PreviousInstallDir, $PerUserInstallDir) |
    Where-Object { $_ -ne '' } |
    ForEach-Object { (ConvertTo-LongPath $_).TrimEnd('\') + '\' } |
    Select-Object -Unique
  $inventory = @(Get-CimInstance -ClassName Win32_Process)
  $installerPids = @()
  if ($InstallerProcessId -gt 0) {
    # Only the exact requesting NSIS instance is exempt. An arbitrary PID, a
    # similarly named executable or another installer is still a blocker.
    $caller = @($inventory | Where-Object { $_.ProcessId -eq $InstallerProcessId })
    if ($InstallerPath -eq '' -or $caller.Count -ne 1 -or
        -not [string]::Equals((ConvertTo-LongPath $caller[0].Path), (ConvertTo-LongPath $InstallerPath),
          [System.StringComparison]::OrdinalIgnoreCase)) { Fail 'SHUTDOWN_CHECK_FAILED' }
    $ancestorId = $PID
    $foundCaller = $false
    for ($depth = 0; $depth -lt 16; $depth++) {
      $ancestor = @($inventory | Where-Object { $_.ProcessId -eq $ancestorId })
      if ($ancestor.Count -ne 1) { break }
      $ancestorId = $ancestor[0].ParentProcessId
      if ($ancestorId -eq $InstallerProcessId) { $foundCaller = $true; break }
      if (-not $ancestorId) { break }
    }
    if (-not $foundCaller) { Fail 'SHUTDOWN_CHECK_FAILED' }
    $installerPids += $InstallerProcessId
  } elseif ($InstallerPath -ne '') { Fail 'SHUTDOWN_CHECK_FAILED' }
  @($inventory | Where-Object {
    $candidate = if ($_.Path) { ConvertTo-LongPath $_.Path } else { $_.Path }
    $installerPids -notcontains $_.ProcessId -and $candidate -and @($roots | Where-Object {
      $candidate.StartsWith($_, [System.StringComparison]::OrdinalIgnoreCase)
    }).Count -gt 0
  })
}

function Fail([string]$Message) {
  [Console]::Write($Message)
  exit 2
}

# Names and process ids only: command lines can carry secrets. A silent update shows
# nothing, so this file is the only record of what kept it from installing.
function Write-BlockedReport($Processes) {
  if ($BlockedReportPath -eq '') { return }
  try {
    [void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($BlockedReportPath))
    $names = ($Processes | ForEach-Object { '{0} ({1})' -f $_.Name, $_.ProcessId }) -join ', '
    Set-Content -LiteralPath $BlockedReportPath -Encoding UTF8 -Value (
      '{0} Update not installed. Still running from the installation: {1}' -f
        [DateTime]::UtcNow.ToString('o'), $names)
  } catch {
    # The report is diagnostic only and never changes the outcome.
  }
}

function Initialize-WindowCloser {
  if ((Get-Command Request-DesktopWindowClose -ErrorAction SilentlyContinue) -and
      (Get-Command Test-DesktopWindows -ErrorAction SilentlyContinue) -and
      (Get-Command Test-OpenDesktopWindows -ErrorAction SilentlyContinue)) { return }
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class LyreInstallerWindows {
  private delegate bool EnumWindow(IntPtr handle, IntPtr state);
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindow callback, IntPtr state);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint processId);
  [DllImport("user32.dll")] private static extern bool IsWindowEnabled(IntPtr handle);
  [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr handle, uint command);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr handle, System.Text.StringBuilder name, int length);
  [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr handle, uint message, IntPtr wParam, IntPtr lParam);
  public static bool HasDesktopWindows(uint targetPid) {
    bool found = false;
    EnumWindows((handle, state) => {
      uint owner;
      GetWindowThreadProcessId(handle, out owner);
      if (owner != targetPid) return true;
      var name = new System.Text.StringBuilder(128);
      GetClassName(handle, name, name.Capacity);
      if (name.ToString() == "Chrome_WidgetWin_1") { found = true; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr handle);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr handle);
  private static readonly System.Collections.Generic.Dictionary<IntPtr, uint> shown =
    new System.Collections.Generic.Dictionary<IntPtr, uint>();
  // Open means on screen, or seen on screen earlier and not destroyed since, as when
  // a window hides to the tray. A quitting app has neither.
  public static bool HasOpenDesktopWindows(uint targetPid) {
    EnumWindows((handle, state) => {
      uint owner;
      GetWindowThreadProcessId(handle, out owner);
      if (owner != targetPid || !IsWindowVisible(handle)) return true;
      var name = new System.Text.StringBuilder(128);
      GetClassName(handle, name, name.Capacity);
      if (name.ToString() == "Chrome_WidgetWin_1") shown[handle] = owner;
      return true;
    }, IntPtr.Zero);
    foreach (var window in shown) {
      uint owner;
      if (window.Value != targetPid || !IsWindow(window.Key)) continue;
      GetWindowThreadProcessId(window.Key, out owner);
      if (owner == targetPid) return true;
    }
    return false;
  }
  public static int CloseDesktopWindows(uint targetPid) {
    int requested = 0;
    EnumWindows((handle, state) => {
      uint owner;
      GetWindowThreadProcessId(handle, out owner);
      var name = new System.Text.StringBuilder(128);
      GetClassName(handle, name, name.Capacity);
      // Modal and native confirmation dialogs have an owner or a different
      // window class. Leave them open so Electron can honor their decision.
      if (owner == targetPid && IsWindowEnabled(handle) &&
          GetWindow(handle, 4) == IntPtr.Zero && name.ToString() == "Chrome_WidgetWin_1" &&
          PostMessage(handle, 0x0010, IntPtr.Zero, IntPtr.Zero)) requested++;
      return true;
    }, IntPtr.Zero);
    return requested;
  }
}
'@
  function script:Test-DesktopWindows([int]$ProcessId) {
    [LyreInstallerWindows]::HasDesktopWindows([uint32]$ProcessId)
  }
  function script:Test-OpenDesktopWindows([int]$ProcessId) {
    [LyreInstallerWindows]::HasOpenDesktopWindows([uint32]$ProcessId)
  }
  function script:Request-DesktopWindowClose([int]$ProcessId) {
    [LyreInstallerWindows]::CloseDesktopWindows([uint32]$ProcessId)
  }
}

function Stop-MatchingDaemon([string]$Cli, [string]$DaemonHome) {
  # A hung CLI cannot hold the installer indefinitely. A timed-out attempt leaves
  # the old installation intact; the final process check still fences extraction.
  $arguments = '/d /s /c ""{0}" daemon stop --home "{1}" --json"' -f $Cli, $DaemonHome
  $command = Start-Process -FilePath $env:ComSpec -ArgumentList $arguments -PassThru -WindowStyle Hidden
  try {
    if (-not $command.WaitForExit($CliStopTimeoutMs)) {
      # The only process tree eligible for forced cleanup is the CLI wrapper
      # launched above. Leaving it alive could stop the host after Cancel.
      if (-not $command.HasExited) {
        $taskkill = Join-Path $env:SystemRoot 'System32\taskkill.exe'
        & $taskkill /PID $command.Id /T /F 2>$null | Out-Null
        if ($LASTEXITCODE -ne 0 -or -not $command.WaitForExit(3000)) {
          Fail 'HOST_STOP_CANCEL_FAILED'
        }
      }
      Fail 'HOST_STOP_TIMEOUT'
    }
    if ($command.ExitCode -ne 0) {
      Fail 'HOST_STOP_FAILED'
    }
  } finally {
    $command.Dispose()
  }
}

try {
  Initialize-WindowCloser
  $running = @(Get-InstalledProcesses)
  if ($running.Count -eq 0) { exit 0 }
  if ($Action -eq 'inspect') {
    # The app starts its updater before it quits, so its own processes are usually
    # still exiting here. Waiting never closes or stops anything.
    $deadline = [DateTime]::UtcNow.AddMilliseconds($ExitWaitMs)
    while ([DateTime]::UtcNow -lt $deadline) {
      Start-Sleep -Milliseconds 500
      $running = @(Get-InstalledProcesses)
      if ($running.Count -eq 0) { exit 0 }
    }
    Write-BlockedReport $running
    Fail 'Amble is running from this installation.'
  }

  # Identify desktop roots by actual Electron windows. Node-backed workers can
  # share the desktop executable without --type= or node-entrypoint-runner.js.
  $desktopPids = @($running | Where-Object {
    $DesktopExecutableNames -contains $_.Name -and (Test-DesktopWindows -ProcessId $_.ProcessId)
  } | ForEach-Object { $_.ProcessId })
  if ($desktopPids.Count -gt 0) {
    $started = [DateTime]::UtcNow
    $windowDeadline = $started.AddMilliseconds($WindowCloseTimeoutMs)
    $exitDeadline = $started.AddMilliseconds($ProcessExitTimeoutMs)
    do {
      # Look before asking, so a window that closes at once was still seen open.
      foreach ($desktopPid in $desktopPids) { [void](Test-OpenDesktopWindows -ProcessId $desktopPid) }
      foreach ($main in @($running | Where-Object { $desktopPids -contains $_.ProcessId })) {
        [void](Request-DesktopWindowClose -ProcessId $main.ProcessId)
      }
      Start-Sleep -Milliseconds 500
      $running = @(Get-InstalledProcesses)
      $newDesktopPids = @($running | Where-Object {
        $DesktopExecutableNames -contains $_.Name -and (Test-DesktopWindows -ProcessId $_.ProcessId)
      } | ForEach-Object { $_.ProcessId })
      $desktopPids = @($desktopPids + $newDesktopPids | Select-Object -Unique)
      $desktopStillRunning = @($running | Where-Object { $desktopPids -contains $_.ProcessId })
      # A window that stays open may hold a prompt or unsaved work: report it soon.
      $open = @($desktopStillRunning | Where-Object { Test-OpenDesktopWindows -ProcessId $_.ProcessId })
      $deadline = if ($open.Count -gt 0) { $windowDeadline } else { $exitDeadline }
    } while ($desktopStillRunning.Count -gt 0 -and [DateTime]::UtcNow -lt $deadline)
    if ($desktopStillRunning.Count -gt 0) {
      Fail 'WINDOW_CLOSE_TIMEOUT'
    }
  }

  # The daemon runs from ~/.amble, or from ~/.lyre-foundation where an upgrade kept that home.
  foreach ($homeName in @('.amble', '.lyre-foundation')) {
    $daemonHome = Join-Path $env:USERPROFILE $homeName
    $lockPath = Join-Path $daemonHome 'lyre.pid'
    if (-not (Test-Path -LiteralPath $lockPath)) {
      $lockPath = Join-Path $daemonHome 'paseo.pid'
    }
    if (-not (Test-Path -LiteralPath $lockPath)) { continue }
    # A stale, unreadable lock in one home must not hide the other.
    try { $lock = Get-Content -LiteralPath $lockPath -Raw | ConvertFrom-Json } catch { continue }
    $supervisor = @($running | Where-Object {
      $_.ProcessId -eq $lock.pid -and
      $_.CommandLine -match 'supervisor-entrypoint\.js'
    })
    if ($supervisor.Count -eq 1 -and $lock.desktopManaged -eq $true) {
      $cli = Join-Path (Split-Path -Path $supervisor[0].Path -Parent) 'resources\bin\paseo.cmd'
      if (-not (Test-Path -LiteralPath $cli)) {
        Fail 'HOST_CLI_MISSING'
      }
      Stop-MatchingDaemon -Cli $cli -DaemonHome $daemonHome
      break
    }
  }

  # Electron child processes and the CLI itself can linger briefly after the
  # supervisor exits. Never force-kill them or enter the old uninstaller busy.
  $deadline = [DateTime]::UtcNow.AddMilliseconds($ProcessExitTimeoutMs)
  do {
    if (@(Get-InstalledProcesses).Count -eq 0) { exit 0 }
    Start-Sleep -Milliseconds 500
  } while ([DateTime]::UtcNow -lt $deadline)
  Fail 'PROCESS_STILL_RUNNING'
} catch {
  Fail 'SHUTDOWN_CHECK_FAILED'
}
