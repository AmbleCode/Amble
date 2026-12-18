// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Logger } from "pino";
import { z } from "zod";
import { writeJsonFileAtomic } from "../atomic-file.js";
import { execCommand } from "../../utils/spawn.js";
import type { ProcessTerminator, TreeKillTarget } from "../../utils/tree-kill.js";

/**
 * Windows PowerShell by its install path. Process identity must not depend on the caller's
 * PATH: a daemon or terminal worker can run with a PATH that does not reach System32.
 */
export function windowsPowerShellPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.win32.join(
    env.SystemRoot ?? env.SYSTEMROOT ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
}

const MANAGED_PROCESS_GRACEFUL_SHUTDOWN_TIMEOUT_MS = 5_000;
const MANAGED_PROCESS_FORCE_SHUTDOWN_TIMEOUT_MS = 1_000;
const MANAGED_PROCESS_EXIT_POLL_INTERVAL_MS = 50;
const MANAGED_PROCESS_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
// `ps -o lstart` emits a fixed-width 24-char ctime stamp, e.g. "Sat Jun 20 10:30:40 2026".
const POSIX_LSTART_WIDTH = 24;
// A launcher shim starts its server at once. A child this close to the launcher's own start was
// started by that launcher, not by whatever was given its PID after it exited.
const LAUNCHER_CHILD_WINDOW_MS = 10_000;

const ProcessIdentitySchema = z.object({
  commandLine: z.string().nullable(),
  startedAt: z.string().nullable(),
});

const ManagedProcessRecordSchema = z.object({
  id: z.string().min(1),
  owner: z.object({
    provider: z.string().min(1),
    kind: z.string().min(1),
  }),
  pid: z.number().int().positive(),
  command: z.string().min(1),
  args: z.array(z.string()),
  metadata: z.record(z.string(), z.unknown()).default({}),
  identity: ProcessIdentitySchema,
  /** Servers the recorded process started itself, such as the binary behind a launcher shim. */
  descendants: z
    .array(ProcessIdentitySchema.extend({ pid: z.number().int().positive() }))
    .default([]),
  /** The daemon that owns the helper. Its helpers are left alone while it is running. */
  daemon: z
    .object({ pid: z.number().int().positive(), startedAt: z.string().nullable() })
    .optional(),
  createdAt: z.string().min(1),
});

const WindowsProcessSnapshotSchema = z.object({
  ProcessId: z.number().int().positive(),
  CommandLine: z.string().nullable().optional(),
  CreationDate: z.string().nullable().optional(),
});

export interface ManagedProcessSnapshot {
  pid: number;
  commandLine: string | null;
  startedAt: string | null;
}

export type ManagedProcessInspection =
  | { status: "alive"; snapshot: ManagedProcessSnapshot }
  | { status: "not-found" }
  | { status: "error"; error: unknown };

export interface ManagedProcessTable {
  inspect(pid: number): Promise<ManagedProcessInspection>;
  /** Every live process below `pid`. */
  listDescendants?(pid: number): Promise<ManagedProcessSnapshot[]>;
  /** Live processes still naming an exited `pid` as their parent. Only Windows keeps that link. */
  listOrphans?(pid: number): Promise<ManagedProcessSnapshot[]>;
}

export interface ManagedProcessCommandRunner {
  exec(command: string, args: string[]): Promise<{ stdout: string; stderr: string }>;
}

export interface ManagedProcessOwner {
  provider: string;
  kind: string;
}

export interface ManagedProcessIdentity {
  commandLine: string | null;
  startedAt: string | null;
}

export interface ManagedProcessRecordInput {
  owner: ManagedProcessOwner;
  pid: number;
  command: string;
  args: string[];
  metadata?: Record<string, unknown>;
}

export interface ManagedProcessRecord extends ManagedProcessRecordInput {
  id: string;
  metadata: Record<string, unknown>;
  identity: ManagedProcessIdentity;
  descendants?: Array<ManagedProcessIdentity & { pid: number }>;
  daemon?: { pid: number; startedAt: string | null };
  createdAt: string;
}

export interface ManagedProcessReapResult {
  checked: number;
  dead: number;
  mismatched: number;
  removed: number;
  terminated: number;
  errors: Array<{ id: string; message: string }>;
}

