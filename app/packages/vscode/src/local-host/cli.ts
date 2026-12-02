/**
 * The installed Amble CLI contract this extension composes.
 *
 * Everything here was read from the current CLI source and confirmed against the
 * installed `amble-foundation` binary's own help output. Facts that are easy to
 * get wrong and must not drift:
 *
 * - The daemon verbs are `daemon start`, `daemon status`, `daemon stop`. The
 *   bare top-level `stop` interrupts an *agent*; it never stops a daemon.
 * - `daemon start` accepts only `--home <path>` and `--timeout <seconds>`. It
 *   has no `--json`, no `--force` and no `--host`. `--host` on a local operation
 *   is rejected with `LOCAL_OPERATION`.
 * - JSON output is requested on the `daemon` parent as `daemon --json <verb>`.
 *   `optsWithGlobals()` propagates it to the verb, including verbs that declare
 *   no `--json` of their own. This is the only shape used here, so all three
 *   verbs behave the same across CLI versions.
 * - `--home` selects one daemon home. It is mutually exclusive with `--host`
 *   (`TARGET_AMBIGUOUS`) and duplicated with a different value also throws
 *   `TARGET_AMBIGUOUS`, so this module never emits a selector twice.
 * - Launch flags that were removed stay removed: `--port`, `--listen`,
 *   `--relay`, `--no-relay`, `--relay-use-tls`, `--no-mcp`, `--no-inject-mcp`,
 *   `--web-ui`, `--no-web-ui`, `--hostnames`, `--allowed-hosts`, `--foreground`.
 *   Passing one fails with `REMOVED_LAUNCH_OPTION` and a pointer to
 *   `daemon config set`. Nothing in this module can produce one.
 * - The default home is `AMBLE_HOME ?? PASEO_HOME ?? ~/.amble`,
 *   `~`-expanded and resolved to an absolute path. This module always passes an
 *   explicit `--home`, so the default never applies by accident.
 */
import { localHostError, sanitizeCliCode, sanitizeCliCodeFromText } from "./errors";

/** Installed CLI executable aliases, newest public name first. */
export const CLI_ALIASES = ["lyre", "amble-foundation", "lyre-foundation", "paseo"] as const;

/** npm package that provides those aliases. */
export const CLI_PACKAGE = "@amblecode/cli";

/** Flags the CLI removed from `daemon start` and `daemon restart`. */
export const REMOVED_LAUNCH_FLAGS = [
  "--port",
  "--listen",
  "--relay",
  "--no-relay",
  "--relay-use-tls",
  "--no-mcp",
  "--no-inject-mcp",
  "--web-ui",
  "--no-web-ui",
  "--hostnames",
  "--allowed-hosts",
  "--foreground",
] as const;

export type DaemonState = "stopped" | "running" | "not_ready" | "unknown";
export type Reachability =
  | "reachable"
  | "unreachable"
  | "auth_required"
  | "auth_failed"
  | "not_probed"
  | "unknown";

export interface LocalHostStatus {
  /** Absolute daemon home this observation belongs to. */
  readonly home: string;
  /** Machine that ran the CLI. Never presented as the person's other computer. */
  readonly executionMachineId: string;
  readonly daemon: DaemonState;
  readonly pid: number | null;
  readonly listen: string | null;
  readonly serverId: string | null;
  readonly desktopManaged: boolean;
  readonly configuredListen: string | null;
  readonly logPath: string | null;
  readonly reachability: Reachability;
  /** True only when this extension host started the daemon in this session. */
  readonly startedByExtension: boolean;
}

export type LocalHostVerb = "start" | "status" | "stop";

export interface CliRequest {
  readonly verb: LocalHostVerb;
  readonly executable: string;
  readonly argv: readonly string[];
  readonly home: string;
  readonly timeoutMs: number;
  readonly env: NodeJS.ProcessEnv;
}

export interface CliResult {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  /** The CLI wrote past the buffer cap and this module terminated that child. */
  readonly outputExceeded: boolean;
}

const GRACE_MS = 60_000;
const DEFAULT_START_SECONDS = 600;
const DEFAULT_STOP_SECONDS = 15;
const STATUS_TIMEOUT_MS = 60_000;

/** An explicitly selected home must be an absolute, single-valued path. */
export function assertLocalHome(home: unknown): string {
  if (typeof home !== "string") {
    throw localHostError("AMBLE_LOCAL_HOME_INVALID");
  }
  const trimmed = home.trim();
  if (!trimmed) throw localHostError("AMBLE_LOCAL_HOME_INVALID");
  if (Array.from(trimmed).some((character) => character.charCodeAt(0) < 32)) {
    throw localHostError("AMBLE_LOCAL_HOME_INVALID");
  }
  const isAbsolute = trimmed.startsWith("/") || /^[A-Za-z]:[\\/]/.test(trimmed);
  if (!isAbsolute) throw localHostError("AMBLE_LOCAL_HOME_INVALID");
  if (trimmed.split(/[\\/]/).some((segment) => segment === "." || segment === "..")) {
    throw localHostError("AMBLE_LOCAL_HOME_INVALID");
  }
  return trimmed;
}

