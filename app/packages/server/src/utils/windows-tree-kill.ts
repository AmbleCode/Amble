import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const TASKKILL_TIMEOUT_MS = 5_000;
const WIN_QUERY_TIMEOUT_MS = 5_000;
const MAX_TASKKILL_ATTEMPTS = 3;
const TIMESTAMP_SKEW_MS = 2_000;

export interface WindowsProcessExecResult {
  stdout: string;
  stderr: string;
}

export type WindowsExecFile = (
  command: string,
  args: string[],
  options: { windowsHide: true; timeout: number; encoding?: BufferEncoding; maxBuffer?: number },
) => Promise<WindowsProcessExecResult>;

const defaultWindowsExecFile: WindowsExecFile = async (command, args, options) => {
  const result = await execFileAsync(command, args, {
    windowsHide: options.windowsHide,
    timeout: options.timeout,
    encoding: options.encoding ?? "utf8",
    ...(options.maxBuffer !== undefined ? { maxBuffer: options.maxBuffer } : {}),
  });
  return {
    stdout: String(result.stdout ?? ""),
    stderr: String(result.stderr ?? ""),
  };
};

export function windowsTaskkillPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.win32.join(
    env.SystemRoot ?? env.SYSTEMROOT ?? "C:\\Windows",
    "System32",
    "taskkill.exe",
  );
}

export function windowsPowerShellSystemPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.win32.join(
    env.SystemRoot ?? env.SYSTEMROOT ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
}

/**
 * Terminate a Windows process tree via `taskkill.exe` with `windowsHide: true`
 * and `shell: false`, avoiding `tree-kill`'s un-hidden `cmd.exe` shell.
 */
export async function killWindowsProcessTree(
  pid: number,
  deps: { platform?: NodeJS.Platform; exec?: WindowsExecFile; env?: NodeJS.ProcessEnv } = {},
): Promise<void> {
  if ((deps.platform ?? process.platform) !== "win32") return;
  if (!Number.isInteger(pid) || pid <= 0) return;

  const exec = deps.exec ?? defaultWindowsExecFile;
  const taskkill = windowsTaskkillPath(deps.env);

  for (let attempt = 0; attempt < MAX_TASKKILL_ATTEMPTS; attempt++) {
    try {
      await exec(taskkill, ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        timeout: TASKKILL_TIMEOUT_MS,
      });
      return;
    } catch (error) {
      if (error instanceof Error && "killed" in error && error.killed === true) throw error;
      const code =
        error instanceof Error && "code" in error ? (error as { code?: unknown }).code : undefined;
      if (code === 128) return;
      // A descendant can exit during tree enumeration; retry before giving up.
      if (code !== 1 || attempt === MAX_TASKKILL_ATTEMPTS - 1) throw error;
    }
  }
}

interface ChildLifespanRecord {
  spawnedAtMs: number;
  exitedAtMs?: number;
}

const childLifespans = new WeakMap<object, ChildLifespanRecord>();

export function recordChildSpawnTimestamp(child: object, nowMs: number = Date.now()): void {
  if (!childLifespans.has(child)) {
    childLifespans.set(child, { spawnedAtMs: nowMs });
  }
}

export function recordChildExitTimestamp(child: object, nowMs: number = Date.now()): void {
  const existing = childLifespans.get(child);
  if (existing) {
    existing.exitedAtMs ??= nowMs;
  } else {
    childLifespans.set(child, { spawnedAtMs: nowMs, exitedAtMs: nowMs });
  }
}

export function readChildLifespan(child: object): ChildLifespanRecord | undefined {
  return childLifespans.get(child);
}

/**
 * Clean up any live Windows processes whose `ParentProcessId` still points to an
 * already-exited parent PID, bounded by the parent's known spawn/exit window to
 * guard against PID reuse.
 */
export async function reapWindowsOrphanedDescendants(
  parentPid: number,
  lifespan: ChildLifespanRecord,
  deps: { platform?: NodeJS.Platform; exec?: WindowsExecFile; env?: NodeJS.ProcessEnv } = {},
): Promise<number[]> {
  if ((deps.platform ?? process.platform) !== "win32") return [];
  if (!Number.isInteger(parentPid) || parentPid <= 4) return [];

  const minMs = lifespan.spawnedAtMs - TIMESTAMP_SKEW_MS;
  const maxMs = (lifespan.exitedAtMs ?? Date.now()) + TIMESTAMP_SKEW_MS;
  const exec = deps.exec ?? defaultWindowsExecFile;
  const powershell = windowsPowerShellSystemPath(deps.env);

  const script = [
    `$p = ${parentPid};`,
    `$min = ${minMs};`,
    `$max = ${maxMs};`,
    'Get-CimInstance Win32_Process -Filter "ParentProcessId = $p" | ForEach-Object {',
    "  if ($_.CreationDate) {",
    "    $t = [DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds();",
    "    if ($t -ge $min -and $t -le $max) { [int]$_.ProcessId }",
    "  }",
    "} | ConvertTo-Json -Compress",
  ].join(" ");

  let stdout = "";
  try {
    const result = await exec(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
      windowsHide: true,
      timeout: WIN_QUERY_TIMEOUT_MS,
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
    });
    stdout = result.stdout.trim();
  } catch {
    return [];
  }

  if (!stdout) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return [];
  }

  const rawPids = Array.isArray(parsed) ? parsed : [parsed];
  const candidatePids = rawPids.filter(
    (value): value is number =>
      typeof value === "number" && Number.isInteger(value) && value > 4 && value !== parentPid,
  );

  const killed: number[] = [];
  for (const childPid of candidatePids) {
    try {
      await killWindowsProcessTree(childPid, deps);
      killed.push(childPid);
    } catch {
      // Best-effort cleanup of orphaned descendants.
    }
  }
  return killed;
}