export interface ManagedProcessRegistry {
  record(input: ManagedProcessRecordInput): Promise<ManagedProcessRecord>;
  /**
   * Call once the helper is ready. A launcher shim can die while the server it started keeps
   * running, so the server needs its own identity in the record.
   */
  captureDescendants?(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  list(): Promise<ManagedProcessRecord[]>;
  reapStale(): Promise<ManagedProcessReapResult>;
}

interface ManagedProcessRegistryOptions {
  paseoHome: string;
  processTable: ManagedProcessTable;
  terminateProcess: ProcessTerminator;
  logger: Logger;
}

export function createManagedProcessRegistry(
  options: ManagedProcessRegistryOptions,
): ManagedProcessRegistry {
  return new FileBackedManagedProcessRegistry(options);
}

export function createSystemManagedProcessTable(options?: {
  platform?: NodeJS.Platform;
  commandRunner?: ManagedProcessCommandRunner;
}): ManagedProcessTable {
  return new SystemManagedProcessTable({
    platform: options?.platform ?? process.platform,
    commandRunner: options?.commandRunner ?? {
      exec: execCommand,
    },
  });
}

class SystemManagedProcessTable implements ManagedProcessTable {
  private readonly platform: NodeJS.Platform;
  private readonly commandRunner: ManagedProcessCommandRunner;

  constructor(options: { platform: NodeJS.Platform; commandRunner: ManagedProcessCommandRunner }) {
    this.platform = options.platform;
    this.commandRunner = options.commandRunner;
  }

  async inspect(pid: number): Promise<ManagedProcessInspection> {
    if (!Number.isInteger(pid) || pid <= 0) {
      return { status: "not-found" };
    }

    try {
      return this.platform === "win32"
        ? await this.inspectWindows(pid)
        : await this.inspectPosix(pid);
    } catch (error) {
      return { status: "error", error };
    }
  }

  async listDescendants(pid: number): Promise<ManagedProcessSnapshot[]> {
    if (!Number.isInteger(pid) || pid <= 0) return [];
    return this.platform === "win32"
      ? this.listWindowsDescendants(pid)
      : this.listPosixDescendants(pid);
  }

  async listOrphans(pid: number): Promise<ManagedProcessSnapshot[]> {
    if (this.platform !== "win32" || !Number.isInteger(pid) || pid <= 0) return [];
    return this.queryWindows(
      `Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${pid}' | Select-Object ProcessId,CommandLine,CreationDate | ForEach-Object { $_ | ConvertTo-Json -Compress }`,
    );
  }

  private async listPosixDescendants(pid: number): Promise<ManagedProcessSnapshot[]> {
    const { stdout } = await this.commandRunner.exec("ps", [
      "-A",
      "-ww",
      "-o",
      "pid=",
      "-o",
      "ppid=",
      "-o",
      "lstart=",
      "-o",
      "command=",
    ]);
    const rows = stdout.split("\n").flatMap((line) => {
      const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line.trimEnd());
      if (!match) return [];
      const [, child, parent, rest] = match;
      return [
        {
          pid: Number(child),
          parentPid: Number(parent),
          startedAt: rest.slice(0, POSIX_LSTART_WIDTH).trim() || null,
          commandLine: rest.slice(POSIX_LSTART_WIDTH).trim() || null,
        },
      ];
    });
    const found = new Map<number, ManagedProcessSnapshot>();
    const queue = [pid];
    for (let parent = queue.shift(); parent !== undefined; parent = queue.shift()) {
      for (const { parentPid, ...snapshot } of rows) {
        if (parentPid !== parent || snapshot.pid === pid || found.has(snapshot.pid)) continue;
        found.set(snapshot.pid, snapshot);
        queue.push(snapshot.pid);
      }
    }
    return [...found.values()];
  }

  private async listWindowsDescendants(pid: number): Promise<ManagedProcessSnapshot[]> {
    // Windows keeps a dead parent's PID on its children, and PIDs are reused, so a child must
    // also be no older than the parent it names.
    const command = [
      "$all = @(Get-CimInstance Win32_Process);",
      `$queue = @($all | Where-Object { $_.ProcessId -eq ${pid} });`,
      "$seen = @{}; $found = @();",
      "for ($i = 0; $i -lt $queue.Count; $i++) { $parent = $queue[$i];",
      "foreach ($child in $all) { if ($child.ParentProcessId -eq $parent.ProcessId -and $child.ProcessId -ne $parent.ProcessId -and $child.CreationDate -ge $parent.CreationDate -and -not $seen[$child.ProcessId]) {",
      "$seen[$child.ProcessId] = $true; $queue += $child; $found += $child } } }",
      "$found | Select-Object ProcessId,CommandLine,CreationDate | ForEach-Object { $_ | ConvertTo-Json -Compress }",
    ].join(" ");
    return this.queryWindows(command);
  }