function positiveSeconds(value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw localHostError("AMBLE_LOCAL_HOST_INVALID_OPTION");
  }
  return Math.ceil(value);
}

/**
 * Rejects argv that this module must never produce: a removed launch flag, a
 * second selector, a duplicate `--home`, or a top-level agent `stop`. The
 * builders below are closed by construction; this is the runtime backstop that
 * keeps a future edit from quietly reintroducing one.
 */
export function assertSupportedArgv(argv: readonly string[]): readonly string[] {
  for (const flag of REMOVED_LAUNCH_FLAGS) {
    if (argv.includes(flag)) {
      throw localHostError("AMBLE_LOCAL_HOST_CLI_FAILED", { cliCode: "REMOVED_LAUNCH_OPTION" });
    }
  }
  if (argv.includes("--host") || argv.includes("--port") || argv.includes("--listen")) {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_FAILED", { cliCode: "TARGET_AMBIGUOUS" });
  }
  if (argv[0] !== "daemon") {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_FAILED", { cliCode: "TARGET_INVALID" });
  }
  const homes = argv.filter((argument) => argument === "--home").length;
  if (homes !== 1) {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_FAILED", { cliCode: "TARGET_AMBIGUOUS" });
  }
  if (argv.indexOf("stop") === 1) {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_FAILED", { cliCode: "TARGET_INVALID" });
  }
  return argv;
}

/** Argv plus the deadline the CLI itself was asked to enforce, in seconds. */
export interface DaemonArgs {
  readonly argv: readonly string[];
  /** `0` for verbs that take no `--timeout`. */
  readonly timeoutSeconds: number;
}

function daemonArgs(
  verb: LocalHostVerb,
  home: string,
  tail: readonly string[],
  timeoutSeconds = 0,
): DaemonArgs {
  return {
    argv: assertSupportedArgv(["daemon", "--json", verb, "--home", home, ...tail]),
    timeoutSeconds,
  };
}

export function daemonStartArgs(home: string, timeoutSeconds?: number): DaemonArgs {
  const seconds = positiveSeconds(timeoutSeconds, DEFAULT_START_SECONDS);
  return daemonArgs("start", home, ["--timeout", String(seconds)], seconds);
}

export function daemonStatusArgs(home: string): DaemonArgs {
  return daemonArgs("status", home, []);
}

export function daemonStopArgs(
  home: string,
  input: { force?: boolean; timeoutSeconds?: number } = {},
): DaemonArgs {
  const seconds = positiveSeconds(input.timeoutSeconds, DEFAULT_STOP_SECONDS);
  const tail = ["--timeout", String(seconds)];
  if (input.force === true) tail.push("--force");
  return daemonArgs("stop", home, tail, seconds);
}

/**
 * The hard deadline for the CLI process. For verbs with their own `--timeout`,
 * this sits above it so the CLI reports its own diagnostic first and the process
 * is not killed out from under a daemon that is still coming up or exiting.
 */
export function timeoutMsFor(verb: LocalHostVerb, args: DaemonArgs): number {
  if (verb === "status") return STATUS_TIMEOUT_MS;
  return args.timeoutSeconds * 1000 + GRACE_MS;
}

/**
 * Environment variables the CLI child may inherit from this extension host.
 *
 * This is an allowlist, not a subtraction. A VS Code extension host inherits the
 * developer's whole shell, including provider secrets, editor plumbing, proxy
 * credentials and Node inspector flags, and forwarding that to a second process
 * the extension launches would spread them well past their owner. The CLI reads
 * its own configuration from the selected home, so it needs nothing else.
 */
export const CHILD_ENV_ALLOWLIST: readonly string[] = [
  "PATH",
  "Path",
  "PATHEXT",
  "HOME",
  "HOMEDRIVE",
  "HOMEPATH",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "ProgramData",
  "ProgramFiles",
  "ProgramFiles(x86)",
  "ProgramW6432",
  "SystemDrive",
  "SystemRoot",
  "WINDIR",
  "COMSPEC",
  "SHELL",
  "LANG",
  "LC_ALL",
  "TZ",
  "TEMP",
  "TMP",
  "TMPDIR",
  "OS",
  "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE",
];

