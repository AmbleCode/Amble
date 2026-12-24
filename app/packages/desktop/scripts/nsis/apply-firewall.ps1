# ISS-006: a fresh executable path makes Windows ask "Do you want to allow public and private
# networks to access this app?" at the first non-loopback listen (Owner LAN pairing, mDNS,
# WebRTC UDP). Until someone answers, direct LAN is blocked, and the modal sits over the app.
#
# This script owns ONE inbound allow rule per installed executable, keyed by program path:
#   -Action Add     removes this script's own rules for the given programs, then adds
#                   "Amble" inbound allow, Program=<exe>, Profile=Private,Domain (no port,
#                   no any-program rule). Remove-then-add makes an upgrade idempotent.
#   -Action Remove  removes the rules named -RuleName whose program is one of -Exe.
# The rule was named "Amble" before the 2026-11-06 Amble rename. Rules carrying a name in
# -LegacyRuleName are this script's own older rules and are removed and counted like the
# current ones, so an upgrade leaves one rule, not two. Nothing else is touched.
# It never touches a rule with another name or another program, and it does nothing unless
# elevated (an all-users install, or the single UAC prompt of an interactive per-user
# install). A failure never blocks the installer: output is one `key=value` line, exit 0.
param(
  [Parameter(Mandatory = $true)][ValidateSet('Add', 'Remove', 'Check')][string]$Action,
  [Parameter(Mandatory = $true)][string[]]$Exe,
  [string]$RuleName = 'Amble',
  [string[]]$LegacyRuleName = @('Amble'),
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

function Remove-OwnRules([string]$Program) {
  $removed = 0
  $filters = @(Get-NetFirewallApplicationFilter -Program $Program -ErrorAction SilentlyContinue)
  foreach ($filter in $filters) {
    $rule = $filter | Get-NetFirewallRule -ErrorAction SilentlyContinue
    if ($rule -and $OwnRuleNames -contains "$($rule.DisplayName)") {
      $rule | Remove-NetFirewallRule -ErrorAction Stop
      $removed++
    }
  }
  $removed
}

try {
  if (-not (Get-Command New-NetFirewallRule -ErrorAction SilentlyContinue)) {
    Write-Output 'skipped=firewall-cmdlets-unavailable'
    exit 0
  }
  if ($Action -eq 'Check') {
    # Reads need no elevation. Lets a per-user install skip the UAC prompt when the rule
    # already exists (Add: all present; Remove: none present).
    $present = 0
    foreach ($program in $Exe) {
      foreach ($filter in @(Get-NetFirewallApplicationFilter -Program $program -ErrorAction SilentlyContinue)) {
        $rule = $filter | Get-NetFirewallRule -ErrorAction SilentlyContinue
        if ($rule -and $OwnRuleNames -contains "$($rule.DisplayName)") { $present++ }
      }
    }
    Write-Output "present=$present"
    exit 0
  }
  if (-not (Test-Elevated)) {
    Write-Output 'skipped=not-elevated'
    exit 0
  }
  $removed = 0
  $created = 0
  foreach ($program in $Exe) {
    $removed += Remove-OwnRules $program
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
