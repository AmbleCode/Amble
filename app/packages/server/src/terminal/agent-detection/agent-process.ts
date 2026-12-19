// Adapted from Herdr v0.9.5 src/platform/ foreground-process detection
// (Apache-2.0, see ./herdr/NOTICE.md). Modified by Amble Contributors: reads
// one shared process snapshot for Amble node-pty shells.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { windowsPowerShellPath } from "../../server/managed-processes/managed-processes.js";
import { agentIdFromCommandLine, type DetectedAgentId } from "./agents.js";

const execFileAsync = promisify(execFile);
const PROCESS_SCAN_TIMEOUT_MS = 5_000;
const PROCESS_SNAPSHOT_TTL_MS = 2_000;
const PROCESS_SNAPSHOT_MAX_BUFFER = 32 * 1024 * 1024;

export interface ProcessInfo {
  pid: number;
  ppid: number;
  pgid: number;
  tpgid: number;
  name: string;
  commandLine: string | null;
}

export interface ForegroundAgentMatch {
  agent: DetectedAgentId;
  process: ProcessInfo;
}

export interface ProcessSnapshotSource {
  snapshot(): Promise<readonly ProcessInfo[]>;
}

interface WindowsProcessRow {
  ProcessId?: unknown;
  ParentProcessId?: unknown;
  Name?: unknown;
  CommandLine?: unknown;
}

export function parsePosixProcessTable(stdout: string): ProcessInfo[] {
  const processes: ProcessInfo[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^(\d+)\s+(\d+)\s+(\d+)\s+(-?\d+)\s+(.*)$/.exec(trimmed);
    if (!match) continue;
    const [, pid, ppid, pgid, tpgid, command] = match;
    const tokens = splitCommand(command ?? "");
    const name = basename(tokens[0] ?? "");
    processes.push({
      pid: Number(pid),
      ppid: Number(ppid),
      pgid: Number(pgid),
      tpgid: Number(tpgid),
      name,
      commandLine: command ?? null,
    });
  }
  return processes;
}

export function parseWindowsProcessTable(stdout: string): ProcessInfo[] {
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed) as unknown;
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  const processes: ProcessInfo[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as WindowsProcessRow;
    const pid = Number(row.ProcessId);
    const ppid = Number(row.ParentProcessId);
    if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(ppid)) continue;
    const name = typeof row.Name === "string" ? row.Name : "";
    const commandLine = typeof row.CommandLine === "string" ? row.CommandLine : null;
    processes.push({
      pid,
      ppid,
      pgid: 0,
      tpgid: 0,
      name,
      commandLine,
    });
  }
  return processes;
}

function splitCommand(command: string): string[] {
  const tokens: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|([^\s]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(command)) !== null) {
    const token = match[1] ?? match[2] ?? match[3] ?? "";
    if (token) tokens.push(token);
  }
  return tokens;
}

function basename(value: string): string {
  const parts = value.split(/[\\/]+/).filter((part) => part.length > 0);
  return parts.at(-1) ?? value;
}

async function readPosixProcesses(): Promise<ProcessInfo[]> {
  const { stdout } = await execFileAsync(
    "ps",
    ["-A", "-ww", "-o", "pid=", "-o", "ppid=", "-o", "pgid=", "-o", "tpgid=", "-o", "command="],
    {
      timeout: PROCESS_SCAN_TIMEOUT_MS,
      maxBuffer: PROCESS_SNAPSHOT_MAX_BUFFER,
      env: { ...process.env, LC_ALL: "C" },
      windowsHide: true,
    },
  );
  return parsePosixProcessTable(String(stdout));
}

async function readWindowsProcesses(): Promise<ProcessInfo[]> {
  const script = [
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;",
    "@(Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine) | ConvertTo-Json -Compress",
  ].join(" ");
  const { stdout } = await execFileAsync(
    windowsPowerShellPath(),
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      timeout: PROCESS_SCAN_TIMEOUT_MS,
      maxBuffer: PROCESS_SNAPSHOT_MAX_BUFFER,
      windowsHide: true,
    },
  );
  return parseWindowsProcessTable(String(stdout));
}

