#requires -Version 7.2
# Reviewed proposal: Root supplies the selected candidate and fixture implementation.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Admit', 'Run')][string]$Mode,
  [string]$SelectionJson,
  [string]$Root
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$fixturePath = 'scripts/qualification/windows-installed-fixture.psm1'
$readinessPath = 'scripts/private-installed-upgrade-readiness.ps1'
$requiredGates = @('all-current-work', 'source', 'security', 'legal', 'payload', 'privacy', 'native', 'smoke', 'update', 'adr0064')
$retainedKinds = @('settings', 'projects', 'history', 'drafts', 'pairings')

function Assert-HostedWindows {
  if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or
      $env:RUNNER_OS -cne 'Windows' -or ![Environment]::Is64BitProcess) {
    throw 'A clean GitHub-hosted Windows x64 slot is required.'
  }
  if (!$env:RUNNER_TEMP -or !$env:GITHUB_WORKSPACE) { throw 'Runner roots are missing.' }
}

function Assert-Hex([string]$Value, [int]$Length) {
  if ($Value -cnotmatch ('^[a-f0-9]{' + $Length + '}$')) { throw 'Invalid input digest or commit.' }
}

function Assert-Keys($Value, [string[]]$Keys) {
  $actual = @($Value.PSObject.Properties.Name | Sort-Object)
  if (($actual -join ',') -cne (($Keys | Sort-Object) -join ',')) { throw 'Selection fields differ from the reviewed contract.' }
}

function Resolve-Contained([string]$Parent, [string]$Child) {
  if (!$Child -or [IO.Path]::IsPathRooted($Child) -or $Child -match '(^|[\\/])\.\.?([\\/]|$)|:|[\r\n]') {
    throw 'A contained relative path is required.'
  }
  $base = [IO.Path]::GetFullPath($Parent).TrimEnd('\', '/')
  $full = [IO.Path]::GetFullPath((Join-Path $base $Child))
  if (!$full.StartsWith($base + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Path escapes the owned root.'
  }
  # Check every existing ancestor; lexical containment alone does not reject junctions.
  $cursor = $full
  while ($cursor) {
    if (Test-Path -LiteralPath $cursor) {
      $item = Get-Item -LiteralPath $cursor -Force
      if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Reparse paths are not admitted.' }
    }
    $next = [IO.Path]::GetDirectoryName($cursor)
    if ($next -eq $cursor) { break }
    $cursor = $next
  }
  return $full
}

function Assert-File([string]$Path, [string]$Sha256, [long]$Bytes = -1) {
  Assert-Hex $Sha256 64
  $item = Get-Item -LiteralPath $Path -Force
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
    throw 'Expected an ordinary file.'
  }
  if ($Bytes -ge 0 -and $item.Length -ne $Bytes) { throw 'Input size differs.' }
  if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Sha256) {
    throw 'Input digest differs.'
  }
}

function Assert-Unsigned([string]$Path) {
  if ([string](Get-AuthenticodeSignature -LiteralPath $Path).Status -cne 'NotSigned') {
    throw 'Exact NotSigned status is required.'
  }
}