  private async queryWindows(command: string): Promise<ManagedProcessSnapshot[]> {
    const { stdout } = await this.commandRunner.exec(windowsPowerShellPath(), [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      command,
    ]);
    return stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parsed = WindowsProcessSnapshotSchema.parse(JSON.parse(line));
        return {
          pid: parsed.ProcessId,
          commandLine: parsed.CommandLine ?? null,
          startedAt: parsed.CreationDate ?? null,
        };
      });
  }

  private async inspectPosix(pid: number): Promise<ManagedProcessInspection> {
    let stdout: string;
    try {
      ({ stdout } = await this.commandRunner.exec("ps", [
        "-ww",
        "-p",
        String(pid),
        "-o",
        "lstart=",
        "-o",
        "command=",
      ]));
    } catch (error) {
      // `ps -p <pid>` exits non-zero when no process matches the pid; a numeric
      // exit code means ps ran and found nothing, distinct from ps failing to run.
      return isCommandExitFailure(error) ? { status: "not-found" } : { status: "error", error };
    }

    const line = stdout.trimEnd();
    if (!line) {
      return { status: "not-found" };
    }

    const startedAt = line.slice(0, POSIX_LSTART_WIDTH).trim();
    const commandLine = line.slice(POSIX_LSTART_WIDTH).trim();
    return {
      status: "alive",
      snapshot: {
        pid,
        commandLine: commandLine || null,
        startedAt: startedAt || null,
      },
    };
  }

  private async inspectWindows(pid: number): Promise<ManagedProcessInspection> {
    const command = [
      `$process = Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}' -ErrorAction Stop;`,
      "if ($process) { $process | Select-Object ProcessId,CommandLine,CreationDate | ConvertTo-Json -Compress }",
    ].join(" ");
    const { stdout, stderr } = await this.commandRunner.exec(windowsPowerShellPath(), [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      command,
    ]);
    const trimmed = stdout.trim();
    if (!trimmed) {
      const errorOutput = stderr.trim();
      if (errorOutput) {
        return { status: "error", error: new Error(errorOutput) };
      }
      return { status: "not-found" };
    }

    const parsed = WindowsProcessSnapshotSchema.parse(JSON.parse(trimmed));
    return {
      status: "alive",
      snapshot: {
        pid,
        commandLine: parsed.CommandLine ?? null,
        startedAt: parsed.CreationDate ?? null,
      },
    };
  }
}

class FileBackedManagedProcessRegistry implements ManagedProcessRegistry {
  private readonly directory: string;
  private readonly processTable: ManagedProcessTable;
  private readonly terminateProcess: ProcessTerminator;
  private readonly logger: Logger;
  private daemonIdentity?: Promise<{ pid: number; startedAt: string | null }>;
  private updates: Promise<unknown> = Promise.resolve();

  constructor(options: ManagedProcessRegistryOptions) {
    this.directory = path.join(options.paseoHome, "runtime", "managed-processes");
    this.processTable = options.processTable;
    this.terminateProcess = options.terminateProcess;
    this.logger = options.logger.child({ module: "managed-processes" });
  }

  async record(input: ManagedProcessRecordInput): Promise<ManagedProcessRecord> {
    this.daemonIdentity ??= this.processTable.inspect(process.pid).then((own) => ({
      pid: process.pid,
      startedAt: own.status === "alive" ? own.snapshot.startedAt : null,
    }));
    const [inspection, daemon] = await Promise.all([
      this.processTable.inspect(input.pid),
      this.daemonIdentity,
    ]);
    const snapshot = inspection.status === "alive" ? inspection.snapshot : null;
    const record: ManagedProcessRecord = {
      id: randomUUID(),
      owner: input.owner,
      pid: input.pid,
      command: input.command,
      args: input.args,
      metadata: input.metadata ?? {},
      identity: {
        commandLine: snapshot?.commandLine ?? null,
        startedAt: snapshot?.startedAt ?? null,
      },
      descendants: [],
      daemon,
      createdAt: new Date().toISOString(),
    };

    await writeJsonFileAtomic(this.recordPath(record.id), record);
    return record;
  }

  async captureDescendants(id: string): Promise<void> {
    await this.update(async () => {
      const entry = (await this.readEntries()).find((candidate) => candidate.record.id === id);
      if (!entry || !this.processTable.listDescendants) return;
      const { record } = entry;
      // The launcher must still be the process we recorded, or its children are not ours.
      const launcher = await this.processTable.inspect(record.pid);
      if (launcher.status !== "alive") return;
      if (!isRecordedProcess(record, record.identity, launcher.snapshot)) return;
      const descendants = (await this.processTable.listDescendants(record.pid)).filter(
        (child) => child.commandLine !== null && runsRecordedArgs(record, child.commandLine),
      );
      await writeJsonFileAtomic(entry.path, { ...record, descendants });
    });
  }