/**
 * Environment for the CLI child process.
 *
 * Built from the allowlist above, then made unambiguous: the selected home is
 * stated once, through `--home`, with ambient `AMBLE_HOME`/`PASEO_HOME` absent so
 * a developer's shell cannot redirect the daemon. `AMBLE_DESKTOP_MANAGED` and
 * `PASEO_DESKTOP_MANAGED` are never set: a daemon started from here is not the
 * desktop app's daemon, and claiming otherwise would make the desktop host adopt
 * and restart it on its own upgrade. `ELECTRON_RUN_AS_NODE` is not inherited
 * either; the launcher sets exactly the value it needs.
 */
export function buildChildEnv(source: NodeJS.ProcessEnv, home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of CHILD_ENV_ALLOWLIST) {
    const value = source[key];
    if (typeof value === "string") env[key] = value;
  }
  env.AMBLE_HOME = home;
  return env;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean {
  return record[key] === true;
}

function readPid(record: Record<string, unknown>): number | null {
  const value = record.pid;
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

const DAEMON_STATES: ReadonlySet<DaemonState> = new Set<DaemonState>([
  "stopped",
  "running",
  "not_ready",
]);
const REACHABILITIES: ReadonlySet<Reachability> = new Set<Reachability>([
  "reachable",
  "unreachable",
  "auth_required",
  "auth_failed",
  "not_probed",
]);

export function parseStatusPayload(
  payload: unknown,
  context: { home: string; executionMachineId: string; startedByExtension: boolean },
): LocalHostStatus {
  const record = asRecord(payload);
  const localDaemon = record?.localDaemon;
  const reachability = record?.connectedDaemon;
  if (!record || !DAEMON_STATES.has(localDaemon as DaemonState)) {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_UNREADABLE", { operation: "status" });
  }
  return {
    home: readString(record, "home") ?? context.home,
    executionMachineId: context.executionMachineId,
    daemon: localDaemon as DaemonState,
    pid: readPid(record),
    listen: readString(record, "listen"),
    serverId: readString(record, "serverId"),
    desktopManaged: readBoolean(record, "desktopManaged"),
    configuredListen: readString(record, "configuredListen"),
    logPath: readString(record, "logPath"),
    reachability: REACHABILITIES.has(reachability as Reachability)
      ? (reachability as Reachability)
      : "unknown",
    startedByExtension: context.startedByExtension,
  };
}

export type StartAction = "started" | "already_running";

export function parseStartPayload(payload: unknown): {
  action: StartAction;
  pid: number | null;
  listen: string | null;
} {
  const record = asRecord(payload);
  const action = record?.action;
  if (!record || (action !== "started" && action !== "already_running")) {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_UNREADABLE", { operation: "start" });
  }
  return { action, pid: readPid(record), listen: readString(record, "listen") };
}

export type StopAction = "stopped" | "not_running";

export function parseStopPayload(payload: unknown): {
  action: StopAction;
  pid: number | null;
  forced: boolean;
} {
  const record = asRecord(payload);
  const action = record?.action;
  if (!record || (action !== "stopped" && action !== "not_running")) {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_UNREADABLE", { operation: "stop" });
  }
  return { action, pid: readPid(record), forced: readBoolean(record, "forced") };
}

export function parseJsonPayload(text: string, operation: LocalHostVerb): unknown {
  const trimmed = text.trim();
  if (!trimmed) {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_UNREADABLE", { operation });
  }
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    throw localHostError("AMBLE_LOCAL_HOST_CLI_UNREADABLE", { operation });
  }
}

/**
 * The CLI renders failures as `{"error":{"code":…,"message":…}}` when JSON output
 * was requested. Only the shape is read; the message is never returned.
 */
export function parseErrorEnvelope(stderr: string): { code?: unknown } | null {
  if (!stderr.startsWith("{")) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stderr) as unknown;
  } catch {
    return null;
  }
  const error = asRecord(asRecord(parsed)?.error);
  return error ? { code: error.code } : null;
}

/**
 * Turns a failed invocation into a `LocalHostError`. Only the CLI's bare
 * diagnostic token survives; its message text, stack and paths are discarded.
 */
export function failedInvocationError(
  result: CliResult,
  operation: LocalHostVerb,
): ReturnType<typeof localHostError> {
  const context = { operation, exitCode: result.exitCode };
  if (result.timedOut) {
    return localHostError("AMBLE_LOCAL_HOST_CLI_TIMEOUT", context);
  }
  if (result.outputExceeded) {
    return localHostError("AMBLE_LOCAL_HOST_CLI_OUTPUT_EXCEEDED", context);
  }
  const stderr = result.stderr.trim();
  const envelope = parseErrorEnvelope(stderr);
  const code =
    sanitizeCliCode(envelope?.code) ?? (stderr ? sanitizeCliCodeFromText(stderr) : undefined);
  return localHostError("AMBLE_LOCAL_HOST_CLI_FAILED", {
    ...context,
    cliCode: code,
    exitCode: result.exitCode,
  });
}