function Write-NewJson([string]$Path, $Value) {
  $bytes = [Text.Encoding]::UTF8.GetBytes(($Value | ConvertTo-Json -Depth 30) + "`n")
  $stream = [IO.File]::Open($Path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
}

function Read-SelectionJson([string]$Json) {
  $value = $Json | ConvertFrom-Json -Depth 30
  # Newer PowerShell versions automatically deserialize timestamp strings as dates.
  # Validate the exact wire spelling on every supported PowerShell version.
  $document = [Text.Json.JsonDocument]::Parse($Json)
  try { $value.windowExpiresUtc = $document.RootElement.GetProperty('windowExpiresUtc').GetString() }
  finally { $document.Dispose() }
  return $value
}

function Assert-Selection($Value) {
  Assert-Keys $Value @('schemaVersion', 'approval', 'source', 'version', 'slot', 'windowExpiresUtc', 'producer', 'candidateReceipt', 'helpers', 'prerequisites')
  Assert-Keys $Value.producer @('runId', 'artifactId', 'evidenceArtifactId')
  Assert-Keys $Value.candidateReceipt @('path', 'sha256')
  Assert-Keys $Value.helpers @('fixtureSha256', 'readinessSha256')
  if ($Value.schemaVersion -ne 1 -or $Value.approval -cne 'Root-selected-current-work-and-runner-slot') {
    throw 'Explicit publisher selection is required.'
  }
  Assert-Hex $Value.source 40
  if ($Value.windowExpiresUtc -cnotmatch '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$' -or
      [DateTimeOffset]::Parse($Value.windowExpiresUtc) -le [DateTimeOffset]::UtcNow) { throw 'The publisher runner window has expired or is missing.' }
  if ($Value.version -cnotmatch '^\d+\.\d+\.\d+(?:-test\.\d+)?$' -or
      $Value.slot -cnotmatch '^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$') { throw 'Invalid version or slot.' }
  foreach ($field in @('runId', 'artifactId', 'evidenceArtifactId')) {
    if ([string]$Value.producer.$field -cnotmatch '^[1-9][0-9]*$') { throw 'Immutable artifact/run IDs are required.' }
  }
  if ($Value.producer.artifactId -eq $Value.producer.evidenceArtifactId) { throw 'Artifact identities must be distinct.' }
  Assert-Hex $Value.candidateReceipt.sha256 64
  [void](Resolve-Contained $env:RUNNER_TEMP $Value.candidateReceipt.path)
  foreach ($field in @('fixtureSha256', 'readinessSha256')) { Assert-Hex $Value.helpers.$field 64 }
  if (@($Value.prerequisites).Count -ne $requiredGates.Count) { throw 'All prerequisite receipts are required.' }
  foreach ($gate in $requiredGates) {
    $rows = @($Value.prerequisites | Where-Object { $_.gate -ceq $gate })
    if ($rows.Count -ne 1 -or $rows[0].source -cne $Value.source) { throw 'Prerequisite source or coverage differs.' }
    Assert-Keys $rows[0] @('gate', 'source', 'path', 'sha256')
    Assert-Hex $rows[0].sha256 64
    [void](Resolve-Contained $env:RUNNER_TEMP $rows[0].path)
  }
  # Imported module code comes only from reviewed checked-out source, never an artifact.
  Assert-File (Resolve-Contained $env:GITHUB_WORKSPACE $fixturePath) $Value.helpers.fixtureSha256
  Assert-File (Resolve-Contained $env:GITHUB_WORKSPACE $readinessPath) $Value.helpers.readinessSha256
  # Qualify executable fixture interfaces before any artifact API or download.
  # The present module refuses absent interfaces; an approval Boolean cannot bypass it.
  $fixture = Import-Module (Resolve-Contained $env:GITHUB_WORKSPACE $fixturePath) -PassThru -Force
  if (!$fixture.ExportedCommands.ContainsKey('Invoke-AmbleWindowsFixturePhase')) { throw 'Fixture driver interface is missing.' }
  $preflight = & $fixture { param($ctx) Invoke-AmbleWindowsFixturePhase -Phase preflight -Context $ctx } @{ source = $Value.source; providerLaunchAllowed = $false }
  if ($null -eq $preflight -or $preflight.passed -ne $true) { throw 'Fixture preflight did not qualify every required interface.' }
}

Assert-HostedWindows
if ($Mode -eq 'Admit') {
  $admissionStarted = [DateTime]::UtcNow
  $admitted = $false
  $leaf = 'amble-installed-' + $env:GITHUB_RUN_ID + '-' + $env:GITHUB_RUN_ATTEMPT + '-' + [Guid]::NewGuid().ToString('N')
  $Root = Resolve-Contained $env:RUNNER_TEMP $leaf
  if (Test-Path -LiteralPath $Root) { throw 'A fresh root is required.' }
  [void][IO.Directory]::CreateDirectory($Root)
  foreach ($child in @('artifacts', 'producer-evidence', 'evidence', 'fixtures', 'process-temp')) {
    [void][IO.Directory]::CreateDirectory((Resolve-Contained $Root $child))
  }
  "WIN_QUAL_ROOT=$Root" | Add-Content -LiteralPath $env:GITHUB_ENV
  try {
  if (!$SelectionJson -or [Text.Encoding]::UTF8.GetByteCount($SelectionJson) -gt 65536) { throw 'Bounded publisher selection JSON is required.' }
  $selection = Read-SelectionJson $SelectionJson
  Assert-Selection $selection
  if (!$env:GH_TOKEN -or $env:GITHUB_REPOSITORY -cne 'AmbleCode/Amble') { throw 'Release repository artifact reader context is required.' }
  $headers = @{ Authorization = 'Bearer ' + $env:GH_TOKEN; Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28' }
  $api = 'https://api.github.com/repos/' + $env:GITHUB_REPOSITORY + '/actions/'
  $run = Invoke-RestMethod -Uri ($api + 'runs/' + $selection.producer.runId) -Headers $headers
  if ($run.head_sha -cne $selection.source -or $run.status -cne 'completed' -or $run.conclusion -cne 'success') {
    throw 'Producer is not a successful exact-source run.'
  }
  foreach ($id in @($selection.producer.artifactId, $selection.producer.evidenceArtifactId)) {
    $artifact = Invoke-RestMethod -Uri ($api + 'artifacts/' + $id) -Headers $headers
    if ($artifact.expired -or [string]$artifact.workflow_run.id -cne [string]$selection.producer.runId -or
        $artifact.workflow_run.head_sha -cne $selection.source) { throw 'Artifact/run/source binding differs.' }
  }
  Write-NewJson (Join-Path $Root 'selection.json') $selection
  Write-NewJson (Join-Path $Root 'owner.json') @{ runId = $env:GITHUB_RUN_ID; attempt = $env:GITHUB_RUN_ATTEMPT; source = $selection.source; slot = $selection.slot; selectionSha256 = (Get-FileHash -LiteralPath (Join-Path $Root 'selection.json') -Algorithm SHA256).Hash.ToLowerInvariant() }
  @("WIN_QUAL_RUN=$($selection.producer.runId)", "WIN_QUAL_ARTIFACT=$($selection.producer.artifactId)", "WIN_QUAL_EVIDENCE=$($selection.producer.evidenceArtifactId)") | Add-Content -LiteralPath $env:GITHUB_ENV
  $admitted = $true
  } finally {
    Write-NewJson (Join-Path $Root 'admission.json') @{ startedUtc = $admissionStarted.ToString('o'); finishedUtc = [DateTime]::UtcNow.ToString('o'); durationSeconds = ([DateTime]::UtcNow - $admissionStarted).TotalSeconds; admitted = $admitted; inputSha256 = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes([string]$SelectionJson))).ToLowerInvariant() }
  }
  return
}