  async remove(id: string): Promise<void> {
    await this.update(() => fs.rm(this.recordPath(id), { force: true }));
  }

  /** Keeps a capture in progress from writing back a record that has since been removed. */
  private update<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.updates.then(operation);
    this.updates = result.catch(() => undefined);
    return result;
  }

  async list(): Promise<ManagedProcessRecord[]> {
    const entries = await this.readEntries();
    return entries.map((entry) => entry.record);
  }

  async reapStale(): Promise<ManagedProcessReapResult> {
    const result: ManagedProcessReapResult = {
      checked: 0,
      dead: 0,
      mismatched: 0,
      removed: 0,
      terminated: 0,
      errors: [],
    };

    for (const entry of await this.readEntries()) {
      result.checked += 1;
      try {
        if (await this.ownedByRunningDaemon(entry.record)) continue;
        const outcome = await this.reapRecord(entry.record);
        await fs.rm(entry.path, { force: true });
        result[outcome] += 1;
        result.removed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result.errors.push({ id: entry.record.id, message });
        this.logger.warn(
          { err: error, id: entry.record.id, pid: entry.record.pid, owner: entry.record.owner },
          "Failed to reap managed helper process",
        );
      }
    }

    return result;
  }

  private async ownedByRunningDaemon(record: ManagedProcessRecord): Promise<boolean> {
    if (!record.daemon?.startedAt) return false;
    const daemon = await this.inspectOrThrow(record.daemon.pid);
    return daemon?.startedAt === record.daemon.startedAt;
  }

  private async inspectOrThrow(pid: number): Promise<ManagedProcessSnapshot | null> {
    const inspection = await this.processTable.inspect(pid);
    // Throwing keeps the record for the next reconcile: deleting it without knowing whether
    // the helper is alive would orphan it.
    if (inspection.status === "error") throw inspection.error;
    return inspection.status === "alive" ? inspection.snapshot : null;
  }

  private async reapRecord(
    record: ManagedProcessRecord,
  ): Promise<"dead" | "mismatched" | "terminated"> {
    const processes = [{ pid: record.pid, ...record.identity }, ...(record.descendants ?? [])];
    let outcome: "dead" | "mismatched" | "terminated" = "dead";
    // One at a time, each inspected just before its signal: stopping the launcher's tree
    // usually takes the server with it.
    for (const { pid, ...identity } of processes) {
      const snapshot = await this.inspectOrThrow(pid);
      if (!snapshot) continue;
      if (!isRecordedProcess(record, identity, snapshot)) {
        if (outcome === "dead") outcome = "mismatched";
        continue;
      }
      await this.stopLeftover(record, pid);
      outcome = "terminated";
    }
    for (const pid of await this.findOrphanedServers(record)) {
      await this.stopLeftover(record, pid);
      outcome = "terminated";
    }
    return outcome;
  }

  /**
   * Servers whose launcher exited before their own identity was recorded, which is every
   * record written without `descendants`.
   */
  private async findOrphanedServers(record: ManagedProcessRecord): Promise<number[]> {
    const launched = windowsStartMs(record.identity.startedAt);
    if (launched === null || !this.processTable.listOrphans) return [];
    if ((await this.inspectOrThrow(record.pid))?.startedAt === record.identity.startedAt) return [];
    return (await this.processTable.listOrphans(record.pid)).flatMap((child) => {
      const started = windowsStartMs(child.startedAt);
      const age = started === null ? -1 : started - launched;
      const ours =
        age >= 0 &&
        age <= LAUNCHER_CHILD_WINDOW_MS &&
        child.commandLine !== null &&
        runsRecordedArgs(record, child.commandLine);
      return ours ? [child.pid] : [];
    });
  }

  private async stopLeftover(record: ManagedProcessRecord, pid: number): Promise<void> {
    const termination = await this.terminateProcess(createPidTarget(pid), {
      gracefulTimeoutMs: MANAGED_PROCESS_GRACEFUL_SHUTDOWN_TIMEOUT_MS,
      forceTimeoutMs: MANAGED_PROCESS_FORCE_SHUTDOWN_TIMEOUT_MS,
      onForceSignal: () => {
        this.logger.warn(
          { pid, owner: record.owner, timeoutMs: MANAGED_PROCESS_GRACEFUL_SHUTDOWN_TIMEOUT_MS },
          "Managed helper process did not exit after SIGTERM; sending SIGKILL",
        );
      },
    });
    if (termination === "kill-timeout") throw new Error(`Process ${pid} did not exit`);
  }

  private recordPath(id: string): string {
    if (!MANAGED_PROCESS_ID_PATTERN.test(id)) {
      throw new Error(`Invalid managed process record id: ${id}`);
    }
    return path.join(this.directory, `${id}.json`);
  }

  private async readEntries(): Promise<Array<{ path: string; record: ManagedProcessRecord }>> {
    let fileNames: string[];
    try {
      fileNames = await fs.readdir(this.directory);
    } catch (error) {
      if (isNodeErrorWithCode(error, "ENOENT")) {
        return [];
      }
      throw error;
    }

    const entries: Array<{ path: string; record: ManagedProcessRecord }> = [];
    for (const fileName of fileNames) {
      if (!fileName.endsWith(".json")) {
        continue;
      }
      const filePath = path.join(this.directory, fileName);
      try {
        const raw = await fs.readFile(filePath, "utf8");
        const parsed = ManagedProcessRecordSchema.parse(JSON.parse(raw));
        entries.push({ path: filePath, record: parsed });
      } catch (error) {
        // A single corrupt or partially-written record must not abort the whole
        // reconcile and leave every other leftover un-reaped. Skip it.
        this.logger.warn(
          { err: error, file: fileName },
          "Skipping unreadable managed process record",
        );
      }
    }
    return entries;
  }
}

