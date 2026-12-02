/**
 * Optional local-host mode: an explicit Amble CLI daemon on this machine.
 *
 * This service is a thin, explicit lifecycle over the installed CLI. It is not a
 * second orchestration core and it does not import server bootstrap code: it
 * composes the daemon verbs the installed `@amblecode/cli` already owns, and the
 * daemon it starts is that CLI's daemon.
 *
 * Boundaries this service holds:
 *
 * - Nothing happens on construction. Activation, opening a folder and connecting
 *   must not start a daemon, a provider or a browser.
 * - Every call names its home explicitly. There is no ambient default and no
 *   remembered selection, so the parent can never act on a home the person did
 *   not choose. `assertLocalHome` rejects relative and traversing paths.
 * - `start` observes first. A matching daemon that is already running for that
 *   home is reused and reported as `alreadyRunning`; the start verb is not issued
 *   at all. That is what prevents a second daemon on one home.
 * - One in-flight lifecycle per home. A duplicate or racing `start`/`stop` is
 *   rejected, not queued and not coalesced.
 * - `dispose()` releases this extension host's bookkeeping only. It never stops
 *   a daemon, because the daemon outlives the editor window and may be running
 *   someone's agents. Stopping is always an explicit request.
 * - Untrusted workspaces may read status but may not start or stop a host.
 * - Errors are fixed text plus the CLI's bare diagnostic code. Raw stdout,
 *   stderr, stacks and CLI paths never reach a message, a log or a webview.
 */
import {
  assertLocalHome,
  buildChildEnv,
  daemonStartArgs,
  daemonStatusArgs,
  daemonStopArgs,
  failedInvocationError,
  parseJsonPayload,
  parseStartPayload,
  parseStatusPayload,
  parseStopPayload,
  timeoutMsFor,
  type CliRequest,
  type CliResult,
  type LocalHostStatus,
} from "./cli";
import { localHostError } from "./errors";
import { editorNodeRuntime, resolveCliExecutable, runCliProcess, type NodeRuntime } from "./runner";

export interface LocalHostEnvironment {
  /**
   * Stable identity of the machine that runs this extension host and executes
   * the daemon. It is reported on every status so a remote editor never presents
   * a remote daemon as the person's local computer.
   */
  readonly executionMachineId: string;
  /**
   * A browser-only extension host has no process layer and cannot run a local
   * Node daemon. That host must connect to a running host instead.
   */
  readonly canRunDaemon: boolean;
}

export interface LocalHostDependencies {
  readonly environment: LocalHostEnvironment;
  /** VS Code workspace trust for the folder that asked for the daemon. */
  readonly isWorkspaceTrusted: () => boolean;
  /**
   * Absolute path to a CLI entry to use instead of resolving an alias. Supply
   * this when the parent knows its own Node or CLI entry; it is the only way to
   * get argv-only execution of a Windows `.cmd` install without the npm layout.
   */
  readonly executablePath?: string;
  /** Injected executable resolution. Defaults to a PATH search for the aliases. */
  readonly resolveExecutable?: () => string | null;
  /** Injected process port. Defaults to an argv-only spawn, never a shell. */
  readonly runCli?: (request: CliRequest) => Promise<CliResult>;
  /** Node runtime used to execute a resolved script entry on Windows. */
  readonly runtime?: NodeRuntime;
  /** Environment the child CLI inherits. Defaults to this process's environment. */
  readonly baseEnv?: NodeJS.ProcessEnv;
}

export interface StartLocalHostInput {
  /** Absolute daemon home the person selected. */
  readonly home: string;
  /** Readiness deadline in seconds. The CLI's own default applies when absent. */
  readonly timeoutSeconds?: number;
}

export interface StatusLocalHostInput {
  readonly home: string;
}

export interface StopLocalHostInput {
  readonly home: string;
  /** Permit the CLI's forced local cleanup. Never implied. */
  readonly force?: boolean;
  /** Graceful exit deadline in seconds. */
  readonly timeoutSeconds?: number;
}

export interface StartLocalHostResult {
  readonly kind: "started" | "alreadyRunning";
  readonly status: LocalHostStatus;
}

export interface StopLocalHostResult {
  readonly kind: "stopped" | "notRunning";
  readonly status: LocalHostStatus;
}

export interface LocalHostService {
  /** Read-only observation. Permitted in an untrusted workspace. */
  status(input: StatusLocalHostInput): Promise<LocalHostStatus>;
  /** Reuses a matching running daemon, otherwise starts one. Never auto-invoked. */
  start(input: StartLocalHostInput): Promise<StartLocalHostResult>;
  /** Explicit stop of the selected home's daemon. */
  stop(input: StopLocalHostInput): Promise<StopLocalHostResult>;
  /** Releases in-process resources only. Never stops a daemon. */
  dispose(): void;
}