let cachedSnapshot: { at: number; processes: ProcessInfo[] } | null = null;
let inFlightSnapshot: Promise<ProcessInfo[]> | null = null;

export function clearProcessSnapshotCache(): void {
  cachedSnapshot = null;
  inFlightSnapshot = null;
}

export async function readSharedProcessSnapshot(
  now: number = Date.now(),
): Promise<readonly ProcessInfo[]> {
  if (cachedSnapshot && now - cachedSnapshot.at < PROCESS_SNAPSHOT_TTL_MS) {
    return cachedSnapshot.processes;
  }
  if (!inFlightSnapshot) {
    inFlightSnapshot = (
      process.platform === "win32" ? readWindowsProcesses() : readPosixProcesses()
    )
      .then((processes) => {
        cachedSnapshot = { at: Date.now(), processes };
        return processes;
      })
      .finally(() => {
        inFlightSnapshot = null;
      });
  }
  return inFlightSnapshot;
}

export function defaultProcessSnapshotSource(): ProcessSnapshotSource {
  // Vitest terminal tests exercise PTY/worker timing; a real PowerShell process
  // table scan should not run as a side effect there. The detector unit tests
  // and explicit test seams inject their own snapshot source.
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return { snapshot: async () => [] };
  }
  return {
    snapshot: () => readSharedProcessSnapshot(),
  };
}

export function findForegroundAgent(
  processes: readonly ProcessInfo[],
  rootPid: number,
): ForegroundAgentMatch | null {
  if (!Number.isInteger(rootPid) || rootPid <= 0) return null;
  const byPid = new Map<number, ProcessInfo>();
  const children = new Map<number, ProcessInfo[]>();
  for (const process of processes) {
    byPid.set(process.pid, process);
    if (process.ppid === process.pid || process.ppid <= 0) continue;
    const list = children.get(process.ppid) ?? [];
    list.push(process);
    children.set(process.ppid, list);
  }

  const descendants: Array<{ process: ProcessInfo; depth: number }> = [];
  const queue: Array<{ pid: number; depth: number }> = [{ pid: rootPid, depth: 0 }];
  const seen = new Set<number>();
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (seen.has(current.pid)) continue;
    seen.add(current.pid);
    const process = byPid.get(current.pid);
    if (!process) continue;
    descendants.push({ process, depth: current.depth });
    for (const child of children.get(process.pid) ?? []) {
      queue.push({ pid: child.pid, depth: current.depth + 1 });
    }
  }

  const candidates: Array<{ process: ProcessInfo; depth: number; agent: DetectedAgentId }> = [];
  for (const { process, depth } of descendants) {
    const agent = agentIdFromCommandLine(process.name, process.commandLine);
    if (agent) candidates.push({ process, depth, agent });
  }
  if (candidates.length === 0) return null;

  const root = byPid.get(rootPid);
  const rootCandidate = candidates.find((candidate) => candidate.process.pid === rootPid);
  if (rootCandidate && root && agentIdFromCommandLine(root.name, root.commandLine)) {
    return { agent: rootCandidate.agent, process: rootCandidate.process };
  }

  const hasTerminalForegroundInfo = descendants.some(({ process }) => process.tpgid > 0);
  const foreground = candidates.filter(({ process }) => isForegroundProcess(process));
  const pool = hasTerminalForegroundInfo ? foreground : candidates;
  if (pool.length === 0) return null;
  pool.sort((left, right) => left.depth - right.depth || left.process.pid - right.process.pid);
  const selected = pool[0]!;
  return { agent: selected.agent, process: selected.process };
}

function isForegroundProcess(process: ProcessInfo): boolean {
  if (process.tpgid <= 0 || process.pgid <= 0) return false;
  return process.tpgid === process.pgid;
}
