import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { PassThrough, Writable, type Duplex, type Readable } from "node:stream";
import { delimiter, extname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function unrefTimer(timer: unknown): void {
  if (
    typeof timer === "object" &&
    timer !== null &&
    "unref" in timer &&
    typeof timer.unref === "function"
  )
    timer.unref();
}

export const PROJECT_PROCESS_CODES = {
  runtimeCrashed: "RUNTIME_PROJECT_CRASHED",
} as const;

export class ProjectProcessError extends Error {
  readonly code = PROJECT_PROCESS_CODES.runtimeCrashed;
  constructor(
    public readonly operation: string,
    public readonly win32?: number,
  ) {
    super("The owned project process state could not be confirmed. Stop before starting it again.");
    this.name = "ProjectProcessError";
  }
}

export interface ProjectLaunchOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Trusted host admission at actual launch, including the Windows deferred start. */
  beforeSpawn?(): void;
  /** Internal fixed-protocol callers only; ordinary projects retain NUL stdin. */
  stdio?: "pipe";
  /** Test/host seam: override the native owned-process helper. */
  helperPath?: string;
  helperArgs?: string[];
  startupTimeoutMs?: number;
  stopTimeoutMs?: number;
}

export interface ProjectProcess extends EventEmitter {
  pid?: number;
  exitCode: number | null;
  signalCode: NodeJS.Signals | null;
  readonly stdout: Readable | null;
  readonly stderr: Readable | null;
  readonly stdin?: Writable | null;
}

function failure(operation: string, win32?: number) {
  return new ProjectProcessError(operation, win32);
}

export function projectJobHelperPath(resourcesPath?: string): string {
  if (resourcesPath) return resolve(resourcesPath, "native/ProjectJobHost.exe");
  const util = fileURLToPath(new URL(".", import.meta.url));
  const compiled = /[\\/]src[\\/]/.test(util) ? resolve(util, "../../dist/server/utils") : util;
  return join(compiled, "native/windows/ProjectJobHost.exe").replace(
    /([\\/])app\.asar([\\/])/i,
    "$1app.asar.unpacked$2",
  );
}

