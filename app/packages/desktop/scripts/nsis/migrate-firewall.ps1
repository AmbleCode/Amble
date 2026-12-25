# ADR-0092 and the 2026-11-06 Amble rename: Windows Firewall allow rules are keyed by program
# path. When the desktop executable changes from "Amble Foundation.exe" or "Amble.exe" to
# "Amble.exe" (the installer runs this once per older name), an inbound allow rule the user
# created (usually by answering the first-listen prompt) no longer matches the program, and
# Windows asks again. A standard user cannot answer for the owner LAN listener, so direct LAN
# connections can stay blocked until an administrator allows the new program.
#
# This script mirrors an EXISTING enabled inbound allow rule for -OldExe onto -NewExe, with
# the same profiles, protocol and ports. It never creates a rule when none existed for the
# old program (the user never allowed it), never widens an existing rule, never touches the
# old rule, and does nothing unless it runs elevated (an all-users install). A per-user
# install is not elevated: the prompt appears once on the next Owner LAN listen and the
# release notes say so. A failure never blocks the installer.
param(
  [Parameter(Mandatory = $true)][string]$OldExe,
  [Parameter(Mandatory = $true)][string]$NewExe
)

$ErrorActionPreference = 'Stop'

# A caller (the offline tests) may define Test-Elevated first; the installer never does.
if (-not (Test-Path -LiteralPath Function:\Test-Elevated)) {
  function Test-Elevated {
    $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  }
}

function Get-ProgramRules([string]$Program) {
  $filters = @(Get-NetFirewallApplicationFilter -Program $Program -ErrorAction SilentlyContinue)
  foreach ($filter in $filters) {
    $rule = $filter | Get-NetFirewallRule -ErrorAction SilentlyContinue
    if ($rule) { $rule }
  }
}

try {
  if (-not (Get-Command Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue)) {
    Write-Output 'skipped=firewall-cmdlets-unavailable'
    exit 0
  }
  $allowed = @(Get-ProgramRules $OldExe | Where-Object {
    "$($_.Enabled)" -eq 'True' -and "$($_.Direction)" -eq 'Inbound' -and "$($_.Action)" -eq 'Allow'
  })
  if ($allowed.Count -eq 0) {
    Write-Output 'skipped=no-existing-allow-rule'
    exit 0
  }
  if (-not (Test-Elevated)) {
    Write-Output 'skipped=not-elevated'
    exit 0
  }
  $existing = @(Get-ProgramRules $NewExe | Where-Object {
    "$($_.Enabled)" -eq 'True' -and "$($_.Direction)" -eq 'Inbound' -and "$($_.Action)" -eq 'Allow'
  })
  $created = 0
  foreach ($rule in $allowed) {
    $port = $rule | Get-NetFirewallPortFilter -ErrorAction SilentlyContinue
    $protocol = if ($port -and $port.Protocol) { "$($port.Protocol)" } else { 'Any' }
    $profile = "$($rule.Profile)"
    $already = @($existing | Where-Object {
      "$($_.Profile)" -eq $profile -and
      ((($_ | Get-NetFirewallPortFilter -ErrorAction SilentlyContinue).Protocol) -eq $protocol)
    })
    if ($already.Count -gt 0) { continue }
    $arguments = @{
      DisplayName = 'Amble'
      Direction   = 'Inbound'
      Action      = 'Allow'
      Program     = $NewExe
      Profile     = $profile
      Protocol    = $protocol
    }
    if ($port -and $protocol -ne 'Any' -and "$($port.LocalPort)" -and "$($port.LocalPort)" -ne 'Any') {
      $arguments.LocalPort = @($port.LocalPort)
    }
    [void](New-NetFirewallRule @arguments)
    $created++
  }
  Write-Output "created=$created"
  exit 0
} catch {
  Write-Output 'failed=firewall-migration'
  exit 0
}
