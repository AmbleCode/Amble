// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { Logger } from "pino";
import { z } from "zod";

import { startCodexProcessCleanup, type CodexProcessCleanup } from "./process-cleanup.js";
import { terminateWithTreeKill } from "../../../../utils/tree-kill.js";

import { ProviderLineReader, ProviderStreamLimitError } from "../jsonl-frame-decoder.js";

// A measured long-thread resume was 19.75 MB; preserve the existing 32 MiB fixture
// with 4x margin for longer threads. This is provider stdout, not the client protocol.
export const CODEX_PROVIDER_LINE_BYTES = 128 * 1024 * 1024;
export const CODEX_MCP_STARTUP_STATUS_METHOD = "mcpServer/startupStatus/updated";

const DEFAULT_TIMEOUT_MS = 14 * 24 * 60 * 60 * 1000;
// Setup reads must not hold a session start for the full request lifetime.
const SETUP_READ_TIMEOUT_MS = 30_000;
const SETUP_READ_METHODS = new Set([
  "initialize",
  "config/read",
  "collaborationMode/list",
  "skills/list",
  "model/list",
  "thread/loaded/list",
]);
const APP_SERVER_GRACEFUL_SHUTDOWN_TIMEOUT_MS = 2_000;
const APP_SERVER_FORCE_SHUTDOWN_TIMEOUT_MS = 1_000;
// How long a startup stdin error waits for the exiting child to report why.
const APP_SERVER_STARTUP_EXIT_GRACE_MS = 500;
const STDERR_BUFFER_LIMIT = 8192;

