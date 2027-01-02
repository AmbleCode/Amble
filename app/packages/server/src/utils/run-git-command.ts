// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AsyncLocalStorage } from "node:async_hooks";
import { realpath } from "node:fs/promises";
import path from "node:path";
import type { Logger } from "pino";
import {
  createExternalCommandProcessEnv,
  type ExternalProcessEnv,
  type ProcessEnvRecord,
} from "../server/paseo-env.js";
import {
  GitCommandRuntimeMetricsWindow,
  type GitCommandRuntimeMetricsSnapshot,
} from "./git-command-runtime-metrics.js";
import {
  settleGitCommandTrace,
  spawnGitCommandTrace,
  startGitCommandTrace,
  submitGitCommandTrace,
} from "./git-command-trace.js";
import {
  DEFAULT_GIT_LAUNCH_CONFIG_ENTRIES,
  toGitConfigArgs,
  readRepositoryRootGitDir,
  readSafeBareRepositorySupport,
  resolveGitDiscovery,
} from "./git-repository-discovery.js";
import { spawnProcess } from "./spawn.js";
import { spawnOwnedGitProcess } from "./git-owned-process.js";
import { gitCommandWritesWorkingTree, runGitWithoutFollowingLinks } from "./worktree-links.js";
import type { OwnedPipedProcess } from "./project-process.js";
import { terminateWithTreeKill, type ProcessTerminator } from "./tree-kill.js";
import {
  GitProcessScheduler,
  type GitProcessPriority,
  resolveGitProcessPolicy,
  type GitProcessPolicy,
} from "./git-process-scheduler.js";
import { sharedSuspendGapDetector } from "./suspend-gap-detector.js";

const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_OUTPUT_BYTES = 20 * 1024 * 1024; // 20MB
const DEFAULT_STDERR_LIMIT = 2048;

let gitProcessScheduler = new GitProcessScheduler(resolveGitProcessPolicy({ env: process.env }));
let gitRuntimeMetrics = createGitCommandRuntimeMetricsWindow(gitProcessScheduler.policy);
const gitCommandPriority = new AsyncLocalStorage<GitProcessPriority>();

export function runWithGitCommandPriority<T>(priority: GitProcessPriority, operation: () => T): T {
  return gitCommandPriority.run(priority, operation);
}

function createGitCommandRuntimeMetricsWindow(policy: GitProcessPolicy) {
  return new GitCommandRuntimeMetricsWindow({
    concurrencyLimit: policy.maxProcessConcurrency,
    maxProcessesPerSecond: policy.maxProcessesPerSecond,
  });
}

export function configureGitProcessPolicy(policy: GitProcessPolicy): void {
  gitProcessScheduler = new GitProcessScheduler(policy);
  gitRuntimeMetrics = createGitCommandRuntimeMetricsWindow(policy);
}

let gitRepositoryDiscoveryBoundary: string | null = null;

/**
 * Host-owned data must not inherit a repository from an ancestor directory. A
 * development checkout (or a home directory that is itself a repository) would
 * otherwise make every host-managed directory — chat workspaces, staged files,
 * runtime state — look like part of that repository, exposing its branch,
 * remote and worktree root. Discovery still finds a repository that starts at
 * or below the boundary (managed worktrees, plugin clones).
 */
export function configureGitRepositoryDiscoveryBoundary(root: string | null): void {
  gitRepositoryDiscoveryBoundary = root;
}

/** The canonical data root used as that boundary; a relative home sets none. */
export async function resolveRepositoryDiscoveryBoundary(dataRoot: string): Promise<string | null> {
  if (!path.isAbsolute(dataRoot)) return null;
  return realpath(dataRoot).catch(() => path.resolve(dataRoot));
}

export interface GitCommandOptions {
  cwd: string;
  input?: string | Buffer;
  env?: ProcessEnvRecord;
  envOverlay?: ProcessEnvRecord;
  logger?: Pick<Logger, "trace">;
  timeout?: number;
  maxOutputBytes?: number;
  /** Raise it when a caller reads stderr as data. The default keeps only a diagnostic preview. */
  maxStderrBytes?: number;
  acceptExitCodes?: number[];
  signal?: AbortSignal;
  /** Fixed read-only callers with hooks/filters disabled may own only their direct process. */
  ownProcessTree?: boolean;
  /** Trusted host-only synchronous admission, after queue waits immediately before spawn. */
  beforeSpawn?(): void;
}

