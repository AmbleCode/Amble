// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  createOpencodeClient,
  type GlobalEvent,
  type OpencodeClient,
} from "@opencode-ai/sdk/v2/client";
import type { Logger } from "pino";

export type OpenCodeEventSourceInput = GlobalEvent | { type: "server-exited"; error: Error };

export interface OpenCodeEventSource {
  ready(): Promise<void>;
  subscribe(listener: (input: OpenCodeEventSourceInput) => void): () => void;
  diagnostics?(): OpenCodeEventStreamDiagnostics;
}

export interface OpenCodeEventStreamDiagnostics {
  attempt: number;
  phase: "first-record" | "stream";
  elapsedMs: number;
  lastOutcome?: "ended" | "error" | "watchdog";
  lastError?: string;
}

export interface OpenCodeEventConsumerTiming {
  arm(delayMs: number, callback: () => void): () => void;
  wait(delayMs: number, signal: AbortSignal): Promise<void>;
}

export interface OpenCodeEventConsumerOptions {
  serverUrl: string;
  processExit: Promise<Error>;
  listening?: Promise<void>;
  logger: Pick<Logger, "debug" | "warn">;
  createClient?: (baseUrl: string) => OpencodeClient;
  timing?: OpenCodeEventConsumerTiming;
  /** Jitter source in [0, 1); injectable so tests get deterministic delays. */
  random?: () => number;
  now?: () => number;
  /**
   * Called once, before `server-exited` is published, when a server that was ready keeps
   * refusing connections. Its owner retires the generation so callers get a fresh server.
   */
  onUnreachable?: (error: OpenCodeServerUnreachableError) => void;
}

/** The server's port stopped accepting connections while its process exit went unobserved. */
export class OpenCodeServerUnreachableError extends Error {
  constructor(serverUrl: string, refusals: number, elapsedMs: number) {
    super(
      `OpenCode server at ${serverUrl} stopped accepting connections ` +
        `(${refusals} refused attempts over ${Math.round(elapsedMs / 1000)} s)`,
    );
    this.name = "OpenCodeServerUnreachableError";
  }
}

const FIRST_RECORD_WATCHDOG_MS = 5_000;
const WATCHDOG_MS = 30_000;
// A stream that delivered records reconnects quickly once; repeated failures without a
// delivered record back off from 1 s to 60 s so a dead port is not polled hot.
const DELIVERED_RECONNECT_MS = 100;
const BASE_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 60_000;
const FAILURE_WARNING_ATTEMPT = 4;
const FAILURE_LOG_INTERVAL = 10;
// A ready server whose port refuses this many consecutive attempts over at least this long
// is treated as gone. Both bounds keep one transient refusal from retiring a healthy server.
export const UNREACHABLE_MIN_REFUSALS = 4;
export const UNREACHABLE_MIN_DURATION_MS = 10_000;

type OpenCodeEventStreamPhase = "first-record" | "stream";
type OpenCodeConnectionOutcome = "ended" | "error" | "watchdog";

interface OpenCodeConnectionResult {
  delivered: boolean;
  phase: OpenCodeEventStreamPhase;
  outcome: OpenCodeConnectionOutcome;
  error?: unknown;
}

const systemTiming: OpenCodeEventConsumerTiming = {
  arm(delayMs, callback) {
    const handle = setTimeout(callback, delayMs);
    return () => clearTimeout(handle);
  },
  wait(delayMs, signal) {
    if (signal.aborted) return Promise.reject(signal.reason);
    return new Promise((resolve, reject) => {
      const handle = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, delayMs);
      const onAbort = () => {
        clearTimeout(handle);
        reject(signal.reason);
      };
      signal.addEventListener("abort", onAbort, { once: true });
    });
  },
};

export class OpenCodeEventConsumer implements OpenCodeEventSource {
  private readonly listeners = new Set<(input: OpenCodeEventSourceInput) => void>();
  private readonly client: OpencodeClient;
  private readonly logger: Pick<Logger, "debug" | "warn">;
  private readonly timing: OpenCodeEventConsumerTiming;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly serverUrl: string;
  private readonly onUnreachable?: (error: OpenCodeServerUnreachableError) => void;
  private refusals = 0;
  private refusedSince: number | null = null;
  private readonly startedAt = Date.now();
  private readonly readyPromise: Promise<void>;
  private resolveReady!: () => void;
  private rejectReady!: (error: Error) => void;
  private connectionAbort = new AbortController();
  private connectionTask: Promise<void>;
  private attempt = 0;
  private phase: OpenCodeEventStreamPhase = "first-record";
  private lastOutcome?: OpenCodeConnectionOutcome;
  private lastError?: string;
  private connected = false;
  private closed = false;

