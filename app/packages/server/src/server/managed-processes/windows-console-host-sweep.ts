import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Logger } from "pino";
import { windowsPowerShellSystemPath, windowsTaskkillPath } from "../../utils/windows-tree-kill.js";

const execFileAsync = promisify(execFile);

export const CONSOLE_HOST_MAX_AGE_MS = 60 * 60 * 1000;
export const CONSOLE_HOST_SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const PROCESS_LIST_TIMEOUT_MS = 15_000;
const PROCESS_LIST_MAX_BUFFER = 8 * 1024 * 1024;
const TASKKILL_TIMEOUT_MS = 5_000;
const CREATION_TIME_SKEW_MS = 2_000;

export const CONSOLE_HOST_IMAGE_NAMES = new Set(["conhost.exe", "openconsole.exe"]);

export interface WindowsProcessSnapshot {
  pid: number;
  parentPid: number;
  name: string;
  creationTimeMs: number | null;
  sessionId?: number | null;
  /**
   * PID of the console host reported by `NtQueryInformationProcess(ProcessConsoleHostProcess)`
   * (`0` when unattached, `null` or `undefined` when unavailable / access denied).
   */
  consoleHostPid?: number | null;
}

export interface ConsoleHostSweepResult {
  scanned: number;
  terminated: number;
}

export interface ConsoleHostSweepDeps {
  platform?: NodeJS.Platform;
  now?: () => number;
  maxAgeMs?: number;
  listProcesses?: () => Promise<WindowsProcessSnapshot[]>;
  terminateProcess?: (pid: number) => Promise<void>;
}

/**
 * Return PIDs of `conhost.exe` / `openconsole.exe` processes that are strictly older
 * than `maxAgeMs`, whose parent process is gone (including PID reuse), and that are
 * proven to have no live attached console client, sibling child, or descendant.
 * Fail-closed: if console-host attachment cannot be verified for the host or for a
 * newer same-session process, the host is skipped.
 */
export function selectOrphanedConsoleHostPids(
  processes: readonly WindowsProcessSnapshot[],
  nowMs: number,
  maxAgeMs: number = CONSOLE_HOST_MAX_AGE_MS,
): number[] {
  const byPid = new Map<number, WindowsProcessSnapshot>();
  const attachedHostPids = new Set<number>();
  const liveChildCounts = new Map<number, number>();

  for (const proc of processes) {
    if (!Number.isInteger(proc.pid) || proc.pid <= 0) continue;
    byPid.set(proc.pid, proc);
    if (Number.isInteger(proc.parentPid) && proc.parentPid > 4) {
      liveChildCounts.set(proc.parentPid, (liveChildCounts.get(proc.parentPid) ?? 0) + 1);
    }
    if (typeof proc.consoleHostPid === "number" && proc.consoleHostPid > 4) {
      attachedHostPids.add(proc.consoleHostPid);
    }
  }

  return processes
    .filter(
      (proc) =>
        isOldProbedConsoleHost(proc, nowMs, maxAgeMs) &&
        !hasLiveParent(proc, byPid) &&
        // Never touch a console host if it has live children, if its dead creator has another
        // live child (the host itself counts as one), or if any process is attached to it.
        !liveChildCounts.has(proc.pid) &&
        (liveChildCounts.get(proc.parentPid) ?? 0) <= 1 &&
        !attachedHostPids.has(proc.pid) &&
        !processes.some((other) => mayBeUnprovableClient(other, proc)),
    )
    .map((proc) => proc.pid);
}

type ProbedConsoleHost = WindowsProcessSnapshot & { creationTimeMs: number };

/** Old enough, a console host image, and with proven attachment telemetry (fail closed otherwise). */
function isOldProbedConsoleHost(
  proc: WindowsProcessSnapshot,
  nowMs: number,
  maxAgeMs: number,
): proc is ProbedConsoleHost {
  if (!Number.isInteger(proc.pid) || proc.pid <= 4) return false;
  if (!Number.isInteger(proc.parentPid) || proc.parentPid <= 4) return false;
  if (!CONSOLE_HOST_IMAGE_NAMES.has(proc.name.toLowerCase())) return false;
  if (proc.creationTimeMs === null || !Number.isFinite(proc.creationTimeMs)) return false;
  if (nowMs - proc.creationTimeMs <= maxAgeMs) return false;
  return typeof proc.consoleHostPid === "number";
}