export interface GitCommandResult<Output = string> {
  stdout: Output;
  stderr: string;
  truncated: boolean;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
}
function assertGitSpawnAdmission(options: GitCommandOptions) {
  options.beforeSpawn?.();
}

function gitExecutionLimits(options: GitCommandOptions) {
  return {
    timeout: options.timeout ?? DEFAULT_TIMEOUT_MS,
    maxOutputBytes: options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES,
    acceptExitCodes: options.acceptExitCodes ?? [0],
  };
}

export type RunGitCommand = (
  args: string[],
  options: GitCommandOptions,
) => Promise<GitCommandResult>;

export interface GitCommandRunnerOptions {
  /** Overrides the ambient `runWithGitCommandPriority` lane for every command this runner starts. */
  priority?: GitProcessPriority;
  terminate?: ProcessTerminator;
}

export function createRunGitCommand(
  provenance: string,
  runnerOptions: GitCommandRunnerOptions = {},
): RunGitCommand {
  return (args, options) =>
    executeGitCommand(args, options, decodeUtf8, {
      provenance,
      priority: runnerOptions.priority,
      terminate: runnerOptions.terminate,
    });
}

export interface GitCommandMetric {
  args: string[];
  cwd: string;
  startedAtMs: number;
  durationMs: number;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  success: boolean;
}

export interface GitCommandMetricsSnapshot {
  commands: GitCommandMetric[];
  submissions: GitCommandSubmissionMetric[];
  submitted: number;
  started: number;
  completed: number;
  active: number;
  pending: number;
  total: number;
  failed: number;
  maxConcurrent: number;
}

export interface GitCommandSubmissionMetric {
  args: string[];
  cwd: string;
  priority: GitProcessPriority;
  provenance: string;
}

interface GitCommandMetricsState {
  commands: GitCommandMetric[];
  submissions: GitCommandSubmissionMetric[];
  submitted: number;
  started: number;
  completed: number;
  active: number;
  maxConcurrent: number;
  lastSubmittedAtMs: number;
}

let gitCommandMetricsState: GitCommandMetricsState | null = null;

export function startGitCommandMetrics(): void {
  gitCommandMetricsState = {
    commands: [],
    submissions: [],
    submitted: 0,
    started: 0,
    completed: 0,
    active: 0,
    maxConcurrent: 0,
    lastSubmittedAtMs: Date.now(),
  };
}

export function stopGitCommandMetrics(): GitCommandMetricsSnapshot {
  const state = gitCommandMetricsState;
  if (!state) {
    return {
      commands: [],
      submissions: [],
      submitted: 0,
      started: 0,
      completed: 0,
      active: 0,
      pending: 0,
      total: 0,
      failed: 0,
      maxConcurrent: 0,
    };
  }
  const unfinished = state.submitted - state.completed;
  if (unfinished > 0) {
    throw new Error(
      `Cannot stop Git command metrics while ${unfinished} submitted commands are unfinished`,
    );
  }
  gitCommandMetricsState = null;
  return snapshotGitCommandMetricsState(state);
}

export function getGitCommandMetrics(): GitCommandMetricsSnapshot {
  const state = gitCommandMetricsState;
  if (!state) {
    return stopGitCommandMetrics();
  }
  return snapshotGitCommandMetricsState(state);
}

