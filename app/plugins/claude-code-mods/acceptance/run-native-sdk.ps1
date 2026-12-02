param(
    [Parameter(Mandatory = $true)][string]$ClaudeExecutable,
    [Parameter(Mandatory = $true)][string]$ExecutableSha256,
    [string]$NodeExecutable = (Get-Command node -ErrorAction Stop).Source,
    [string]$OutputDirectory = (Join-Path (Get-Location) 'artifacts/claude-mods-native-20261002')
)
$ErrorActionPreference = 'Stop'
$modsBinary = (Resolve-Path -LiteralPath $ClaudeExecutable).Path
$modsNode = (Resolve-Path -LiteralPath $NodeExecutable).Path
if ((Get-FileHash -LiteralPath $modsBinary -Algorithm SHA256).Hash -ne $ExecutableSha256) { throw 'PROBE_EXECUTABLE_HASH_MISMATCH' }
$modsVersion = [version](Get-Item -LiteralPath $modsBinary).VersionInfo.ProductVersion
if ($modsVersion -lt [version]'2.1.287') { throw 'PROBE_EXECUTABLE_VERSION_UNSUPPORTED' }
$modsOutput = [IO.Path]::GetFullPath($OutputDirectory)
$null = New-Item -ItemType Directory -Path $modsOutput -Force
$modsWork = Join-Path $modsOutput ('work-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $modsWork
$modsReport = Join-Path $modsOutput 'native-sdk-result.json'
$modsSystemRoot = $env:SystemRoot
if (-not $modsSystemRoot) { throw 'PROBE_SYSTEM_ROOT_MISSING' }
# Explicit environment block: no inherited credentials, provider settings or user PATH.
$modsEnv = [ordered]@{
    APPDATA = $modsWork; HOME = $modsWork; LOCALAPPDATA = $modsWork
    LYRE_MODS_JOB_SUPERVISED = '1'
    PATH = ((Split-Path -Parent $modsNode), (Split-Path -Parent $modsBinary), (Join-Path $modsSystemRoot 'System32'), $modsSystemRoot) -join ';'
    SystemRoot = $modsSystemRoot; TEMP = $modsWork; TMP = $modsWork; USERPROFILE = $modsWork
}
$modsEnvBlock = (($modsEnv.GetEnumerator() | Sort-Object Key | ForEach-Object { $_.Key + '=' + $_.Value }) -join "`0") + "`0`0"
$modsResult = $null
$modsFailure = $null
try {
    # Run the harness only in its allocated native acceptance slot.
    Add-Type -Path (Join-Path $PSScriptRoot 'windows-job.cs')
    # Retain the same mutable result even if Run throws during Job cleanup.
    $modsResult = New-Object 'ClaudeModsAcceptanceJob+Result'
    $modsArgs = @((Join-Path $PSScriptRoot 'native-sdk.mjs'), $modsBinary, $modsWork, $modsReport)
    [ClaudeModsAcceptanceJob]::Run($modsNode, $modsArgs, $modsWork, $modsEnvBlock, 180000, $modsResult)
    if (-not $modsResult.ExitObserved -or $modsResult.TimedOut -or $modsResult.ExitCode -ne 0 -or -not $modsResult.CleanupVerified) { throw 'PROBE_ACCEPTANCE_FAILED_SEE_RECEIPT' }
} catch {
    $modsFailure = $_.Exception.Message
    throw
} finally {
    $modsExitObserved = $null -ne $modsResult -and $modsResult.ExitObserved
    $modsExitCode = $null
    if ($modsExitObserved) { $modsExitCode = $modsResult.ExitCode }
    $modsCleanupVerified = $null -ne $modsResult -and $modsResult.CleanupVerified
    # Persist actual exit independently of cleanup/acceptance, including Run throws.
    # SDK phase JSON is a separate artifact and never substitutes for this observation.
    $modsReceipt = [ordered]@{
        executable = $modsBinary; sha256 = $ExecutableSha256.ToLowerInvariant(); peVersion = $modsVersion.ToString()
        exitObserved = [bool]$modsExitObserved; exitCode = $modsExitCode
        timedOut = if ($null -ne $modsResult) { $modsResult.TimedOut } else { $null }
        executionFailure = if ($null -ne $modsResult) { $modsResult.ExecutionFailure } else { $null }
        cleanupVerified = [bool]$modsCleanupVerified
        cleanupFailure = if ($null -ne $modsResult) { $modsResult.CleanupFailure } else { $null }
        supervisorFailure = $modsFailure; failed = $null -ne $modsFailure -or -not $modsCleanupVerified -or -not $modsExitObserved
        workDirectory = $modsWork; homeRetained = $true; homeCleanupFailure = $null; report = $modsReport
    }
    $modsReceiptPath = Join-Path $modsOutput 'supervisor-receipt.json'
    $modsReceipt | ConvertTo-Json | Set-Content -LiteralPath $modsReceiptPath -Encoding utf8
    if ($modsCleanupVerified) {
        $modsResolvedWork = [IO.Path]::GetFullPath($modsWork)
        if ([IO.Path]::GetDirectoryName($modsResolvedWork) -ne $modsOutput -or -not [IO.Path]::GetFileName($modsResolvedWork).StartsWith('work-')) { throw 'PROBE_CLEANUP_TARGET_INVALID' }
        try {
            Remove-Item -LiteralPath $modsResolvedWork -Recurse -Force
            $modsReceipt.homeRetained = $false
        } catch {
            $modsReceipt.homeCleanupFailure = $_.Exception.Message
            $modsReceipt.failed = $true
            throw
        } finally {
            $modsReceipt | ConvertTo-Json | Set-Content -LiteralPath $modsReceiptPath -Encoding utf8
        }
    }
    # On unconfirmed cleanup retain the private directory for explicit diagnosis.
}