$Root = Resolve-Contained $env:RUNNER_TEMP ([IO.Path]::GetRelativePath($env:RUNNER_TEMP, $Root))
$owner = Get-Content -LiteralPath (Join-Path $Root 'owner.json') -Raw | ConvertFrom-Json
if ($owner.runId -cne $env:GITHUB_RUN_ID -or $owner.attempt -cne $env:GITHUB_RUN_ATTEMPT) { throw 'Runner ownership differs.' }
Assert-File (Join-Path $Root 'selection.json') $owner.selectionSha256
$selection = Read-SelectionJson (Get-Content -LiteralPath (Join-Path $Root 'selection.json') -Raw)
if ($selection.source -cne $owner.source -or $selection.slot -cne $owner.slot) { throw 'Admitted selection identity changed.' }
Assert-Selection $selection
$evidence = Resolve-Contained $Root 'evidence'
$producerEvidence = Resolve-Contained $Root 'producer-evidence'
foreach ($gate in $selection.prerequisites) { Assert-File (Resolve-Contained $producerEvidence $gate.path) $gate.sha256 }
$receiptPath = Resolve-Contained $producerEvidence $selection.candidateReceipt.path
Assert-File $receiptPath $selection.candidateReceipt.sha256
$candidate = Get-Content -LiteralPath $receiptPath -Raw | ConvertFrom-Json -Depth 30
if ($candidate.source.commit -cne $selection.source -or $candidate.candidate.version -cne $selection.version -or
    $candidate.publication -cne 'never' -or $candidate.candidate.signing -cne 'NotSigned' -or
    $candidate.candidate.payload.passed -ne $true) { throw 'Candidate audit binding differs.' }