export function quoteArgument(argument: string): string {
  if (argument && !/[\s"]/.test(argument)) return argument;
  const parts = ['"'];
  let backslashes = 0;
  for (const character of argument) {
    if (character === "\\") {
      backslashes++;
      continue;
    }
    parts.push("\\".repeat(character === '"' ? backslashes * 2 + 1 : backslashes), character);
    backslashes = 0;
  }
  parts.push("\\".repeat(backslashes * 2), '"');
  return parts.join("");
}

function targetEnvironment(env: NodeJS.ProcessEnv): Record<string, string> {
  // Match Node's case-insensitive Windows environment selection (first sorted key wins).
  const seen = new Set<string>();
  const result: Record<string, string> = {};
  for (const key of Object.keys(env).sort()) {
    if (env[key] === undefined || seen.has(key.toUpperCase())) continue;
    seen.add(key.toUpperCase());
    result[key] = env[key]!;
  }
  return result;
}

function resolveWindowsExecutable(command: string, cwd: string, env: NodeJS.ProcessEnv): string {
  if (isAbsolute(command)) return command;
  const extensions = (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  const candidates = extname(command)
    ? [command]
    : [command, ...extensions.map((ext: string) => command + ext)];
  const pathValue = env.PATH ?? env.Path ?? "";
  const directories = [cwd, ...pathValue.split(delimiter)].filter(Boolean);
  for (const directory of directories)
    for (const candidate of candidates) {
      const full = join(directory, candidate);
      if (existsSync(full)) return full;
    }
  throw failure("resolve-project-executable");
}

interface PreparedCommand {
  file: string;
  commandLine: string;
}

function prepareWindowsCommand(
  command: string,
  args: readonly string[],
  options: ProjectLaunchOptions,
): PreparedCommand {
  const file = resolveWindowsExecutable(command, resolve(options.cwd), options.env);
  const shell = /\.(cmd|bat)$/i.test(file);
  const commandLine = shell
    ? [
        quoteArgument(process.env.ComSpec ?? "cmd.exe"),
        "/d",
        "/s",
        "/c",
        quoteArgument(command),
        ...args.map(quoteArgument),
      ].join(" ")
    : [quoteArgument(command), ...args.map(quoteArgument)].join(" ");
  return { file: shell ? (process.env.ComSpec ?? "cmd.exe") : file, commandLine };
}

const STARTUP_TIMEOUT_MS = 10_000;
const STOP_TIMEOUT_MS = 15_000;
const MAX_PROTOCOL_FRAME = 1024 * 1024;
const MAX_INPUT_BYTES = 64 * 1024;

/**
 * Owned Windows project process. The target is assigned to an unnamed
 * kill-on-close job object by the native helper at creation time and only an
 * authenticated, empty-job acknowledgement proves cleanup. A raw PID or
 * `taskkill` success is never accepted as proof.
 */
export class WindowsProjectProcess extends EventEmitter {
  readonly stdout = new PassThrough();
  readonly stderr: PassThrough | null;
  readonly stdin: Writable | null;
  pid: number | undefined;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;
  private helper?: ChildProcess;
  private readonly token = randomBytes(32).toString("hex");
  private closed = false;
  private empty = false;
  private stopRequested = false;
  private pendingStop?: {
    promise: Promise<void>;
    resolve: () => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof globalThis.setTimeout>;
  };
  private startupTimer?: ReturnType<typeof globalThis.setTimeout>;
  private terminalFailure?: Error;
  private readonly dataSockets: Duplex[] = [];
  private inputSocket?: Duplex;
  private inputChunks: Buffer[] = [];
  private inputBytes = 0;
  private inputEnded = false;

  constructor(command: string, args: readonly string[], options: ProjectLaunchOptions) {
    super();
    this.stderr = options.stdio === "pipe" ? new PassThrough() : null;
    this.stdin =
      options.stdio === "pipe"
        ? new Writable({
            write: (chunk: Buffer, _encoding, callback) => {
              if (this.stopRequested || this.closed)
                return callback(failure("project-input-closed"));
              this.inputBytes += chunk.length;
              if (this.inputBytes > MAX_INPUT_BYTES)
                return callback(failure("project-input-limit"));
              if (this.inputSocket) this.writeInput(chunk);
              else this.inputChunks.push(Buffer.from(chunk));
              callback();
            },
            final: (callback) => {
              this.inputEnded = true;
              this.inputSocket?.end();
              callback();
            },
          })
        : null;
    this.stdin?.on("error", () => {
      if (!this.closed && !this.stopRequested) {
        this.fail(failure("project-input-channel"));
        void this.stop().catch(() => {});
      }
    });
    // Match asynchronous ChildProcess error delivery so callers can attach observers.
    queueMicrotask(() => this.start(command, args, options));
  }

  /** Count bytes until the actual data socket write completes, including backpressure. */
  private writeInput(chunk: Buffer): void {
    this.inputSocket!.write(chunk, (error?: Error | null) => {
      this.inputBytes = Math.max(0, this.inputBytes - chunk.length);
      if (error) this.inputWriteFailed();
    });
  }

  private inputWriteFailed(): void {
    if (this.stopRequested || this.closed) return;
    this.fail(failure("project-input-channel"));
    void this.stop().catch(() => {});
  }

  private connectData(helper: ChildProcess): void {
    for (const fd of [3, 4, 5]) {
      const socket = helper.stdio[fd] as Duplex;
      this.dataSockets.push(socket);
      socket.on("error", () => {
        if (!this.stopRequested && !this.closed) {
          this.fail(failure("project-data-channel"));
          void this.stop().catch(() => {});
        }
      });
      if (fd === 3) {
        this.inputSocket = socket;
        for (const chunk of this.inputChunks) this.writeInput(chunk);
        this.inputChunks = [];
        if (this.inputEnded) socket.end();
      } else socket.pipe(fd === 4 ? this.stdout : this.stderr!);
    }
  }

  private closeData(): void {
    for (const socket of this.dataSockets) socket.destroy();
    this.inputChunks = [];
    this.inputBytes = 0;
    this.stdin?.destroy();
    this.stdout.end();
    this.stderr?.end();
  }

  private admitLaunch(options: ProjectLaunchOptions): boolean {
    try {
      options.beforeSpawn?.();
      return true;
    } catch (error) {
      // Admission failed before any helper existed; preserve the host diagnostic.
      this.empty = this.closed = true;
      this.closeData();
      this.fail(error instanceof Error ? error : new Error(String(error)));
      this.settleStop();
      this.emit("close", this.exitCode, this.signalCode);
      return false;
    }
  }

  private start(command: string, args: readonly string[], options: ProjectLaunchOptions): void {
    if (!this.admitLaunch(options)) return;
    try {
      const target = prepareWindowsCommand(command, args, options);
      const helperPath = options.helperPath ?? projectJobHelperPath();
      const stdio: SpawnOptions["stdio"] =
        options.stdio === "pipe"
          ? ["pipe", "pipe", "pipe", "pipe", "pipe", "pipe"]
          : ["pipe", "pipe", "pipe"];
      const helper = spawn(helperPath, options.helperArgs ?? [], {
        windowsHide: true,
        shell: false,
        stdio,
      });
      this.helper = helper;
      if (this.stderr) {
        this.connectData(helper);
        helper.stderr!.resume(); // Native diagnostics never become quota JSON-RPC.
      } else helper.stderr!.pipe(this.stdout);
      helper.stderr!.on("error", () => this.fail(failure("project-output-channel")));
      helper.stdin!.on("error", () => {
        if (!this.empty) this.fail(failure("job-control-write"));
      });
      let pending = "";
      helper.stdout!.setEncoding("utf8");
      helper.stdout!.on("data", (chunk: string) => {
        pending += chunk;
        if (pending.length > MAX_PROTOCOL_FRAME) return this.protocolFailure();
        let newline: number;
        while ((newline = pending.indexOf("\n")) >= 0) {
          const line = pending.slice(0, newline);
          pending = pending.slice(newline + 1);
          this.message(line);
        }
      });
      helper.stdout!.on("error", () => this.protocolFailure());
      helper.once("error", () => {
        if (helper.pid === undefined) this.empty = true;
        this.fail(failure("start-job-helper"));
      });
      helper.once("close", () => {
        this.closed = true;
        this.closeData();
        clearTimeout(this.startupTimer);
        if (!this.empty) this.fail(failure("job-helper-lost"));
        this.settleStop();
        this.emit("close", this.exitCode, this.signalCode);
      });
      const startupTimer = setTimeout(() => {
        this.fail(failure("job-start-timeout"));
        helper.stdin!.end();
      }, options.startupTimeoutMs ?? STARTUP_TIMEOUT_MS);
      this.startupTimer = startupTimer;
      unrefTimer(startupTimer);
      helper.stdin!.write(
        `${JSON.stringify({
          v: 1,
          token: this.token,
          kind: "launch",
          ...target,
          cwd: resolve(options.cwd),
          environment: targetEnvironment(options.env),
          pipedStdio: options.stdio === "pipe",
          parentPid: process.pid,
        })}\n`,
      );
      if (this.stopRequested) this.sendStop();
    } catch (error) {
      this.empty = this.helper === undefined;
      this.closed = this.helper === undefined;
      if (this.closed) this.closeData();
      else this.helper?.stdin?.end();
      this.fail(error instanceof ProjectProcessError ? error : failure("prepare-project-launch"));
      this.settleStop();
    }
  }

  private protocolFailure(): void {
    this.fail(failure("job-control-protocol"));
    this.helper?.stdin?.end();
  }

  private message(line: string): void {
    try {
      const message = JSON.parse(line) as Record<string, unknown>;
      if (message.v !== 1 || message.token !== this.token) return this.protocolFailure();
      if (message.event === "started") return this.handleStarted(message);
      if (message.event === "exit") return this.handleExit(message);
      if (message.event === "stopped" && this.stopRequested && message.empty === true) {
        this.empty = true; // Only the authenticated native job-empty ack grants success.
        clearTimeout(this.startupTimer);
        this.helper?.stdin?.end();
        this.settleStop();
        return;
      }
      if (this.isNativeFailure(message)) {
        clearTimeout(this.startupTimer);
        this.empty = message.empty === true;
        this.fail(failure(message.operation, Number(message.win32)));
        return;
      }
      this.protocolFailure();
    } catch {
      this.protocolFailure();
    }
  }

  private handleStarted(message: Record<string, unknown>): void {
    if (
      this.pid !== undefined ||
      !Number.isSafeInteger(message.pid) ||
      Number(message.pid) <= 0 ||
      ![4, 8].includes(Number(message.pointerSize))
    )
      return this.protocolFailure();
    this.pid = Number(message.pid);
    clearTimeout(this.startupTimer);
    this.emit("spawn");
  }

  private handleExit(message: Record<string, unknown>): void {
    if (this.exitCode !== null || !Number.isSafeInteger(message.exitCode))
      return this.protocolFailure();
    this.exitCode = Number(message.exitCode);
    this.emit("exit", this.exitCode, null);
  }

  private isNativeFailure(
    message: Record<string, unknown>,
  ): message is Record<string, unknown> & { event: "failed"; operation: string; win32: number } {
    return (
      message.event === "failed" &&
      typeof message.operation === "string" &&
      message.operation.length < 80 &&
      Number.isSafeInteger(message.win32)
    );
  }

  private fail(error: Error): void {
    this.terminalFailure = error;
    this.emit("error", error);
    if (this.pendingStop && !this.empty) {
      clearTimeout(this.pendingStop.timer);
      this.pendingStop.reject(error);
      this.pendingStop = undefined;
    }
  }

  private sendStop(): void {
    if (this.helper?.stdin?.writable)
      this.helper.stdin.write(`${JSON.stringify({ v: 1, token: this.token, kind: "stop" })}\n`);
  }

  private settleStop(): void {
    if (!this.closed || !this.pendingStop) return;
    clearTimeout(this.pendingStop.timer);
    if (this.empty) this.pendingStop.resolve();
    else this.pendingStop.reject(this.terminalFailure ?? failure("job-cleanup-unconfirmed"));
    this.pendingStop = undefined;
  }

  stop(): Promise<void> {
    if (this.closed)
      return this.empty
        ? Promise.resolve()
        : Promise.reject(this.terminalFailure ?? failure("job-helper-lost"));
    if (this.pendingStop) return this.pendingStop.promise;
    let resolveStop!: () => void;
    let rejectStop!: (error: Error) => void;
    const promise = new Promise<void>((fulfill, reject) => {
      resolveStop = fulfill;
      rejectStop = reject;
    });
    const timer = setTimeout(() => {
      this.pendingStop = undefined;
      rejectStop(failure("job-stop-timeout"));
    }, STOP_TIMEOUT_MS);
    unrefTimer(timer);
    this.pendingStop = { promise, resolve: resolveStop, reject: rejectStop, timer };
    this.stopRequested = true;
    this.sendStop();
    return promise;
  }
}

export interface OwnedPipedProcess extends ProjectProcess {
  readonly stdin: Writable;
  readonly stdout: Readable;
  readonly stderr: Readable;
  stop(): Promise<void>;
}

/** Explicit owned bidirectional transport for fixed internal CLI protocols. */
export function spawnOwnedPipedProcess(
  command: string,
  args: readonly string[],
  options: ProjectLaunchOptions,
): OwnedPipedProcess {
  const child = spawnProjectProcess(command, args, { ...options, stdio: "pipe" });
  if (child instanceof WindowsProjectProcess) return child as OwnedPipedProcess;
  return Object.assign(child, { stop: () => stopProjectProcess(child) }) as OwnedPipedProcess;
}

const stopped = new WeakSet<ProjectProcess>();
const pending = new WeakMap<ProjectProcess, Promise<void>>();
const pause = (ms: number) => new Promise<void>((fulfill) => setTimeout(fulfill, ms));

function cleanupError(): ProjectProcessError {
  return new ProjectProcessError("project-cleanup-unconfirmed");
}

/** Only accepts a child spawned by this runtime, in its own process group on Unix. */
export function stopProjectProcess(child: ProjectProcess): Promise<void> {
  if (child instanceof WindowsProjectProcess) return child.stop();
  // A raw Windows ChildProcess has no retained tree ownership. taskkill success is not proof.
  if (process.platform === "win32") return Promise.reject(cleanupError());
  if (stopped.has(child)) return Promise.resolve();
  const existing = pending.get(child);
  if (existing) return existing;
  const operation = terminate(child)
    .then(() => {
      stopped.add(child);
      return undefined;
    })
    .finally(() => {
      pending.delete(child);
    });
  pending.set(child, operation);
  return operation;
}

/** Only ESRCH proves that no process is left; any other answer takes the signalling path. */
function groupIsGone(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

async function terminate(child: ProjectProcess): Promise<void> {
  const pid = child.pid;
  if (!pid) return; // A failed spawn has no process tree.
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid) throw cleanupError();
  // An exited leader with an empty process group leaves nothing to signal. Waiting out the grace
  // period anyway would add 250 ms to every short command, several times per preview frame.
  if ((child.exitCode !== null || child.signalCode !== null) && groupIsGone(pid)) return;
  try {
    const signalGroup = (signal: NodeJS.Signals) => {
      try {
        process.kill(-pid, signal);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    };
    signalGroup("SIGTERM");
    await pause(250);
    signalGroup("SIGKILL");
    const deadline = Date.now() + 2_000;
    while (child.exitCode === null && child.signalCode === null && Date.now() < deadline)
      await pause(20);
    if (child.exitCode === null && child.signalCode === null) throw cleanupError();
  } catch {
    throw cleanupError();
  }
}

export function spawnProjectProcess(
  command: string,
  args: readonly string[],
  options: ProjectLaunchOptions,
): ProjectProcess {
  if (process.platform === "win32") return new WindowsProjectProcess(command, args, options);
  options.beforeSpawn?.();
  return spawn(command, args, {
    ...options,
    detached: true,
    shell: false,
    stdio: [options.stdio === "pipe" ? "pipe" : "ignore", "pipe", "pipe"],
  });
}
