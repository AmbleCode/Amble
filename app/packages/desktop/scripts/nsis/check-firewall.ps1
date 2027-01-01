# Tells a per-user install whether to offer the private-network firewall rule for the app. It only
# reads, runs without elevation and prints needed=1 or needed=0. The installer adds the rule with
# netsh itself: nothing elevated runs from a file another program could edit.
# needed=0 when an enabled inbound rule for private or domain networks already allows the program,
# or blocks it: a block wins over an allow, and it is not the installer's to remove.
param([Parameter(Mandatory = $true)][string]$Exe)

$ErrorActionPreference = 'Stop'

try {
  $needed = 1
  foreach ($filter in @(Get-NetFirewallApplicationFilter -Program $Exe -ErrorAction SilentlyContinue)) {
    $rule = $filter | Get-NetFirewallRule -ErrorAction SilentlyContinue
    if ($rule -and "$($rule.Direction)" -eq 'Inbound' -and "$($rule.Enabled)" -eq 'True' -and
      "$($rule.Profile)" -match 'Any|Private|Domain') {
      $needed = 0
    }
  }
  Write-Output "needed=$needed"
} catch {
  Write-Output 'failed=firewall-check'
}
exit 0