export function createLocalHostService(deps: LocalHostDependencies): LocalHostService {
  const { environment } = deps;
  if (!environment.executionMachineId.trim()) {
    throw localHostError("AMBLE_LOCAL_HOST_UNSUPPORTED_HOST");
  }
  const baseEnv = deps.baseEnv ?? process.env;
  const runtime = deps.runtime ?? editorNodeRuntime();
  let disposed = false;
  const inFlight = new Map<string, symbol>();
  /** Homes this extension host started, for honest ownership reporting only. */
  const startedHomes = new Set<string>();

  function alive() {
    if (disposed) throw localHostError("AMBLE_LOCAL_HOST_DISPOSED");
  }

  function assertCanRun() {
    if (!environment.canRunDaemon) throw localHostError("AMBLE_LOCAL_HOST_UNSUPPORTED_HOST");
  }

  function assertTrusted() {
    if (deps.isWorkspaceTrusted() !== true) throw localHostError("AMBLE_LOCAL_HOST_UNTRUSTED");
  }

  function executable(): string {
    const configured = deps.executablePath?.trim();
    if (configured) return configured;
    // A resolver that returns null is a decision, not a missing dependency: only
    // an absent port falls back to the default PATH search.
    const resolved = deps.resolveExecutable ? deps.resolveExecutable() : resolveCliExecutable();
    if (!resolved) throw localHostError("AMBLE_LOCAL_HOST_CLI_MISSING");
    return resolved;
  }

  /** One lifecycle per home. A second request is rejected, not queued. */
  function exclusive<T>(home: string, work: () => Promise<T>): Promise<T> {
    if (inFlight.has(home)) {
      return Promise.reject(localHostError("AMBLE_LOCAL_HOST_BUSY"));
    }
    const token = Symbol(home);
    inFlight.set(home, token);
    return work().finally(() => {
      if (inFlight.get(home) === token) inFlight.delete(home);
    });
  }

  async function invoke(verb: CliRequest["verb"], request: CliRequest): Promise<CliResult> {
    let result: CliResult;
    try {
      result = await (deps.runCli ? deps.runCli(request) : runCliProcess(request, runtime));
    } catch (error) {
      if (error instanceof Error && error.name === "LocalHostError") throw error;
      throw localHostError("AMBLE_LOCAL_HOST_CLI_MISSING", { operation: verb });
    }
    if (result.timedOut || result.outputExceeded || result.exitCode !== 0) {
      throw failedInvocationError(result, verb);
    }
    return result;
  }

  async function observe(home: string): Promise<LocalHostStatus> {
    const args = daemonStatusArgs(home);
    const result = await invoke("status", {
      verb: "status",
      executable: executable(),
      argv: args.argv,
      home,
      timeoutMs: timeoutMsFor("status", args),
      env: buildChildEnv(baseEnv, home),
    });
    return parseStatusPayload(parseJsonPayload(result.stdout, "status"), {
      home,
      executionMachineId: environment.executionMachineId,
      startedByExtension: startedHomes.has(home),
    });
  }

  function isMatchingRunningDaemon(status: LocalHostStatus, home: string): boolean {
    return status.daemon === "running" && status.pid !== null && status.home === home;
  }

  return {
    async status(input): Promise<LocalHostStatus> {
      alive();
      const home = assertLocalHome(input.home);
      assertCanRun();
      return exclusive(home, () => observe(home));
    },

    async start(input): Promise<StartLocalHostResult> {
      alive();
      const home = assertLocalHome(input.home);
      assertCanRun();
      assertTrusted();
      return exclusive(home, async () => {
        const before = await observe(home);
        if (isMatchingRunningDaemon(before, home)) {
          return { kind: "alreadyRunning", status: before };
        }
        const args = daemonStartArgs(home, input.timeoutSeconds);
        const result = await invoke("start", {
          verb: "start",
          executable: executable(),
          argv: args.argv,
          home,
          timeoutMs: timeoutMsFor("start", args),
          env: buildChildEnv(baseEnv, home),
        });
        const payload = parseStartPayload(parseJsonPayload(result.stdout, "start"));
        if (payload.action === "started") startedHomes.add(home);
        const after = await observe(home);
        if (
          payload.action === "already_running" &&
          before.pid !== null &&
          after.pid !== null &&
          before.pid !== after.pid
        ) {
          throw localHostError("AMBLE_LOCAL_HOST_CLI_FAILED", {
            operation: "start",
            cliCode: "DAEMON_REPLACED",
          });
        }
        return {
          kind: payload.action === "started" ? "started" : "alreadyRunning",
          status: after,
        };
      });
    },

    async stop(input): Promise<StopLocalHostResult> {
      alive();
      const home = assertLocalHome(input.home);
      assertCanRun();
      assertTrusted();
      return exclusive(home, async () => {
        const args = daemonStopArgs(home, {
          force: input.force,
          timeoutSeconds: input.timeoutSeconds,
        });
        const result = await invoke("stop", {
          verb: "stop",
          executable: executable(),
          argv: args.argv,
          home,
          timeoutMs: timeoutMsFor("stop", args),
          env: buildChildEnv(baseEnv, home),
        });
        const payload = parseStopPayload(parseJsonPayload(result.stdout, "stop"));
        if (payload.action === "stopped") startedHomes.delete(home);
        const after = await observe(home);
        return {
          kind: payload.action === "stopped" ? "stopped" : "notRunning",
          status: after,
        };
      });
    },

    dispose(): void {
      // Deliberately does not stop anything. The daemon survives the editor
      // window, and it may be running another person's agents.
      disposed = true;
      inFlight.clear();
      startedHomes.clear();
    },
  };
}