/** A parent that started after the host is a reused PID; an unknown start time counts as live. */
function hasLiveParent(
  proc: ProbedConsoleHost,
  byPid: ReadonlyMap<number, WindowsProcessSnapshot>,
): boolean {
  const parent = byPid.get(proc.parentPid);
  if (!parent) return false;
  return parent.creationTimeMs === null || parent.creationTimeMs <= proc.creationTimeMs;
}

/**
 * A same-session (or unknown-session) live process started near or after the host whose console
 * attachment could not be queried (e.g. elevated or protected). Fail closed on any of these.
 */
function mayBeUnprovableClient(other: WindowsProcessSnapshot, host: ProbedConsoleHost): boolean {
  if (other.pid === host.pid || other.pid <= 4) return false;
  if (typeof other.consoleHostPid === "number") return false;
  const otherSession = other.sessionId ?? null;
  const hostSession = host.sessionId ?? null;
  if (otherSession !== null && hostSession !== null && otherSession !== hostSession) return false;
  return (
    other.creationTimeMs === null ||
    !Number.isFinite(other.creationTimeMs) ||
    other.creationTimeMs >= host.creationTimeMs - CREATION_TIME_SKEW_MS
  );
}

function parseWindowsProcessSnapshotList(rawJson: string): WindowsProcessSnapshot[] {
  const trimmed = rawJson.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed) as unknown;
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  const entries: WindowsProcessSnapshot[] = [];

  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const pid = record.pid;
    const parentPid = record.parentPid;
    const name = record.name;
    const creationTimeMs = record.creationTimeMs;
    const sessionId = record.sessionId;
    const consoleHostPid = record.consoleHostPid;
    if (
      typeof pid !== "number" ||
      !Number.isInteger(pid) ||
      typeof parentPid !== "number" ||
      !Number.isInteger(parentPid) ||
      typeof name !== "string" ||
      !name
    ) {
      continue;
    }
    entries.push({
      pid,
      parentPid,
      name,
      creationTimeMs:
        typeof creationTimeMs === "number" && Number.isFinite(creationTimeMs)
          ? creationTimeMs
          : null,
      sessionId: typeof sessionId === "number" && Number.isInteger(sessionId) ? sessionId : null,
      consoleHostPid:
        typeof consoleHostPid === "number" && Number.isInteger(consoleHostPid)
          ? consoleHostPid
          : null,
    });
  }

  return entries;
}

async function defaultListWindowsProcesses(): Promise<WindowsProcessSnapshot[]> {
  // Query `ProcessConsoleHostProcess` (49) via in-memory P/Invoke (`DefinePInvokeMethod`, avoiding
  // `Add-Type` / `csc.exe` and avoiding `AttachConsole` side effects on foreign processes).
  const script = [
    "$consoleHelper = $null",
    "$buf = [IntPtr]::Zero",
    "$is64 = [IntPtr]::Size -eq 8",
    "try {",
    "  $asm = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'AmbleConsoleProbe'), 'Run')",
    "  $mod = $asm.DefineDynamicModule('M')",
    "  $tb = $mod.DefineType('N', 'Public,Abstract,Sealed')",
    "  $m1 = $tb.DefinePInvokeMethod('NtQueryInformationProcess', 'ntdll.dll', 'Public,Static', 'Standard', [int], @([IntPtr], [int], [IntPtr], [int], [IntPtr]), 'Winapi', 'Auto')",
    "  $m1.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)",
    "  $m2 = $tb.DefinePInvokeMethod('OpenProcess', 'kernel32.dll', 'Public,Static', 'Standard', [IntPtr], @([uint32], [bool], [int]), 'Winapi', 'Auto')",
    "  $m2.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)",
    "  $m3 = $tb.DefinePInvokeMethod('CloseHandle', 'kernel32.dll', 'Public,Static', 'Standard', [bool], @([IntPtr]), 'Winapi', 'Auto')",
    "  $m3.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)",
    "  $consoleHelper = $tb.CreateType()",
    "  $buf = [Runtime.InteropServices.Marshal]::AllocHGlobal([IntPtr]::Size)",
    "} catch { $consoleHelper = $null }",
    "try {",
    "  Get-CimInstance Win32_Process | ForEach-Object {",
    "    $pPid = [int]$_.ProcessId",
    "    $cHostPid = $null",
    "    if ($consoleHelper -and $pPid -gt 4) {",
    "      $h = [IntPtr]::Zero",
    "      try {",
    "        $h = $consoleHelper::OpenProcess(0x1000, $false, $pPid)",
    "        if ($h -ne [IntPtr]::Zero) {",
    "          if ($is64) { [Runtime.InteropServices.Marshal]::WriteInt64($buf, 0) } else { [Runtime.InteropServices.Marshal]::WriteInt32($buf, 0) }",
    "          $st = $consoleHelper::NtQueryInformationProcess($h, 49, $buf, [IntPtr]::Size, [IntPtr]::Zero)",
    "          if ($st -eq 0) {",
    "            $raw = if ($is64) { [Runtime.InteropServices.Marshal]::ReadInt64($buf) } else { [int64][Runtime.InteropServices.Marshal]::ReadInt32($buf) }",
    "            $cHostPid = [int]($raw -band (-bnot 3L))",
    "          }",
    "        }",
    "      } finally {",
    "        if ($h -ne [IntPtr]::Zero) { $null = $consoleHelper::CloseHandle($h) }",
    "      }",
    "    }",
    "    [PSCustomObject]@{",
    "      pid = $pPid",
    "      parentPid = [int]$_.ParentProcessId",
    "      name = $_.Name",
    "      creationTimeMs = if ($_.CreationDate) { [DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds() } else { $null }",
    "      sessionId = [int]$_.SessionId",
    "      consoleHostPid = $cHostPid",
    "    }",
    "  } | ConvertTo-Json -Compress",
    "} finally {",
    "  if ($buf -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::FreeHGlobal($buf) }",
    "}",
  ].join("\n");

  const { stdout } = await execFileAsync(
    windowsPowerShellSystemPath(),
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      windowsHide: true,
      timeout: PROCESS_LIST_TIMEOUT_MS,
      maxBuffer: PROCESS_LIST_MAX_BUFFER,
      encoding: "utf8",
    },
  );
  return parseWindowsProcessSnapshotList(stdout);
}