function Candidate-Artifact([string]$Name) {
  $rows = @($candidate.candidate.artifacts | Where-Object { $_.name -ceq $Name })
  if ($rows.Count -ne 1) { throw 'Candidate artifact identity is not unique.' }
  Assert-Hex $rows[0].sha256 64
  if ($rows[0].bytes -le 0) { throw 'Empty candidate artifact.' }
  return $rows[0]
}

$installerName = 'Amble-Setup-' + $selection.version + '-x64.exe'
$installerIdentity = Candidate-Artifact $installerName
$finalInstaller = Resolve-Contained (Join-Path $Root 'artifacts') $installerName
Assert-File $finalInstaller $installerIdentity.sha256 $installerIdentity.bytes
Assert-Unsigned $finalInstaller
$exeIdentity = Candidate-Artifact 'win-unpacked/Amble.exe'
$asarIdentity = Candidate-Artifact 'win-unpacked/resources/app.asar'
$module = Import-Module (Resolve-Contained $env:GITHUB_WORKSPACE $fixturePath) -PassThru -Force
if (!$module.ExportedCommands.ContainsKey('Invoke-AmbleWindowsFixturePhase')) { throw 'Fixture driver interface is missing.' }
$phases = [Collections.Generic.List[object]]::new()
$started = [DateTime]::UtcNow
$context = @{ root = $Root; fixtureRoot = (Resolve-Contained $Root 'fixtures'); evidence = $evidence; source = $selection.source; version = $selection.version; baselineSource = '62f37556615b42c100fa5efb11812acea1cfdbdb'; providerLaunchAllowed = $false; readinessScript = (Resolve-Contained $env:GITHUB_WORKSPACE $readinessPath); readinessSha256 = $selection.helpers.readinessSha256 }
$phaseIndex = 0
$completed = $false

function Phase([string]$Name, [scriptblock]$Action) {
  $script:phaseIndex++
  $begin = [DateTime]::UtcNow
  $record = [ordered]@{ phase = $Name; startedUtc = $begin.ToString('o'); result = 'FAIL'; details = $null }
  try { $record.details = & $Action; $record.result = 'PASS'; return $record.details }
  catch { $record.failureType = $_.Exception.GetType().FullName; throw }
  finally {
    $record.finishedUtc = [DateTime]::UtcNow.ToString('o')
    $record.durationSeconds = ([DateTime]::UtcNow - $begin).TotalSeconds
    $phases.Add($record)
    Write-NewJson (Join-Path $evidence ('{0:d2}-{1}.json' -f $script:phaseIndex, $Name)) $record
  }
}

function Fixture([string]$Name) {
  $result = & $module { param($phase, $ctx) Invoke-AmbleWindowsFixturePhase -Phase $phase -Context $ctx } $Name $context
  if ($null -eq $result -or $result.passed -ne $true) { throw ('Fixture phase failed: ' + $Name) }
  return $result
}

function Assert-Retention($Before, $After) {
  foreach ($kind in $retainedKinds) {
    Assert-Hex $Before.$kind 64
    Assert-Hex $After.$kind 64
    if ($Before.$kind -cne $After.$kind) { throw ('Retained synthetic state changed: ' + $kind) }
  }
}

function Assert-Readiness($Result) {
  $path = Resolve-Contained $evidence $Result.readinessReceipt.path
  Assert-File $path $Result.readinessReceipt.sha256
  $ready = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json -Depth 20
  if ($ready.installed -ne $true -or $ready.installerExitCode -ne 0 -or
      $ready.ready -ne $true -or $ready.outcome -cne 'ready' -or
      $ready.last.desktop.process -cne 'present' -or $ready.last.desktop.window -cne 'visible') {
    throw 'Installed readiness or visible desktop is unconfirmed.'
  }
  foreach ($key in @('home', 'serverId', 'daemonNode', 'daemonVersion', 'localDaemon', 'connectedDaemon', 'agentId', 'agentCwd', 'agentArchived')) {
    if ($ready.last.fields.$key -cne 'match') { throw 'Installed readiness identity differs.' }
  }
}