interface JsonRpcRequest {
  id: number;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse {
  id: number;
  result?: unknown;
  error?: { message?: string; code?: string | number; data?: unknown };
}

interface JsonRpcNotification {
  method: string;
  params?: unknown;
}

interface PendingRequest {
  method: string;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  startedAt: number;
}

/** A response past the provider line cap. Only its request fails; the session stays up. */
export class CodexAppServerResponseTooLargeError extends Error {
  constructor(
    readonly method: string,
    readonly limitBytes: number,
  ) {
    super(`Codex app-server response to ${method} exceeds ${limitBytes} bytes`);
    this.name = "CodexAppServerResponseTooLargeError";
  }
}

// Codex serializes a response with `id` first, so its head names the request.
const OVERSIZED_RESPONSE_HEAD = /^\{"id":(\d+),"result":/;

export class CodexAppServerRpcError extends Error {
  constructor(
    message: string,
    readonly code: string | number | undefined,
    readonly data: unknown,
  ) {
    super(message);
    this.name = "CodexAppServerRpcError";
  }
}

interface CodexAppServerExitDetails {
  exitCode: number | null;
  exitSignal: NodeJS.Signals | null;
  stderr: string;
}

export class CodexAppServerExitError extends Error {
  readonly reason: "sqlite_state_initialization" | "other";
  readonly exitCode: number | null;
  readonly exitSignal: NodeJS.Signals | null;
  readonly stderr: string;

  constructor(details: CodexAppServerExitDetails) {
    const message =
      details.exitCode === 0 && !details.exitSignal
        ? "Codex app-server exited"
        : `Codex app-server exited with code ${details.exitCode ?? "null"} and signal ${details.exitSignal ?? "null"}`;
    super(`${message}\n${details.stderr}`.trim());
    this.name = "CodexAppServerExitError";
    this.exitCode = details.exitCode;
    this.exitSignal = details.exitSignal;
    this.stderr = details.stderr;
    // Codex reports this pre-initialize failure only on stderr, not as a
    // JSON-RPC error. Classify it here so callers branch on a typed reason.
    this.reason =
      details.exitCode === 1 &&
      !details.exitSignal &&
      details.stderr.includes("failed to initialize sqlite state runtime")
        ? "sqlite_state_initialization"
        : "other";
  }
}

type RequestHandler = (params: unknown, requestId: number) => unknown;
type NotificationHandler = (method: string, params: unknown) => void;
type UnexpectedTerminationHandler = (error: Error) => void;

export interface CodexThreadForkParams {
  threadId: string;
  beforeTurnId?: string | null;
  path?: string | null;
  model?: string | null;
  modelProvider?: string | null;
  serviceTier?: string | null;
  cwd?: string | null;
  runtimeWorkspaceRoots?: string[] | null;
  approvalPolicy?: unknown;
  approvalsReviewer?: unknown;
  sandbox?: unknown;
  permissions?: string | null;
  config?: Record<string, unknown> | null;
  baseInstructions?: string | null;
  developerInstructions?: string | null;
  ephemeral?: boolean;
  threadSource?: unknown;
  excludeTurns?: boolean;
  persistExtendedHistory?: boolean;
}

const CodexThreadForkResponseSchema = z
  .object({
    thread: z
      .object({
        id: z.string(),
        sessionId: z.string().optional(),
        forkedFromId: z.string().nullable().optional(),
        turns: z.array(z.unknown()).optional(),
      })
      .passthrough(),
    model: z.string(),
    modelProvider: z.string(),
    serviceTier: z.string().nullable(),
    cwd: z.string(),
    runtimeWorkspaceRoots: z.array(z.string()).optional().default([]),
    instructionSources: z.array(z.string()).optional().default([]),
    approvalPolicy: z.unknown(),
    approvalsReviewer: z.unknown(),
    sandbox: z.unknown(),
    activePermissionProfile: z.unknown().optional(),
    reasoningEffort: z.string().nullable().optional(),
  })
  .passthrough();

export type CodexThreadForkResponse = z.infer<typeof CodexThreadForkResponseSchema>;

export function parseCodexThreadForkResponse(response: unknown): CodexThreadForkResponse {
  return CodexThreadForkResponseSchema.parse(response);
}

export interface CodexThreadRollbackParams {
  threadId: string;
  numTurns: number;
}

const CodexThreadRollbackResponseSchema = z
  .object({
    thread: z
      .object({
        id: z.string(),
        sessionId: z.string().optional(),
        forkedFromId: z.string().nullable().optional(),
        turns: z.array(z.unknown()).optional(),
      })
      .passthrough(),
  })
  .passthrough();

export type CodexThreadRollbackResponse = z.infer<typeof CodexThreadRollbackResponseSchema>;

export function parseCodexThreadRollbackResponse(response: unknown): CodexThreadRollbackResponse {
  return CodexThreadRollbackResponseSchema.parse(response);
}

export interface CodexAppServerTraceContext {
  agentId?: string;
  sessionId?: string;
  turnId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function isJsonRpcResponse(msg: unknown): msg is JsonRpcResponse {
  if (!isRecord(msg)) return false;
  return typeof msg.id === "number";
}

function isJsonRpcRequest(msg: unknown): msg is JsonRpcRequest {
  if (!isRecord(msg)) return false;
  return typeof msg.id === "number" && typeof msg.method === "string";
}

function isJsonRpcNotification(msg: unknown): msg is JsonRpcNotification {
  if (!isRecord(msg)) return false;
  return typeof msg.method === "string" && msg.id === undefined;
}

function readProviderSessionId(params: unknown): string | undefined {
  if (!isRecord(params)) {
    return undefined;
  }
  return typeof params.threadId === "string" ? params.threadId : undefined;
}

function readProviderTurnId(params: unknown): string | undefined {
  if (!isRecord(params)) {
    return undefined;
  }
  if (typeof params.turnId === "string") {
    return params.turnId;
  }
  const turn = params.turn;
  return isRecord(turn) && typeof turn.id === "string" ? turn.id : undefined;
}

export class CodexAppServerClient {
  private readonly stdoutLineReader: { close(): void };
  private activeProviderRequests = 0;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly requestHandlers = new Map<string, RequestHandler>();
  private notificationHandler: NotificationHandler | null = null;
  private unexpectedTerminationHandler: UnexpectedTerminationHandler | null = null;
  private nextId = 1;
  private disposed = false;
  private exited = false;
  private stderrBuffer = "";
  private cleanup: CodexProcessCleanup | null = null;
  private closing: Promise<void> | null = null;
  private recoveryCleanup = false;
  private setupDiagnostic: ((error: unknown) => unknown) | null = null;

  private readonly ownsProcessGroup: boolean;

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly logger: Logger,
    private readonly getTraceContext: () => CodexAppServerTraceContext = () => ({}),
    options: { ownsProcessGroup?: boolean } = {},
  ) {
    this.ownsProcessGroup = options.ownsProcessGroup ?? false;
    // Split only on LF: U+2028/U+2029 are valid raw characters inside Codex JSON.
    const reader = new ProviderLineReader(
      CODEX_PROVIDER_LINE_BYTES,
      (line) => {
        const diagnostic = this.setupDiagnostic;
        void this.handleLine(line).catch((error) => {
          this.logger.warn(
            { error: this.errorDiagnostic(error, diagnostic) },
            "Failed to handle Codex app-server stdout line",
          );
        });
      },
      (error) => this.handleStreamLimit(error),
    );
    const onData = (chunk: Buffer | string) => reader.write(chunk);
    child.stdout.on("data", onData);
    this.stdoutLineReader = {
      close: () => {
        reader.close();
        child.stdout.off("data", onData);
      },
    };

    child.stdout.on("error", (error) => void this.failTransport(error));

    child.stderr.on("data", (chunk) => {
      this.stderrBuffer += chunk.toString();
      if (this.stderrBuffer.length > STDERR_BUFFER_LIMIT) {
        this.stderrBuffer = this.stderrBuffer.slice(-STDERR_BUFFER_LIMIT);
      }
    });

    child.on("error", (err) => {
      this.logger.error({ err: this.errorDiagnostic(err) }, "Codex app-server child process error");
      this.handleUnexpectedTermination(err);
    });

    const isInitializing = () =>
      Array.from(this.pending.values()).some((request) => request.method === "initialize");
    child.stdin.on("error", (error) => {
      // A redacted startup has no exit report worth waiting for, so it fails at once.
      if (this.setupDiagnostic || !isInitializing()) {
        void this.failTransport(error);
        return;
      }
      // During startup, close owns the final stderr and exit reason. A child that
      // closes stdin and stays alive is stopped after a short grace.
      setTimeout(() => {
        if (isInitializing()) void this.failTransport(error);
      }, APP_SERVER_STARTUP_EXIT_GRACE_MS);
    });

    const reportExit = (code: number | null, signal: NodeJS.Signals | null) => {
      this.handleUnexpectedTermination(
        new CodexAppServerExitError({
          exitCode: code,
          exitSignal: signal,
          stderr: this.stderrBuffer,
        }),
      );
    };
    child.on("exit", (code, signal) => {
      this.exited = true;
      // Startup retries need complete diagnostics. Node drains the child's
      // stdio before close, but exit can precede the final stderr data.
      if (!isInitializing()) reportExit(code, signal);
    });
    child.on("close", reportExit);
  }

  setUnexpectedTerminationHandler(handler: UnexpectedTerminationHandler): void {
    this.unexpectedTerminationHandler = handler;
  }

  setNotificationHandler(handler: NotificationHandler): void {
    this.notificationHandler = handler;
  }

  setSetupDiagnostic(diagnostic: ((error: unknown) => unknown) | null): void {
    this.setupDiagnostic = diagnostic;
  }

  private errorDiagnostic(error: unknown, diagnostic = this.setupDiagnostic): unknown {
    return diagnostic ? diagnostic(error) : error;
  }

  setRecoveryCleanup(enabled: boolean): void {
    this.recoveryCleanup = enabled;
  }

  setRequestHandler(method: string, handler: RequestHandler): void {
    this.requestHandlers.set(method, handler);
  }

  hasPendingRequests(): boolean {
    return this.pending.size > 0 || this.activeProviderRequests > 0;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  request(
    method: string,
    params?: unknown,
    timeoutMs = SETUP_READ_METHODS.has(method) ? SETUP_READ_TIMEOUT_MS : DEFAULT_TIMEOUT_MS,
    writeRequest?: (write: () => void) => void,
  ): Promise<unknown> {
    if (this.disposed) {
      return Promise.reject(new Error("Codex app-server client is closed"));
    }
    const id = this.nextId++;
    const payload: JsonRpcRequest = { id, method, params };
    const serialized = JSON.stringify(payload);
    const startedAt = performance.now();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.logRequestTiming(method, startedAt, "timeout");
        reject(new Error(`Codex app-server request timed out for ${method}`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer, startedAt });
      try {
        const write = () => {
          // false means queued under backpressure, not a failed/no-write request.
          this.child.stdin.write(`${serialized}\n`);
        };
        if (writeRequest) writeRequest(write);
        else write();
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  async forkThread(params: CodexThreadForkParams): Promise<CodexThreadForkResponse> {
    return parseCodexThreadForkResponse(await this.request("thread/fork", params));
  }

  async rollbackThread(params: CodexThreadRollbackParams): Promise<CodexThreadRollbackResponse> {
    return parseCodexThreadRollbackResponse(await this.request("thread/rollback", params));
  }

  notify(method: string, params?: unknown): void {
    if (this.disposed) {
      return;
    }
    const payload: JsonRpcNotification = { method, params };
    this.child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  dispose(options?: { boundedRecovery?: boolean }): Promise<void> {
    const bounded = options?.boundedRecovery ?? this.recoveryCleanup;
    if (this.cleanup) return bounded ? this.cleanup.wait() : this.cleanup.confirmed();
    if (this.closing) return this.closing;
    this.disposed = true;
    this.unexpectedTerminationHandler = null;
    this.stdoutLineReader.close();
    this.rejectPending(new Error("Codex app-server client is closed"));
    try {
      this.child.stdin.end();
    } catch {
      // ignore
    }
    if (bounded) {
      this.cleanup = startCodexProcessCleanup(this.child, () => {
        this.logger.warn(
          { timeoutMs: APP_SERVER_GRACEFUL_SHUTDOWN_TIMEOUT_MS },
          "Codex app-server did not exit after SIGTERM; sending SIGKILL",
        );
      });
      return this.cleanup.wait();
    }
    // Ordinary history, catalog, archive and utility callers retain their
    // established awaited cleanup contract. Only recovery with an explicit
    // retaining owner may detach a bounded observation from actual closure.
    this.closing = this.stopChild().catch((error) => {
      this.closing = null;
      throw error;
    });
    return this.closing;
  }

  /** Used only by a retaining factory/host startup owner, never metadata callers. */
  async disposeStartupConfirmed(): Promise<void> {
    try {
      // Preserve the captured admission/recovery mode when selecting cleanup;
      // this callback independently awaits confirmation below after a timeout.
      await this.dispose();
      return;
    } catch {
      // An ordinary cleanup failure is not proof of exit. Keep this exact child
      // until the retained dispatches settle and actual exit is observed.
      this.cleanup ??= startCodexProcessCleanup(this.child, () => {
        this.logger.warn(
          { timeoutMs: APP_SERVER_GRACEFUL_SHUTDOWN_TIMEOUT_MS },
          "Codex app-server did not exit after SIGTERM; sending SIGKILL",
        );
      });
      await this.cleanup.confirmed();
    }
  }

  private async stopChild(): Promise<void> {
    if (this.exited && !this.ownsProcessGroup) return;
    const result = await terminateWithTreeKill(this.child, {
      gracefulTimeoutMs: APP_SERVER_GRACEFUL_SHUTDOWN_TIMEOUT_MS,
      forceTimeoutMs: APP_SERVER_FORCE_SHUTDOWN_TIMEOUT_MS,
      ownsProcessGroup: this.ownsProcessGroup,
      onForceSignal: () => {
        this.logger.warn(
          { timeoutMs: APP_SERVER_GRACEFUL_SHUTDOWN_TIMEOUT_MS },
          "Codex app-server did not exit after SIGTERM; sending SIGKILL",
        );
      },
    });
    if (result === "kill-timeout") {
      throw new Error("Codex app-server did not report exit after SIGKILL");
    }
  }

  private async failTransport(error: Error): Promise<void> {
    if (this.disposed) return;
    const diagnostic = this.setupDiagnostic;
    this.logger.error(
      { err: this.errorDiagnostic(error, diagnostic), ...this.getTraceContext() },
      "Codex app-server transport failed; stopping provider process",
    );
    this.handleUnexpectedTermination(error);
    try {
      await this.dispose();
    } catch (cleanupError) {
      this.logger.warn(
        { err: this.errorDiagnostic(cleanupError, diagnostic) },
        "Failed to stop Codex app-server after transport failure",
      );
    }
  }

  private handleStreamLimit(failure: ProviderStreamLimitError): void {
    const responseId = OVERSIZED_RESPONSE_HEAD.exec(failure.lineHead)?.[1];
    const pending = responseId === undefined ? undefined : this.pending.get(Number(responseId));
    if (pending) {
      clearTimeout(pending.timer);
      this.pending.delete(Number(responseId));
      this.logger.warn(
        { method: pending.method, limitBytes: failure.limitBytes },
        "Codex app-server response exceeded the line cap",
      );
      pending.reject(new CodexAppServerResponseTooLargeError(pending.method, failure.limitBytes));
      return;
    }
    // A lost notification or server request cannot be replayed. Fail the session,
    // including live turns with no pending RPC, rather than dropping a stream unit.
    this.terminateAfterStreamFailure(failure);
  }

  private terminateAfterStreamFailure(failure: Error): void {
    if (this.disposed) return;
    this.handleUnexpectedTermination(failure);
    void this.dispose().catch((err) => {
      this.logger.warn({ err }, "Failed to terminate Codex app-server after stream failure");
    });
  }

  private handleUnexpectedTermination(error: Error): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stdoutLineReader.close();
    this.rejectPending(error);
    const handler = this.unexpectedTerminationHandler;
    this.unexpectedTerminationHandler = null;
    if (!handler) {
      return;
    }
    try {
      handler(error);
    } catch (handlerError) {
      this.logger.warn(
        { err: this.errorDiagnostic(handlerError) },
        "Codex app-server termination handler threw",
      );
    }
  }

  private rejectPending(error: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  private writeJsonRpcResponse(response: JsonRpcResponse, diagnostic = this.setupDiagnostic): void {
    if (this.disposed || this.child.stdin.destroyed || !this.child.stdin.writable) {
      return;
    }
    try {
      this.child.stdin.write(`${JSON.stringify(response)}\n`);
    } catch (error) {
      this.logger.debug(
        { error: this.errorDiagnostic(error, diagnostic) },
        "Failed to write Codex app-server JSON-RPC response",
      );
    }
  }

  private async handleLine(line: string): Promise<void> {
    const diagnostic = this.setupDiagnostic;
    if (!line.trim()) return;
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      // JSON.parse errors can include source content too. Log size only, never the payload.
      this.logger.warn(
        { lineBytes: Buffer.byteLength(line) },
        "Ignoring non-JSON Codex app-server stdout line",
      );
      return;
    }

    if (!isRecord(raw)) {
      this.logger.warn({ lineBytes: Buffer.byteLength(line) }, "Parsed JSON is not an object");
      return;
    }

    if (isJsonRpcResponse(raw)) {
      const id = raw.id;
      if (raw.result !== undefined || raw.error) {
        const pending = this.pending.get(id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(id);
        this.logRequestTiming(pending.method, pending.startedAt, raw.error ? "error" : "success");
        if (raw.error) {
          pending.reject(
            new CodexAppServerRpcError(
              raw.error.message ?? "Unknown error",
              raw.error.code,
              raw.error.data,
            ),
          );
        } else {
          pending.resolve(raw.result);
        }
        return;
      }

      if (isJsonRpcRequest(raw)) {
        const request = raw;
        this.traceRawEvent(request);
        const handler = this.requestHandlers.get(request.method);
        try {
          this.activeProviderRequests++;
          const result = handler ? await handler(request.params, request.id) : {};
          this.writeJsonRpcResponse({ id: request.id, result }, diagnostic);
        } catch (error) {
          this.writeJsonRpcResponse(
            {
              id: request.id,
              error: { message: error instanceof Error ? error.message : String(error) },
            },
            diagnostic,
          );
        } finally {
          this.activeProviderRequests--;
        }
        return;
      }
    }

    if (isJsonRpcNotification(raw)) {
      // Startup errors can include credentials and remote response bodies.
      // The session logs a safe summary for this method.
      if (raw.method !== CODEX_MCP_STARTUP_STATUS_METHOD) {
        this.traceRawEvent(raw);
      }
      this.notificationHandler?.(raw.method, raw.params);
    }
  }

  private logRequestTiming(method: string, startedAt: number, outcome: string): void {
    if (!this.logger.isLevelEnabled("debug")) return;
    this.logger.debug(
      {
        ...this.getTraceContext(),
        method,
        durationMs: Math.round(performance.now() - startedAt),
        outcome,
      },
      "provider.codex.rpc_timing",
    );
  }

  private traceRawEvent(raw: JsonRpcRequest | JsonRpcNotification): void {
    const traceContext = this.getTraceContext();
    this.logger.trace(
      {
        provider: "codex",
        agentId: traceContext.agentId,
        sessionId: traceContext.sessionId ?? readProviderSessionId(raw.params),
        turnId: traceContext.turnId ?? readProviderTurnId(raw.params),
        method: raw.method,
        params: raw.params,
        rawEvent: raw,
      },
      "provider.codex.raw_event",
    );
  }
}