async function defaultTerminateConsoleHost(pid: number): Promise<void> {
  try {
    await execFileAsync(windowsTaskkillPath(), ["/PID", String(pid), "/F"], {
      windowsHide: true,
      timeout: TASKKILL_TIMEOUT_MS,
    });
  } catch (error) {
    const code =
      error instanceof Error && "code" in error ? (error as { code?: unknown }).code : undefined;
    if (code === 128) return;
    throw error;
  }
}

export async function sweepOrphanedWindowsConsoleHosts(
  deps: ConsoleHostSweepDeps = {},
): Promise<ConsoleHostSweepResult> {
  if ((deps.platform ?? process.platform) !== "win32") {
    return { scanned: 0, terminated: 0 };
  }

  const listProcesses = deps.listProcesses ?? defaultListWindowsProcesses;
  const terminateProcess = deps.terminateProcess ?? defaultTerminateConsoleHost;
  const nowMs = (deps.now ?? Date.now)();
  const maxAgeMs = deps.maxAgeMs ?? CONSOLE_HOST_MAX_AGE_MS;

  const processes = await listProcesses();
  const orphanPids = selectOrphanedConsoleHostPids(processes, nowMs, maxAgeMs);

  let terminated = 0;
  for (const pid of orphanPids) {
    try {
      await terminateProcess(pid);
      terminated++;
    } catch {
      // Best-effort cleanup; remaining orphans are retried on the next sweep.
    }
  }

  return { scanned: processes.length, terminated };
}

export function startWindowsConsoleHostSweep(
  options: { logger: Logger; intervalMs?: number } & ConsoleHostSweepDeps,
): { dispose(): void } {
  if ((options.platform ?? process.platform) !== "win32") {
    return { dispose() {} };
  }

  let disposed = false;
  let activeSweep: Promise<void> | null = null;

  const runSweep = (): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (activeSweep) return activeSweep;
    activeSweep = sweepOrphanedWindowsConsoleHosts(options)
      .then((result) => {
        if (result.terminated > 0) {
          options.logger.info(result, "Swept orphaned Windows console host processes");
        }
        return undefined;
      })
      .catch((error) => {
        options.logger.debug({ err: error }, "Windows console host sweep failed");
      })
      .finally(() => {
        activeSweep = null;
      });
    return activeSweep;
  };

  void runSweep();
  const intervalMs = options.intervalMs ?? CONSOLE_HOST_SWEEP_INTERVAL_MS;
  const timer = setInterval(() => {
    void runSweep();
  }, intervalMs);
  timer.unref?.();

  return {
    dispose() {
      disposed = true;
      clearInterval(timer);
    },
  };
}