function Assert-Peers($Result) {
  $ids = @('previous-previous', 'previous-current', 'current-previous', 'current-current')
  if (@($Result.peerCases).Count -ne $ids.Count) { throw 'Peer matrix is incomplete.' }
  foreach ($id in $ids) {
    $rows = @($Result.peerCases | Where-Object { $_.id -ceq $id })
    if ($rows.Count -ne 1) { throw 'Peer matrix identity differs.' }
    $row = $rows[0]
    Assert-File (Resolve-Contained $evidence $row.receipt.path) $row.receipt.sha256
    foreach ($key in @('savedPairing', 'savedConnection', 'agentAuthorization', 'conversationOnly', 'draftsRetained')) {
      if ($row.$key -ne $true) { throw 'An ordinary peer workflow was not retained.' }
    }
    if ($id -in @('previous-current', 'current-previous')) {
      if ((@($row.modesVerified | Sort-Object) -join ',') -cne 'both,files') { throw 'Both file modes require denial evidence.' }
      Assert-Hex $row.beforeFilesSha256 64
      if ($row.fileWrites -ne 0 -or $row.beforeFilesSha256 -cne $row.afterFilesSha256 -or $row.nativeFileRewindCalls -ne 0) {
        throw 'Mixed-peer denial does not establish zero writes.'
      }
      if ($id -eq 'previous-current' -and ($row.requestFrames -ne 0 -or $row.errorCode -cne 'REWIND_PREVIEW_UNSUPPORTED' -or $row.updateTarget -cne 'connected-computer')) {
        throw 'Previous-host refusal or update guidance differs.'
      }
      if ($id -eq 'current-previous' -and ($row.errorCode -cne 'REWIND_REVIEW_REQUIRED' -or $row.updateTarget -cne 'this-device' -or $row.confirmedZeroWording -ne $true)) {
        throw 'Previous-client refusal or zero-write guidance differs.'
      }
    }
    if ($id -eq 'current-current') {
      if ((@($row.modesVerified | Sort-Object) -join ',') -cne 'both,files') { throw 'Both protected file modes require evidence.' }
      foreach ($key in @('reviewRequired', 'replayDenied', 'authorityDenied', 'staleDenied', 'newerDraftRetained', 'confirmedZeroWording', 'partialCountAccurate', 'unknownRemainsUnknown')) {
        if ($row.$key -ne $true) { throw 'Protected restoration coverage is incomplete.' }
      }
      if ($row.nativeFileRewindCalls -ne 0) { throw 'A legacy native-write fallback was invoked.' }
    }
  }
}