  constructor(options: OpenCodeEventConsumerOptions) {
    this.client =
      options.createClient?.(options.serverUrl) ??
      createOpencodeClient({ baseUrl: options.serverUrl });
    this.logger = options.logger;
    this.timing = options.timing ?? systemTiming;
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.serverUrl = options.serverUrl;
    this.onUnreachable = options.onUnreachable;
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    void this.readyPromise.catch(() => undefined);
    this.connectionTask = this.consume(options.processExit, options.listening);
    void this.connectionTask.catch(() => undefined);
  }

  ready(): Promise<void> {
    return this.readyPromise;
  }

  subscribe(listener: (input: OpenCodeEventSourceInput) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  diagnostics(): OpenCodeEventStreamDiagnostics {
    return {
      attempt: this.attempt,
      phase: this.phase,
      elapsedMs: Date.now() - this.startedAt,
      ...(this.lastOutcome === undefined ? {} : { lastOutcome: this.lastOutcome }),
      ...(this.lastError === undefined ? {} : { lastError: this.lastError }),
    };
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.listeners.clear();
    const error = new Error("OpenCode event source closed");
    this.rejectReady(error);
    this.connectionAbort.abort(error);
    await this.connectionTask.catch(() => undefined);
  }

  private async consume(processExit: Promise<Error>, listening?: Promise<void>): Promise<void> {
    void processExit.then((error) => this.exit(error));
    if (listening) {
      const signal = this.connectionAbort.signal;
      let stopWaiting!: () => void;
      const stopped = new Promise<void>((resolve) => {
        stopWaiting = resolve;
      });
      signal.addEventListener("abort", stopWaiting, { once: true });
      try {
        await Promise.race([listening, stopped]);
      } catch {
        return;
      } finally {
        signal.removeEventListener("abort", stopWaiting);
      }
    }
    let reconnectAttempt = 0;
    while (!this.closed) {
      this.attempt += 1;
      this.phase = "first-record";
      const result = await this.consumeConnection(this.connectionAbort.signal);
      if (this.closed) return;
      this.lastOutcome = result.outcome;
      this.lastError = result.error === undefined ? undefined : errorMessage(result.error);
      reconnectAttempt = result.delivered ? 0 : reconnectAttempt + 1;
      if (this.retireIfUnreachable(result)) return;
      const delayMs = this.reconnectDelayMs(result.delivered, reconnectAttempt);
      this.logConnectionFailure(result, this.attempt, reconnectAttempt, delayMs);
      await this.timing.wait(delayMs, this.connectionAbort.signal).catch(() => undefined);
    }
  }

  /**
   * A server that was ready and now refuses every connection has died without its process
   * exit reaching us. Report it as exited so sessions move to a fresh server instead of
   * retrying a dead port forever.
   */
  private retireIfUnreachable(result: OpenCodeConnectionResult): boolean {
    if (!this.connected || result.delivered || !isConnectionRefused(result.error)) {
      this.refusals = 0;
      this.refusedSince = null;
      return false;
    }
    const now = this.now();
    this.refusals += 1;
    this.refusedSince ??= now;
    const elapsedMs = now - this.refusedSince;
    if (this.refusals < UNREACHABLE_MIN_REFUSALS || elapsedMs < UNREACHABLE_MIN_DURATION_MS) {
      return false;
    }
    const error = new OpenCodeServerUnreachableError(this.serverUrl, this.refusals, elapsedMs);
    this.logger.warn(
      { serverUrl: this.serverUrl, refusals: this.refusals, elapsedMs, attempt: this.attempt },
      "OpenCode server stopped accepting connections; retiring its generation",
    );
    try {
      this.onUnreachable?.(error);
    } catch {
      // Retirement is best effort; sessions still need the terminal below.
    }
    this.exit(error);
    return true;
  }

  private reconnectDelayMs(delivered: boolean, consecutiveFailures: number): number {
    if (delivered) return DELIVERED_RECONNECT_MS;
    const ceiling = Math.min(
      BASE_BACKOFF_MS * 2 ** Math.max(0, consecutiveFailures - 1),
      MAX_BACKOFF_MS,
    );
    // Equal jitter keeps at least half the delay so consumers do not retry in step.
    return Math.round(ceiling * (0.5 + 0.5 * this.random()));
  }

  private async consumeConnection(signal: AbortSignal): Promise<OpenCodeConnectionResult> {
    const requestAbort = new AbortController();
    const attemptToken = { active: true };
    let resolveAbandoned!: (result: OpenCodeConnectionResult) => void;
    const abandoned = new Promise<OpenCodeConnectionResult>((resolve) => {
      resolveAbandoned = resolve;
    });
    const abortRequest = () => {
      attemptToken.active = false;
      resolveAbandoned({ delivered, phase, outcome: "ended" });
      requestAbort.abort(signal.reason);
    };
    signal.addEventListener("abort", abortRequest, { once: true });
    let cancelWatchdog: () => void = () => undefined;
    let delivered = false;
    let phase: OpenCodeEventStreamPhase = "first-record";
    let sseError: unknown;
    const armWatchdog = () => {
      cancelWatchdog();
      cancelWatchdog = this.timing.arm(
        this.connected ? WATCHDOG_MS : FIRST_RECORD_WATCHDOG_MS,
        () => {
          const error = new Error(`OpenCode event stream ${phase} watchdog expired`);
          // Abandon a stalled request even when fetch ignores abort, for example during OpenCode startup.
          attemptToken.active = false;
          resolveAbandoned({ delivered, phase, outcome: "watchdog", error });
          requestAbort.abort(error);
        },
      );
    };
    const consumeStream = async (): Promise<OpenCodeConnectionResult> => {
      try {
        const result = await this.client.global.event({
          signal: requestAbort.signal,
          sseMaxRetryAttempts: 0,
          onSseError: (error) => {
            sseError = error;
          },
        });
        for await (const event of result.stream) {
          // Ignore late records from abandoned requests, for example a delayed server.connected event.
          if (this.closed || !attemptToken.active) {
            return { delivered, phase, outcome: "ended" };
          }
          delivered = true;
          phase = "stream";
          this.phase = phase;
          if (!this.connected && event.payload.type === "server.connected") {
            this.connected = true;
            this.resolveReady();
            armWatchdog();
            continue;
          }
          armWatchdog();
          this.logPluginFailure(event);
          this.publish(event);
        }
        let outcome: OpenCodeConnectionOutcome = "ended";
        if (sseError !== undefined) outcome = "error";
        return {
          delivered,
          phase,
          outcome,
          ...(sseError === undefined ? {} : { error: sseError }),
        };
      } catch (error) {
        return {
          delivered,
          phase,
          outcome: "error",
          error,
        };
      }
    };
    armWatchdog();
    try {
      return await Promise.race([consumeStream(), abandoned]);
    } finally {
      attemptToken.active = false;
      cancelWatchdog();
      signal.removeEventListener("abort", abortRequest);
      requestAbort.abort();
    }
  }

  private logPluginFailure(event: GlobalEvent): void {
    if (event.payload.type !== "session.error") return;
    const error = event.payload.properties.error;
    if (!containsPluginError(error)) return;
    this.logger.warn(
      {
        directory: event.directory,
        sessionId: event.payload.properties.sessionID,
        error,
      },
      "OpenCode plugin failed",
    );
  }

  private logConnectionFailure(
    result: OpenCodeConnectionResult,
    attempt: number,
    consecutiveFailures: number,
    retryDelayMs: number,
  ): void {
    // Log the first failures, then every Nth, so a dead port cannot flood the log.
    if (
      consecutiveFailures > FAILURE_WARNING_ATTEMPT &&
      consecutiveFailures % FAILURE_LOG_INTERVAL !== 0
    ) {
      return;
    }
    const elapsedMs = Date.now() - this.startedAt;
    const details = {
      ...(result.error === undefined ? {} : { err: result.error }),
      phase: result.phase,
      outcome: result.outcome,
      attempt,
      consecutiveFailures,
      elapsedMs,
      retryDelayMs,
      everReady: this.connected,
    };
    const log =
      result.outcome === "watchdog" ||
      this.connected ||
      consecutiveFailures >= FAILURE_WARNING_ATTEMPT
        ? this.logger.warn.bind(this.logger)
        : this.logger.debug.bind(this.logger);
    log(details, "OpenCode event stream connection failed; retrying");
  }

  private exit(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    this.connectionAbort.abort(error);
    if (!this.connected) this.rejectReady(error);
    this.publish({ type: "server-exited", error });
    this.listeners.clear();
  }

  private publish(input: OpenCodeEventSourceInput): void {
    for (const listener of this.listeners) {
      try {
        listener(input);
      } catch {
        // A session callback cannot tear down the generation-owned transport.
      }
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Walks `cause` and `errors` because fetch reports a refused socket as `TypeError: fetch failed`. */
export function isConnectionRefused(error: unknown, depth = 0): boolean {
  if (depth > 4 || typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; cause?: unknown; errors?: unknown };
  if (candidate.code === "ECONNREFUSED") return true;
  if (isConnectionRefused(candidate.cause, depth + 1)) return true;
  return (
    Array.isArray(candidate.errors) &&
    candidate.errors.some((entry) => isConnectionRefused(entry, depth + 1))
  );
}

function containsPluginError(error: unknown): boolean {
  try {
    return JSON.stringify(error).toLowerCase().includes("plugin");
  } catch {
    return false;
  }
}

export type OpenCodeEventConsumerFactory = (
  options: Pick<
    OpenCodeEventConsumerOptions,
    "serverUrl" | "processExit" | "logger" | "listening" | "onUnreachable"
  >,
) => OpenCodeEventConsumer;
