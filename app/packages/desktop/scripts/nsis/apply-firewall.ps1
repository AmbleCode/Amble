# ISS-006: a fresh executable path makes Windows ask "Do you want to allow public and private
# networks to access this app?" at the first non-loopback listen (Owner LAN pairing, mDNS,
# WebRTC UDP). Until someone answers, direct LAN is blocked, and the modal sits over the app.
#
# This script owns ONE inbound allow rule per installed executable, keyed by program path:
#   -Action Add     removes this script's own rules and any inbound BLOCK rule for the programs
#                   (Windows writes block rules when its own prompt is dismissed, and they win
#                   over an allow), then adds "Amble" inbound allow, Program=<exe>,
#                   Profile=Private,Domain (never Public, no port or any-program rule).
#   -Action Remove  removes every inbound rule for the programs: they are being uninstalled.
#   -Action CheckAdd / CheckRemove  print needed=1 or needed=0. Reads need no elevation.
# The rule was named "Lyre" before the 2026-11-06 Amble rename; -LegacyRuleName covers it.
# -Exe takes one string per program or several joined with "|": Windows PowerShell passes a
# comma list given to -File as one string. A rule for another program is never touched.
# Changes need elevation (an all-users install, or one UAC prompt). A failure never blocks the
# installer: output is one `key=value` line, exit 0.
param(
  [Parameter(Mandatory = $true)][ValidateSet('Add', 'Remove', 'CheckAdd', 'CheckRemove')][string]$Action,
  [Parameter(Mandatory = $true)][string[]]$Exe,
  [string]$RuleName = 'Amble',
  [string[]]$LegacyRuleName = @('Lyre'),
  [string]$Profile = 'Private,Domain'
)

$ErrorActionPreference = 'Stop'

$OwnRuleNames = @($RuleName) + @($LegacyRuleName)

# A caller (the offline tests) may define Test-Elevated first; the installer never does.
if (-not (Test-Path -LiteralPath Function:\Test-Elevated)) {
  function Test-Elevated {
    $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  }
}

$programs = @($Exe | ForEach-Object { $_ -split '\|' } | Where-Object { $_ })

function Get-InboundRules([string]$Program) {
  foreach ($filter in @(Get-NetFirewallApplicationFilter -Program $Program -ErrorAction SilentlyContinue)) {
    $rule = $filter | Get-NetFirewallRule -ErrorAction SilentlyContinue
    if ($rule -and "$($rule.Direction)" -eq 'Inbound') { $rule }
  }
}

try {
  if (-not (Get-Command New-NetFirewallRule -ErrorAction SilentlyContinue)) {
    Write-Output 'skipped=firewall-cmdlets-unavailable'
    exit 0
  }
  if ($Action -eq 'CheckAdd') {
    # Needed when an installed program has no allow rule, or a block rule overrides it.
    $needed = 0
    foreach ($program in $programs) {
      if (-not (Test-Path -LiteralPath $program)) { continue }
      $rules = @(Get-InboundRules $program)
      $allowed = @($rules | Where-Object { "$($_.Action)" -eq 'Allow' }).Count
      $blocked = @($rules | Where-Object { "$($_.Action)" -eq 'Block' }).Count
      if ($allowed -eq 0 -or $blocked -gt 0) { $needed = 1 }
    }
    Write-Output "needed=$needed"
    exit 0
  }
  if ($Action -eq 'CheckRemove') {
    $needed = 0
    foreach ($program in $programs) { if (@(Get-InboundRules $program).Count) { $needed = 1 } }
    Write-Output "needed=$needed"
    exit 0
  }
  if (-not (Test-Elevated)) {
    Write-Output 'skipped=not-elevated'
    exit 0
  }
  $removed = 0
  $created = 0
  $ownNames = @($RuleName) + @($LegacyRuleName)
  foreach ($program in $programs) {
    foreach ($rule in @(Get-InboundRules $program)) {
      $own = $ownNames -contains "$($rule.DisplayName)"
      if ($Action -eq 'Remove' -or $own -or "$($rule.Action)" -eq 'Block') {
        $rule | Remove-NetFirewallRule -ErrorAction Stop
        $removed++
      }
    }
    # Add only for an executable that exists; the older names are absent after migration.
    if ($Action -eq 'Add' -and (Test-Path -LiteralPath $program)) {
      [void](New-NetFirewallRule -DisplayName $RuleName -Direction Inbound -Action Allow `
        -Program $program -Profile ($Profile -split ',') -Protocol Any)
      $created++
    }
  }
  Write-Output "removed=$removed created=$created"
  exit 0
} catch {
  Write-Output 'failed=firewall-rule'
  exit 0
}