/**
 * A PID alone proves nothing, because it is reused. The start time must be the recorded one,
 * and the command line the recorded one or recognisably the command Amble ran.
 */
function isRecordedProcess(
  record: ManagedProcessRecord,
  identity: ManagedProcessIdentity,
  snapshot: ManagedProcessSnapshot,
): boolean {
  if (!identity.startedAt || identity.startedAt !== snapshot.startedAt) return false;
  if (!snapshot.commandLine) return true;
  // Behind a Windows shim the line reads `cmd.exe ... "opencode.CMD serve ..."`, which does
  // not contain the command Amble asked for, so compare with what was seen at launch first.
  if (
    identity.commandLine &&
    normalizeCommandLine(identity.commandLine) === normalizeCommandLine(snapshot.commandLine)
  ) {
    return true;
  }
  return commandLineMatchesRecord(record, snapshot.commandLine);
}

/** Windows PowerShell serialises CreationDate as `/Date(<epoch ms>)/`. */
function windowsStartMs(startedAt: string | null): number | null {
  const match = /^\/Date\((\d+)\)\/$/.exec(startedAt ?? "");
  return match ? Number(match[1]) : null;
}

function runsRecordedArgs(record: ManagedProcessRecord, commandLine: string): boolean {
  const unquoted = (value: string) => normalizeCommandLine(value.replace(/["^]/g, ""));
  const serve = record.args.indexOf("serve");
  return unquoted(commandLine).includes(unquoted(record.args.slice(Math.max(0, serve)).join(" ")));
}

function commandLineMatchesRecord(record: ManagedProcessRecord, commandLine: string): boolean {
  // Require the command name and args as one contiguous run, not scattered
  // tokens. Without exact process identity (lstart), a reused PID whose command
  // line merely mentions "opencode", "serve" and the port elsewhere must not be
  // mistaken for our leftover and killed.
  const normalized = normalizeCommandLine(commandLine);
  const commandName = path.basename(record.command).toLowerCase();
  const signature = [commandName, ...record.args].map((token) => token.toLowerCase()).join(" ");
  return normalized.includes(signature);
}

function normalizeCommandLine(commandLine: string): string {
  return commandLine.replace(/\s+/g, " ").trim().toLowerCase();
}

export function createPidTarget(pid: number): TreeKillTarget {
  return {
    pid,
    exitCode: null,
    signalCode: null,
    kill(signal?: NodeJS.Signals | number) {
      process.kill(pid, signal);
      return true;
    },
    // The reaper has no ChildProcess handle for a leftover from a previous
    // daemon, so it observes exit by polling the pid. Without this, termination
    // can never see a graceful SIGTERM exit and always waits out the full
    // graceful+force window before escalating to SIGKILL.
    once(_event, listener) {
      const timer = setInterval(() => {
        if (!isProcessAlive(pid)) {
          clearInterval(timer);
          listener();
        }
      }, MANAGED_PROCESS_EXIT_POLL_INTERVAL_MS);
      timer.unref();
    },
  };
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return isNodeErrorWithCode(error, "EPERM");
  }
}

function isCommandExitFailure(error: unknown): boolean {
  // execFile rejects with a numeric `code` (the process exit status) when the
  // command ran and exited non-zero; a string `code` (e.g. "ENOENT") means it
  // never ran.
  return typeof (error as { code?: unknown })?.code === "number";
}

function isNodeErrorWithCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}