export async function waitForGitCommandMetricsIdle(options: {
  quietMs: number;
  timeoutMs: number;
}): Promise<void> {
  const startedAtMs = Date.now();
  while (true) {
    const state = gitCommandMetricsState;
    if (!state) {
      throw new Error("Git command metrics are not running");
    }
    const isComplete = state.completed === state.submitted;
    const hasBeenQuiet = Date.now() - state.lastSubmittedAtMs >= options.quietMs;
    if (isComplete && hasBeenQuiet) {
      return;
    }
    if (Date.now() - startedAtMs >= options.timeoutMs) {
      const unfinished = state.submitted - state.completed;
      throw new Error(
        `Timed out waiting for Git command metrics to become idle (${unfinished} unfinished)`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function snapshotGitCommandMetricsState(state: GitCommandMetricsState): GitCommandMetricsSnapshot {
  return {
    commands: [...state.commands],
    submissions: state.submissions.map((submission) => ({
      ...submission,
      args: [...submission.args],
    })),
    submitted: state.submitted,
    started: state.started,
    completed: state.completed,
    active: state.active,
    pending: state.submitted - state.started,
    total: state.commands.length,
    failed: state.commands.filter((command) => !command.success).length,
    maxConcurrent: state.maxConcurrent,
  };
}

export function snapshotGitCommandRuntimeMetrics(): GitCommandRuntimeMetricsSnapshot {
  return gitRuntimeMetrics.snapshotAndReset({
    active: gitProcessScheduler.activeCount,
    pending: gitProcessScheduler.pendingCount,
  });
}

function submitGitCommandMetric(
  args: string[],
  cwd: string,
  priority: GitProcessPriority,
  provenance = "unattributed",
): GitCommandMetricsState | null {
  const state = gitCommandMetricsState;
  if (!state) {
    return null;
  }
  state.submissions.push({ args: [...args], cwd, priority, provenance });
  state.submitted += 1;
  state.lastSubmittedAtMs = Date.now();
  return state;
}

function beginGitCommandMetric(state: GitCommandMetricsState | null): void {
  if (!state) {
    return;
  }
  state.started += 1;
  state.active += 1;
  state.maxConcurrent = Math.max(state.maxConcurrent, state.active);
}

function finishGitCommandMetric(
  state: GitCommandMetricsState | null,
  metric: GitCommandMetric,
): void {
  if (!state) {
    return;
  }
  state.active = Math.max(0, state.active - 1);
  state.completed += 1;
  state.commands.push(metric);
}

function mergeEnvOverlays(
  env: ProcessEnvRecord | undefined,
  envOverlay: ProcessEnvRecord | undefined,
): ProcessEnvRecord | undefined {
  if (!env) {
    return envOverlay;
  }
  if (!envOverlay) {
    return env;
  }
  return { ...env, ...envOverlay };
}

function withRepositoryDiscoveryBoundary(
  envOverlay: ProcessEnvRecord | undefined,
): ProcessEnvRecord | undefined {
  if (!gitRepositoryDiscoveryBoundary || envOverlay?.GIT_CEILING_DIRECTORIES) {
    return envOverlay;
  }
  return { ...envOverlay, GIT_CEILING_DIRECTORIES: gitRepositoryDiscoveryBoundary };
}

function getEnvOverlayKeys(envOverlay: ProcessEnvRecord | undefined): string[] {
  return Object.keys(envOverlay ?? {}).sort();
}

function commandEnvironmentOverlay(options: Pick<GitCommandOptions, "env" | "envOverlay">) {
  return withRepositoryDiscoveryBoundary(mergeEnvOverlays(options.env, options.envOverlay));
}

/** Current fixed Git environment, using the same discovery overlay as both process owners. */
export function resolveGitCommandEnvironment(
  options: Pick<GitCommandOptions, "env" | "envOverlay"> = {},
): ExternalProcessEnv {
  const overlay = commandEnvironmentOverlay(options);
  return createExternalCommandProcessEnv("git", process.env, ...(overlay ? [overlay] : []));
}

function decodeUtf8(output: Buffer): string {
  return output.toString("utf8");
}

interface GitCommandSubmission {
  provenance?: string;
  priority?: GitProcessPriority;
  terminate?: ProcessTerminator;
}

/** Binary stdout preserves cat-file byte framing before text decoding. */
export function runGitCommandBytes(
  args: string[],
  options: GitCommandOptions,
): Promise<GitCommandResult<Buffer>> {
  return executeGitCommand(args, options, (output) => output, {});
}

function executeGitCommand<Output>(
  args: string[],
  options: GitCommandOptions,
  decode: (output: Buffer) => Output,
  submission: GitCommandSubmission,
): Promise<GitCommandResult<Output>> {
  const submit = () => submitGitCommand(args, options, decode, submission);
  // Git for Windows follows junctions, so commands that write files run with links taken out.
  if (process.platform !== "win32" || !gitCommandWritesWorkingTree(args)) return submit();
  const workTree = options.envOverlay?.GIT_WORK_TREE ?? options.env?.GIT_WORK_TREE;
  return runGitWithoutFollowingLinks(
    args,
    { cwd: options.cwd, workTree, runGit: runGitCommand },
    submit,
  );
}

function submitGitCommand<Output>(
  args: string[],
  options: GitCommandOptions,
  decode: (output: Buffer) => Output,
  submission: GitCommandSubmission,
): Promise<GitCommandResult<Output>> {
  const aborted = () =>
    Object.assign(new Error("Git command aborted"), {
      name: "AbortError",
      code: "GIT_COMMAND_ABORTED",
    });
  if (options.signal?.aborted) return Promise.reject(aborted());
  let started = false;
  const priority = submission.priority ?? gitCommandPriority.getStore() ?? "normal";
  // Read at submission: the scheduler may start the process from another async context.
  const repositoryRootGitDir = readRepositoryRootGitDir(options.cwd);
  const metricsState = submitGitCommandMetric(args, options.cwd, priority, submission.provenance);
  const commandTrace = submitGitCommandTrace(args, options.cwd, {
    active: gitProcessScheduler.activeCount,
    pending: gitProcessScheduler.pendingCount,
  });
  const runtimeMetric = gitRuntimeMetrics.submit(getGitOperation(args), submission.provenance);
  const submittedMonotonicMs = performance.now();
  const spawnCommand = (launch: GitLaunch) => {
    let releaseProcessSlot!: () => void;
    const exited = new Promise<void>((resolve) => {
      releaseProcessSlot = resolve;
    });
    const resultPromise = new Promise<GitCommandResult<Output>>((resolve, reject) => {
      startGitCommandTrace(commandTrace, {
        active: gitProcessScheduler.activeCount,
        pending: gitProcessScheduler.pendingCount,
      });
      gitRuntimeMetrics.start(runtimeMetric);
      const { timeout, maxOutputBytes, acceptExitCodes } = gitExecutionLimits(options);
      const maxStderrBytes = options.maxStderrBytes ?? DEFAULT_STDERR_LIMIT;
      const command = formatGitCommand(args);
      const envOverlay = mergeEnvOverlays(commandEnvironmentOverlay(options), launch.envOverlay);
      const startedAt = Date.now();
      beginGitCommandMetric(metricsState);
      const logger = typeof options.logger?.trace === "function" ? options.logger : undefined;
      const traceContext = logger
        ? {
            command: "git",
            args,
            cwd: options.cwd,
            timeout,
            maxOutputBytes,
            acceptExitCodes,
            envOverlayKeys: getEnvOverlayKeys(envOverlay),
          }
        : null;

      if (logger && traceContext) {
        logger.trace(traceContext, "Spawning git command");
      }

      let settled = false;
      let metricFinished = false;
      let processError: Error | null = null;
      let processExit: { exitCode: number | null; signal: NodeJS.Signals | null } | null = null;
      let timeoutError: Error | null = null;
      let abortError: Error | null = null;
      let abortListener: (() => void) | undefined;
      let abortTermination: Promise<unknown> | undefined;
      let truncated = false;
      let stdoutBytes = 0;
      let stderrBytes = 0;
      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
      let termination: Promise<unknown> | undefined;

      const settle = (callback: () => void) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (abortListener) options.signal?.removeEventListener("abort", abortListener);
        callback();
      };

      const finishMetricOnce = (
        metric: GitCommandMetric,
        timedOut = false,
        suspend?: { spannedSuspend: boolean; suspendGapMs: number },
      ) => {
        if (metricFinished) return;
        metricFinished = true;
        finishGitCommandMetric(metricsState, metric);
        gitRuntimeMetrics.finish(runtimeMetric, {
          success: metric.success,
          timedOut,
          ...(suspend?.spannedSuspend
            ? { spannedSuspend: true, suspendGapMs: suspend.suspendGapMs }
            : {}),
        });
      };

      const settleTimeoutTrace = (
        exitCode: number | null,
        signal: NodeJS.Signals | null,
        suspend?: { spannedSuspend: boolean; suspendGapMs: number },
      ) => {
        settleGitCommandTrace(commandTrace, {
          outcome: "timed_out",
          exitCode,
          signal,
          ...(suspend?.spannedSuspend
            ? { spannedSuspend: true, suspendGapMs: suspend.suspendGapMs }
            : {}),
        });
      };

      const markProcessExited = (exitCode: number | null, signal: NodeJS.Signals | null) => {
        if (processExit) return;
        processExit = { exitCode, signal };
        const timedOut = timeoutError !== null;
        const suspend = sharedSuspendGapDetector.measureOverlap(
          submittedMonotonicMs,
          performance.now(),
        );
        finishMetricOnce(
          {
            args,
            cwd: options.cwd,
            startedAtMs: startedAt,
            durationMs: Date.now() - startedAt,
            exitCode,
            signal,
            success:
              !timedOut &&
              !processError &&
              !abortError &&
              (truncated || acceptExitCodes.includes(exitCode ?? -1)),
          },
          timedOut,
          suspend,
        );
        releaseProcessSlot();
        if (timedOut) {
          settleTimeoutTrace(exitCode, signal, suspend);
        }
      };

      const rejectSpawnFailure = (error: unknown) => {
        processError = error instanceof Error ? error : new Error(String(error));
        markProcessExited(null, null);
        const suspend = sharedSuspendGapDetector.measureOverlap(
          submittedMonotonicMs,
          performance.now(),
        );
        settleGitCommandTrace(commandTrace, {
          outcome: "spawn_error",
          exitCode: null,
          signal: null,
          ...(suspend.spannedSuspend
            ? { spannedSuspend: true, suspendGapMs: suspend.suspendGapMs }
            : {}),
        });
        settle(() => reject(processError));
      };

      if (options.signal?.aborted) {
        rejectSpawnFailure(options.signal.reason);
        return;
      }

      let child: ReturnType<typeof spawnProcess>;
      let owned: OwnedPipedProcess | undefined;
      if (options.signal?.aborted) {
        rejectSpawnFailure(aborted());
        return;
      }
      const spawnChild = () => {
        assertGitSpawnAdmission(options);
        let spawnedChild: ReturnType<typeof spawnProcess>;
        if (options.signal && options.ownProcessTree !== false) {
          owned = spawnOwnedGitProcess([...launch.configArgs, ...args], {
            cwd: options.cwd,
            envOverlay,
            beforeSpawn: () => assertGitSpawnAdmission(options),
          });
          const processOwner = owned;
          spawnedChild = Object.assign(processOwner, {
            kill: () => {
              void processOwner.stop().catch(() => undefined);
              return true;
            },
          }) as unknown as ReturnType<typeof spawnProcess>;
          if (options.input === undefined) owned.stdin.end();
          owned.once("exit", () => {
            void processOwner.stop().catch((error: Error) => {
              processError = error;
            });
          });
        } else
          spawnedChild = spawnProcess("git", [...launch.configArgs, ...args], {
            cwd: options.cwd,
            envOverlay,
            shell: false,
            detached: process.platform !== "win32",
            stdio: [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
          });
        if (spawnedChild.pid !== undefined) spawnGitCommandTrace(commandTrace, spawnedChild.pid);
        else if (commandTrace) {
          // A proxied child can close before a promise continuation runs, so listen for spawn.
          spawnedChild.once("spawn", () => spawnGitCommandTrace(commandTrace, spawnedChild.pid));
        }
        return spawnedChild;
      };
      try {
        child = spawnChild();
      } catch (error) {
        rejectSpawnFailure(error);
        return;
      }

      const stdout = child.stdout;
      const stderr = child.stderr;
      if (!stdout || !stderr) {
        child.kill("SIGKILL");
        rejectSpawnFailure(new Error("Git process did not expose piped stdout and stderr"));
        return;
      }

      const terminate = () => {
        // An owned process tree stops itself; the rest are killed as a tree here.
        return (termination ??= owned
          ? Promise.resolve(child.kill("SIGKILL"))
          : (submission.terminate ?? terminateWithTreeKill)(child, {
              gracefulSignal: "SIGKILL",
              forceSignal: "SIGKILL",
              gracefulTimeoutMs: 0,
              forceTimeoutMs: 5_000,
              ownsProcessGroup: process.platform !== "win32",
              processGroupOnly: process.platform !== "win32",
            }));
      };

      timer = setTimeout(() => {
        timeoutError = new Error(`Git command timed out after ${timeout}ms: ${command}`);
        if (owned)
          void owned.stop().then(
            () => settle(() => reject(timeoutError)),
            () =>
              settle(() =>
                reject(
                  Object.assign(new Error("Git process cleanup could not be confirmed"), {
                    code: "GIT_PROCESS_CLEANUP_UNCONFIRMED",
                  }),
                ),
              ),
          );
        else void terminate().finally(() => settle(() => reject(timeoutError)));
        if (processExit) {
          settleTimeoutTrace(processExit.exitCode, processExit.signal);
        }
      }, timeout);

      stdout.on("data", (chunk: Buffer | string) => {
        if (settled || truncated) return;

        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const remainingBytes = maxOutputBytes - stdoutBytes;

        if (remainingBytes <= 0) {
          truncated = true;
          void terminate();
          return;
        }

        if (buffer.length > remainingBytes) {
          stdoutChunks.push(buffer.subarray(0, remainingBytes));
          stdoutBytes += remainingBytes;
          truncated = true;
          void terminate();
          return;
        }

        stdoutChunks.push(buffer);
        stdoutBytes += buffer.length;
      });

      stderr.on("data", (chunk: Buffer | string) => {
        if (settled || stderrBytes >= maxStderrBytes) return;

        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const remainingBytes = maxStderrBytes - stderrBytes;

        if (buffer.length > remainingBytes) {
          stderrChunks.push(buffer.subarray(0, remainingBytes));
          stderrBytes += remainingBytes;
          return;
        }

        stderrChunks.push(buffer);
        stderrBytes += buffer.length;
      });

      child.on("error", (error) => {
        processError = error;
        if (logger && traceContext) {
          logger.trace(
            {
              ...traceContext,
              err: error,
              durationMs: Date.now() - startedAt,
            },
            "Git command process error",
          );
        }
      });

      if (options.input !== undefined) {
        child.stdin!.on("error", (error: NodeJS.ErrnoException) => {
          // A command may close stdin when it exits or reaches the output limit.
          if (error.code !== "EPIPE") {
            processError = error;
            void terminate();
          }
        });
        child.stdin!.end(options.input);
      }

      child.on("exit", markProcessExited);

      child.on("close", async (exitCode, signal) => {
        if (timer) clearTimeout(timer);
        if (termination) await termination;
        markProcessExited(exitCode, signal);
        const result: GitCommandResult<Output> = {
          stdout: decode(Buffer.concat(stdoutChunks)),
          stderr: Buffer.concat(stderrChunks).toString("utf8"),
          truncated,
          exitCode,
          signal,
        };
        const suspend = sharedSuspendGapDetector.measureOverlap(
          submittedMonotonicMs,
          performance.now(),
        );
        if (logger && traceContext) {
          logger.trace(
            {
              ...traceContext,
              durationMs: Date.now() - startedAt,
              exitCode,
              signal,
              truncated,
              stdoutBytes,
              stderrBytes,
              ...(suspend.spannedSuspend
                ? { spannedSuspend: true, suspendGapMs: suspend.suspendGapMs }
                : {}),
            },
            "Git command closed",
          );
        }

        if (timeoutError) {
          return;
        }
        if (abortError) {
          void abortTermination?.then(
            () => settle(() => reject(abortError)),
            () =>
              settle(() =>
                reject(
                  Object.assign(new Error("Git process cleanup could not be confirmed"), {
                    code: "GIT_PROCESS_CLEANUP_UNCONFIRMED",
                  }),
                ),
              ),
          );
          return;
        }

        if (processError) {
          settleGitCommandTrace(commandTrace, {
            outcome: "spawn_error",
            exitCode,
            signal,
            ...(suspend.spannedSuspend
              ? { spannedSuspend: true, suspendGapMs: suspend.suspendGapMs }
              : {}),
          });
          settle(() => reject(processError));
          return;
        }

        settleGitCommandTrace(commandTrace, {
          outcome: "closed",
          exitCode,
          signal,
          truncated,
          ...(suspend.spannedSuspend
            ? { spannedSuspend: true, suspendGapMs: suspend.suspendGapMs }
            : {}),
        });

        if (!truncated && !acceptExitCodes.includes(exitCode ?? -1)) {
          const stderrPreview = result.stderr.trim() || "(no stderr)";
          const truncationNote = result.truncated ? " (stdout truncated)" : "";

          settle(() =>
            reject(
              new Error(
                `Git command failed: ${command}${truncationNote} (exit code: ${String(exitCode)}, signal: ${signal ?? "none"})\n${stderrPreview}`,
              ),
            ),
          );
          return;
        }

        settle(() => resolve(result));
      });
      abortListener = () => {
        if (settled || abortError) return;
        abortError = aborted();
        if (timer) clearTimeout(timer);
        abortTermination = Promise.resolve().then(async () => {
          if (owned) {
            await owned.stop();
            return "terminated";
          }
          if (options.ownProcessTree === false) {
            const closed = new Promise<void>((resolveClosed) => child.once("close", resolveClosed));
            child.kill("SIGKILL");
            if (!processExit) await exited;
            if (!processExit) await closed;
            return "terminated";
          }
          throw Object.assign(new Error("Git process ownership is unavailable"), {
            code: "GIT_PROCESS_CLEANUP_UNCONFIRMED",
          });
        });
        void abortTermination.then(
          (result) => {
            settleGitCommandTrace(commandTrace, {
              outcome: "closed",
              exitCode: processExit?.exitCode ?? null,
              signal: processExit?.signal ?? null,
            });
            return settle(() =>
              reject(
                result === "kill-timeout"
                  ? new Error("Git command cancellation could not confirm termination")
                  : abortError,
              ),
            );
            return undefined;
          },
          () =>
            settle(() =>
              reject(
                Object.assign(new Error("Git process cleanup could not be confirmed"), {
                  code: "GIT_PROCESS_CLEANUP_UNCONFIRMED",
                }),
              ),
            ),
        );
      };
      options.signal?.addEventListener("abort", abortListener, { once: true });
      if (options.signal?.aborted) abortListener();
    });
    return { result: resultPromise, exited };
  };
  // The process slot stays held through the launch lookup because `exited`
  // settles only after the spawned process exits. `resolveGitLaunch` never rejects.
  const startCommand = () => {
    started = true;
    const spawned = resolveGitLaunch(options, repositoryRootGitDir).then(spawnCommand);
    return {
      result: spawned.then((scheduled) => scheduled.result),
      exited: spawned.then((scheduled) => scheduled.exited),
    };
  };
  const promise = gitProcessScheduler.run(startCommand, { priority });
  gitRuntimeMetrics.observeLimiter(
    gitProcessScheduler.activeCount,
    gitProcessScheduler.pendingCount,
  );
  if (!options.signal) return promise;
  // A canceled queued command rejects promptly and cannot launch when admitted.
  return new Promise((resolve, reject) => {
    const queuedAbort = () => {
      if (!started) reject(aborted());
    };
    options.signal!.addEventListener("abort", queuedAbort, { once: true });
    void promise
      .then(resolve, reject)
      .finally(() => options.signal!.removeEventListener("abort", queuedAbort));
    if (options.signal!.aborted) queuedAbort();
  });
}

interface GitLaunch {
  configArgs: string[];
  envOverlay: ProcessEnvRecord;
}

// `core.quotepath=false` makes git emit raw UTF-8 paths instead of
// octal-escaping non-ASCII bytes (e.g. `测试文件.txt` vs `"\346\265\213..."`).
// `core.fsmonitor=false` prevents repository config from launching a command.
async function resolveGitLaunch(
  options: GitCommandOptions,
  repositoryRootGitDir: string | null,
): Promise<GitLaunch> {
  const discovery = await resolveGitDiscovery({
    cwd: options.cwd,
    repositoryRootGitDir,
    gitDirSet: Boolean(options.envOverlay?.GIT_DIR ?? options.env?.GIT_DIR ?? process.env.GIT_DIR),
    safeBareRepositorySupported: await readSafeBareRepositorySupport(),
  });
  return {
    configArgs: [...toGitConfigArgs(DEFAULT_GIT_LAUNCH_CONFIG_ENTRIES), ...discovery.configArgs],
    envOverlay: discovery.envOverlay,
  };
}

export const runGitCommand: RunGitCommand = (args, options) =>
  executeGitCommand(args, options, decodeUtf8, {});

export function runGitWithLiteralPaths(
  args: string[],
  paths: readonly string[],
  options: GitCommandOptions,
): Promise<GitCommandResult> {
  // Inherited literal mode would treat the prefix as part of the filename.
  return runGitCommand([...args, "--", ...paths.map((literal) => `:(literal)${literal}`)], {
    ...options,
    envOverlay: { ...options.envOverlay, GIT_LITERAL_PATHSPECS: undefined },
  });
}

function formatGitCommand(args: string[]): string {
  return ["git", ...args].join(" ");
}

function getGitOperation(args: string[]): string {
  return args[0] === "-c" ? (args[2] ?? "unknown") : (args[0] ?? "unknown");
}