function Run-Owned([string]$Exe, [string]$Arguments, [int]$TimeoutSeconds = 180) {
  $process = $null
  $executableSha256 = (Get-FileHash -LiteralPath $Exe -Algorithm SHA256).Hash.ToLowerInvariant()
  $info = [Diagnostics.ProcessStartInfo]::new()
  $info.FileName = $Exe
  $info.Arguments = $Arguments
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.WorkingDirectory = $Root
  $info.Environment.Clear()
  foreach ($key in @('SystemRoot', 'WINDIR', 'SystemDrive', 'ComSpec', 'PATH', 'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)')) {
    $value = [Environment]::GetEnvironmentVariable($key)
    if ($value) { $info.Environment[$key] = $value }
  }
  $info.Environment['TEMP'] = Resolve-Contained $Root 'process-temp'
  $info.Environment['TMP'] = $info.Environment['TEMP']
  $info.Environment['AMBLE_HOME'] = Resolve-Contained $context.fixtureRoot 'installer-daemon-home'
  $info.Environment['PASEO_HOME'] = $info.Environment['AMBLE_HOME']
  $info.Environment['PASEO_ELECTRON_USER_DATA_DIR'] = Resolve-Contained $context.fixtureRoot 'installer-user-data'
  try {
    $process = [Diagnostics.Process]::Start($info)
    $birth = $process.StartTime.ToUniversalTime().ToString('o')
    $pidOwned = $process.Id
    Write-NewJson (Join-Path $evidence ('process-' + [Guid]::NewGuid().ToString('N') + '.json')) @{ pid = $pidOwned; birthUtc = $birth; executable = [IO.Path]::GetRelativePath($Root, $Exe); executableSha256 = $executableSha256; owner = $owner; phase = $script:phaseIndex }
    if (!$process.WaitForExit($TimeoutSeconds * 1000)) {
      $observed = Get-Process -Id $pidOwned -ErrorAction Stop
      if ($observed.StartTime.ToUniversalTime().ToString('o') -cne $birth -or
          ![string]::Equals($observed.Path, $Exe, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Owned process cancellation identity is unconfirmed.'
      }
      # Only this exact recorded process is eligible here. The fixture owner's
      # observer must account for and stop each separately identified descendant.
      $process.Kill()
      if (!$process.WaitForExit(5000)) { throw 'Owned process cancellation is unconfirmed.' }
      throw 'Owned process exceeded its deadline.'
    }
    if ($process.ExitCode -ne 0) { throw ('Owned process exit ' + $process.ExitCode) }
    return @{ pid = $pidOwned; birthUtc = $birth; executableSha256 = $executableSha256; exitCode = $process.ExitCode }
  } finally { if ($process) { $process.Dispose() } }
}

function Install([string]$Installer, [string]$InstallRoot, [bool]$Upgrade) {
  $InstallRoot = Resolve-Contained $Root ([IO.Path]::GetRelativePath($Root, $InstallRoot))
  # NSIS /D consumes the final unquoted tail. The hosted runner path must be unambiguous.
  if ($InstallRoot -match '[\s"&|<>^%!]' -or (!$Upgrade -and (Test-Path -LiteralPath $InstallRoot))) {
    throw 'Install destination is not a fresh, safely representable owned NSIS path.'
  }
  if ([string]::Equals($Installer, $finalInstaller, [StringComparison]::OrdinalIgnoreCase)) {
    Assert-File $Installer $installerIdentity.sha256 $installerIdentity.bytes
  } else {
    Assert-File $Installer 'ed69375752d719be80725de143f6a13d472005ea5f86515ee41a4572c49712b3' 223484493
  }
  Assert-Unsigned $Installer
  return Run-Owned $Installer ('/S /currentuser /D=' + $InstallRoot)
}

function Installed([string]$InstallRoot, [bool]$Final) {
  # ADR-0092 and the Amble rename: the 0.1.6 baseline holds Lyre Foundation.exe; the final candidate holds Amble.exe.
  $exe = Resolve-Contained $InstallRoot $(if ($Final) { 'Amble.exe' } else { 'Lyre Foundation.exe' })
  $asar = Resolve-Contained $InstallRoot 'resources/app.asar'
  Assert-Unsigned $exe
  if ($Final) { Assert-File $exe $exeIdentity.sha256 $exeIdentity.bytes; Assert-File $asar $asarIdentity.sha256 $asarIdentity.bytes }
  $expected = $(if ($Final) { $selection.version } else { '0.1.6' })
  if ((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -cne $expected) { throw 'Installed product version differs.' }
  return @{ version = $expected; signing = 'NotSigned'; exeSha256 = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant(); asarSha256 = (Get-FileHash -LiteralPath $asar -Algorithm SHA256).Hash.ToLowerInvariant() }
}

function Uninstall([string]$InstallRoot) {
  $InstallRoot = Resolve-Contained $Root ([IO.Path]::GetRelativePath($Root, $InstallRoot))
  $items = @(Get-ChildItem -LiteralPath $InstallRoot -File -Filter 'Uninstall*.exe')
  if ($items.Count -ne 1) { throw 'Exactly one owned uninstaller is required.' }
  $exe = Resolve-Contained $InstallRoot $items[0].Name
  Assert-Unsigned $exe
  $result = Run-Owned $exe '/S'
  $deadline = [DateTime]::UtcNow.AddSeconds(30)
  $applications = @('Amble.exe', 'Lyre.exe', 'Lyre Foundation.exe') | ForEach-Object { Join-Path $InstallRoot $_ }
  while ((@($applications | Where-Object { Test-Path -LiteralPath $_ }).Count -gt 0) -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 250 }
  if (@($applications | Where-Object { Test-Path -LiteralPath $_ }).Count -gt 0) { throw 'Installed application remains after uninstall.' }
  return $result
}

try {
  [void](Phase 'clean-target' { Fixture 'assert-clean-target' })
  $previous = Resolve-Contained $Root 'baseline-v016.exe'
  [void](Phase 'baseline-acquisition' {
    Invoke-WebRequest -Uri 'https://github.com/AmbleCode/amble-releases/releases/download/v0.1.6/Amble-Foundation-Setup-0.1.6-x64.exe' -OutFile $previous
    Assert-File $previous 'ed69375752d719be80725de143f6a13d472005ea5f86515ee41a4572c49712b3' 223484493
    Assert-Unsigned $previous
    @{ source = $context.baselineSource; version = '0.1.6'; sha256 = 'ed69375752d719be80725de143f6a13d472005ea5f86515ee41a4572c49712b3'; signing = 'NotSigned' }
  })
  $context.installRoot = Resolve-Contained $Root 'fresh-install'
  [void](Phase 'fresh-install' { Install $finalInstaller $context.installRoot $false })
  [void](Phase 'fresh-payload' { Installed $context.installRoot $true })
  [void](Phase 'fresh-installed-smoke' {
    $result = Fixture 'fresh-installed-smoke'
    Assert-Readiness $result
    $result
  })
  [void](Phase 'fresh-stop-owned' { Fixture 'stop-owned' })
  [void](Phase 'fresh-uninstall' { Uninstall $context.installRoot })
  [void](Phase 'fresh-uninstall-semantics' { Fixture 'fresh-uninstall-semantics' })
  $context.installRoot = Resolve-Contained $Root 'upgrade-install'
  [void](Phase 'baseline-install' { Install $previous $context.installRoot $false })
  $context.baselinePayload = Phase 'baseline-payload' { Installed $context.installRoot $false }
  $before = Phase 'seed-previous-and-observe' { Fixture 'seed-previous-and-observe' }
  $context.before = $before
  [void](Phase 'baseline-stop-owned' { Fixture 'stop-owned' })
  [void](Phase 'upgrade-install' { Install $finalInstaller $context.installRoot $true })
  [void](Phase 'upgrade-payload' { Installed $context.installRoot $true })
  [void](Phase 'upgrade-readiness-and-retention' {
    $after = Fixture 'upgrade-readiness-and-retention'
    Assert-Readiness $after
    Assert-Retention $before.retained $after.retained
    if ($after.desktopWindow -cne 'visible') { throw 'Visible installed desktop was not observed.' }
    $after
  })
  [void](Phase 'installed-effects-and-peers' {
    $result = Fixture 'installed-effects-and-peers'
    Assert-Peers $result
    $result
  })
  [void](Phase 'upgrade-stop-owned' { Fixture 'stop-owned' })
  [void](Phase 'upgrade-uninstall' { Uninstall $context.installRoot })
  [void](Phase 'uninstall-retention' {
    $after = Fixture 'uninstall-retention'
    Assert-Retention $before.retained $after.retained
    $after
  })
  $completed = $true
} finally {
  $cleanupConfirmed = $false
  try {
    [void](Phase 'final-stop-owned' { Fixture 'stop-owned' })
    $cleanupConfirmed = $true
  } finally {
    Write-NewJson (Join-Path $evidence 'completion.json') @{
      schemaVersion = 1; startedUtc = $started.ToString('o'); finishedUtc = [DateTime]::UtcNow.ToString('o')
      source = $selection.source; version = $selection.version; slot = $selection.slot
      candidateReceiptSha256 = $selection.candidateReceipt.sha256
      completed = ($completed -and $cleanupConfirmed); cleanupConfirmed = $cleanupConfirmed
      phases = $phases; classification = 'Hosted Windows Server 2025 mechanics only; no physical Windows 11/VDD/Android acceptance'
      preserved = 'All fixture/evidence files remain until ephemeral runner disposal; no recursive filesystem cleanup'
    }
  }
}
