import { randomUUID } from "node:crypto";
import { HttpAgent } from "@ag-ui/client";
import type {
  ProviderConnection,
  ProviderContent,
  ProviderEvent,
  ProviderInput,
  ProviderPermissionRequest,
  ProviderPermissionResponse,
  ProviderTimelineItem,
} from "@getpaseo/plugin/server/provider";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { AG_UI_DIAGNOSTIC_CODES, AgUiError, type AgUiDiagnosticCode } from "./errors.js";
import {
  DEFAULT_RUN_BOUNDS,
  RunProcessor,
  cleanRemoteText,
  type AgUiMessage,
  type OpenInterrupt,
  type RunBounds,
} from "./run-processor.js";

export interface AgUiRunLimits {
  /** No event for this long aborts the run. */
  idleTimeoutMs: number;
  /** One run, including a resume run, may not take longer. */
  runTimeoutMs: number;
  /** History kept and re-sent each run, serialized characters. */
  maxHistoryChars: number;
}

export const DEFAULT_RUN_LIMITS: AgUiRunLimits = {
  idleTimeoutMs: 120_000,
  runTimeoutMs: 30 * 60_000,
  maxHistoryChars: 400 * 1024,
};

export interface AgUiConnectionOptions {
  providerId: string;
  label: string;
  frameworkLabel?: string;
  /** The guarded fetch bound to the confirmed endpoint. */
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  url: string;
  limits?: Partial<AgUiRunLimits>;
  bounds?: Partial<RunBounds>;
  /** Test hook: replaces the HttpAgent so fake streams need no network. */
  createAgent?: (input: { url: string; fetch: AgUiConnectionOptions["fetch"] }) => RunSource;
}

export interface RunSource {
  run(input: unknown): {
    subscribe(observer: {
      next(event: unknown): void;
      error(error: unknown): void;
      complete(): void;
    }): { unsubscribe(): void };
  };
  abort(): void;
}

const CAPABILITIES = ["prompt.message", "permission", "session.persistence"] as const;
const MODE_ID = "default";
const MODEL_ID = "agent";
const MAX_SYSTEM = 16_000;

interface PendingInterrupt extends OpenInterrupt {
  answer?: { status: "resolved" | "cancelled"; payload: JsonValue };
}

interface Session {
  id: string;
  cwd: string;
  systemPrompt?: string;
  messages: AgUiMessage[];
  state: unknown;
  turnId: string | null;
  abort: (() => void) | null;
  interrupts: Map<string, PendingInterrupt>;
  closed: boolean;
}

function contentText(content: ProviderContent[]): string {
  return content
    .map((part) => {
      switch (part.type) {
        case "text":
          return part.text;
        case "image":
          return `[image attached: ${part.mimeType}]`;
        case "uploaded_file":
          return `[file attached: ${part.fileName}, ${part.mimeType}]`;
        default:
          return "text" in part && typeof part.text === "string"
            ? part.text
            : `[attachment: ${part.type}]`;
      }
    })
    .filter(Boolean)
    .join("\n\n");
}

function size(messages: AgUiMessage[]): number {
  return JSON.stringify(messages).length;
}

/** Drop the oldest whole exchanges (each starts at a user message) until under the cap. */
export function trimHistory(messages: AgUiMessage[], max: number): AgUiMessage[] {
  const out = [...messages];
  while (out.length > 1 && size(out) > max) {
    const next = out.findIndex((message, index) => index > 0 && message.role === "user");
    if (next === -1) break;
    out.splice(0, next);
  }
  return out;
}

function safePersistedMessages(data: unknown, max: number): AgUiMessage[] {
  const raw = (data as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(raw)) return [];
  const messages: AgUiMessage[] = [];
  for (const entry of raw.slice(-2000)) {
    const item = entry as Record<string, unknown> | null;
    if (!item || typeof item.id !== "string" || typeof item.role !== "string") continue;
    if ((item.role === "user" || item.role === "system") && typeof item.content === "string") {
      messages.push({ id: item.id, role: item.role, content: item.content });
    } else if (item.role === "assistant") {
      messages.push(item as unknown as AgUiMessage);
    } else if (
      item.role === "tool" &&
      typeof item.toolCallId === "string" &&
      typeof item.content === "string"
    ) {
      messages.push({
        id: item.id,
        role: "tool",
        toolCallId: item.toolCallId,
        content: item.content,
      });
    }
  }
  return trimHistory(messages, max);
}

/**
 * A plugin-provider connection that drives one AG-UI endpoint. It owns every timer, abort
 * controller and subscription it creates and releases them on interrupt and close.
 */
export function createAgUiConnection(options: AgUiConnectionOptions): ProviderConnection {
  const limits = { ...DEFAULT_RUN_LIMITS, ...options.limits };
  const bounds = { ...DEFAULT_RUN_BOUNDS, ...options.bounds };
  const listeners = new Set<(event: ProviderEvent) => void>();
  const sessions = new Map<string, Session>();

  const emit = (event: ProviderEvent) => {
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch {
        // A failing listener must not stop the run.
      }
    }
  };
  const timeline = (session: Session, item: ProviderTimelineItem) =>
    emit({ type: "timeline.item", sessionId: session.id, item });
  const persistence = (session: Session) => ({
    version: 1,
    data: {
      messages: session.messages as unknown as JsonValue,
      state: (session.state ?? null) as JsonValue,
    },
  });

  const createSource = (): RunSource => {
    if (options.createAgent) return options.createAgent({ url: options.url, fetch: options.fetch });
    const agent = new HttpAgent({ url: options.url, fetch: options.fetch });
    return {
      run: (input) => agent.run(input as never) as ReturnType<RunSource["run"]>,
      abort: () => agent.abortController.abort(),
    };
  };

  function failTurn(session: Session, code: AgUiDiagnosticCode, message?: string) {
    const turnId = session.turnId;
    session.turnId = null;
    session.abort = null;
    for (const id of session.interrupts.keys()) {
      emit({ type: "session.permission_resolved", sessionId: session.id, permissionId: id });
    }
    session.interrupts.clear();
    if (message) timeline(session, { type: "error", id: `error-${randomUUID()}`, message });
    if (turnId) {
      emit({
        type: "session.turn",
        sessionId: session.id,
        turnId,
        state: "failed",
        error: { message: message ?? code, code },
      });
    }
  }

  function startRun(session: Session, resume?: Array<Record<string, unknown>>): void {
    const turnId = session.turnId;
    if (!turnId) return;
    const source = createSource();
    const processor = new RunProcessor(
      (item) => timeline(session, item),
      bounds,
      session.state,
      randomUUID,
    );
    const system: AgUiMessage[] = session.systemPrompt
      ? [{ id: "system", role: "system", content: session.systemPrompt }]
      : [];
    const input = {
      threadId: session.id,
      runId: randomUUID(),
      ...(processor.stateKnown && session.state !== undefined && session.state !== null
        ? { state: session.state }
        : {}),
      messages: [...system, ...session.messages],
      // Amble offers no tools to the remote agent in this slice (ADR-0181).
      tools: [],
      context: [],
      forwardedProps: {},
      ...(resume ? { resume } : {}),
    };
    let finished = false;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let total: ReturnType<typeof setTimeout> | undefined;
    let subscription: { unsubscribe(): void } | undefined;
    const cleanup = () => {
      finished = true;
      if (idle) clearTimeout(idle);
      if (total) clearTimeout(total);
      subscription?.unsubscribe();
      if (session.abort === stop) session.abort = null;
    };
    const finishWith = (apply: () => void) => {
      if (finished) return;
      cleanup();
      apply();
    };
    const stop = () => {
      if (finished) return;
      cleanup();
      source.abort();
    };
    session.abort = stop;
    const armIdle = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => {
        finishWith(() => {
          source.abort();
          processor.finalize();
          failTurn(session, AG_UI_DIAGNOSTIC_CODES.TIMEOUT, "The agent stopped responding.");
        });
      }, limits.idleTimeoutMs);
      idle.unref?.();
    };
    total = setTimeout(() => {
      finishWith(() => {
        source.abort();
        processor.finalize();
        failTurn(session, AG_UI_DIAGNOSTIC_CODES.TIMEOUT, "The agent run took too long.");
      });
    }, limits.runTimeoutMs);
    total.unref?.();
    armIdle();

    const settle = (outcome: ReturnType<RunProcessor["handle"]>) => {
      if (outcome.type === "running") return;
      finishWith(() => {
        if (outcome.type !== "failed") source.abort();
        session.messages = trimHistory(
          [...session.messages, ...processor.history()],
          limits.maxHistoryChars,
        );
        session.state = processor.stateKnown ? processor.state : undefined;
        emit({
          type: "session.persistence",
          sessionId: session.id,
          persistence: persistence(session),
        });
        if (outcome.type === "failed") {
          failTurn(
            session,
            outcome.code,
            outcome.message ? `The agent reported an error: ${outcome.message}` : undefined,
          );
          return;
        }
        if (outcome.type === "interrupted") {
          for (const interrupt of outcome.interrupts) {
            session.interrupts.set(interrupt.id, { ...interrupt });
            emit({
              type: "session.permission",
              sessionId: session.id,
              request: permissionRequest(interrupt),
            });
          }
          return;
        }
        session.turnId = null;
        emit({ type: "session.turn", sessionId: session.id, turnId, state: "completed" });
      });
    };

    try {
      subscription = source.run(input).subscribe({
        next: (event) => {
          if (finished) return;
          armIdle();
          settle(processor.handle(event));
        },
        error: (error) => {
          if (finished) return;
          processor.finalize();
          const code =
            error instanceof AgUiError ? error.code : AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR;
          settle({ type: "failed", code });
        },
        complete: () => {
          if (finished) return;
          // The stream ended without RUN_FINISHED: the run is not known to be complete.
          processor.finalize();
          settle({ type: "failed", code: AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR });
        },
      });
      if (finished) subscription.unsubscribe();
    } catch {
      processor.finalize();
      settle({ type: "failed", code: AG_UI_DIAGNOSTIC_CODES.UNREACHABLE });
    }
  }

  function permissionRequest(interrupt: OpenInterrupt): ProviderPermissionRequest {
    const text = interrupt.message ?? interrupt.reason;
    return {
      id: interrupt.id,
      name: interrupt.toolCallId ? "remote_agent_tool" : "remote_agent_question",
      kind: interrupt.toolCallId ? "tool" : "other",
      title: cleanRemoteText(text, 200) || "The remote agent needs input",
      description:
        "Answering tells the remote agent yes or no. It grants nothing inside Amble, and Amble cannot limit what the agent does.",
      metadata: { remote: true, reason: interrupt.reason },
    };
  }

  function answer(session: Session, id: string, response: ProviderPermissionResponse): void {
    const interrupt = session.interrupts.get(id);
    if (!interrupt || interrupt.answer) return;
    interrupt.answer =
      response.behavior === "allow"
        ? { status: "resolved", payload: { approved: true } }
        : response.interrupt
          ? { status: "cancelled", payload: null }
          : {
              status: "resolved",
              payload: {
                approved: false,
                ...(response.message ? { message: response.message } : {}),
              },
            };
    emit({ type: "session.permission_resolved", sessionId: session.id, permissionId: id });
    const open = [...session.interrupts.values()];
    if (open.some((entry) => !entry.answer)) return;
    const resume = open.map((entry) => ({
      interruptId: entry.id,
      status: entry.answer!.status,
      payload: entry.answer!.payload,
    }));
    session.interrupts.clear();
    startRun(session, resume);
  }

  function failRequest(requestId: string | undefined, code: AgUiDiagnosticCode) {
    if (requestId) emit({ type: "request.failed", requestId, error: { message: code, code } });
  }

  return {
    version: 1,
    capabilities: CAPABILITIES,
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async send(input: ProviderInput) {
      switch (input.type) {
        case "catalog":
          emit({
            type: "catalog",
            requestId: input.requestId,
            catalog: {
              models: [
                {
                  id: MODEL_ID,
                  label: options.frameworkLabel
                    ? `${options.label} (${options.frameworkLabel})`
                    : options.label,
                  isDefault: true,
                },
              ],
              modes: [
                {
                  id: MODE_ID,
                  label: "Remote agent",
                  description: "Runs on a remote agent. Amble cannot see or limit what it does.",
                },
              ],
              defaultModel: MODEL_ID,
              defaultMode: MODE_ID,
            },
          });
          return;
        case "session.open": {
          const session: Session = {
            id: input.sessionId,
            cwd: input.config.cwd,
            ...(input.config.systemPrompt
              ? { systemPrompt: input.config.systemPrompt.slice(0, MAX_SYSTEM) }
              : {}),
            messages: safePersistedMessages(input.persistence?.data, limits.maxHistoryChars),
            state: (input.persistence?.data as { state?: unknown } | undefined)?.state ?? undefined,
            turnId: null,
            abort: null,
            interrupts: new Map(),
            closed: false,
          };
          sessions.set(session.id, session);
          emit({
            type: "session.opened",
            requestId: input.requestId,
            sessionId: session.id,
            cwd: session.cwd,
            capabilities: CAPABILITIES,
            restoration: "core",
            persistence: persistence(session),
            ...(input.config.title ? { title: input.config.title } : {}),
          });
          emit({ type: "session.ready", requestId: input.requestId, sessionId: session.id });
          return;
        }
        case "session.prompt": {
          const session = sessions.get(input.sessionId);
          if (!session || session.closed) return;
          const { clientMessageId } = input.prompt;
          if (input.prompt.input.type !== "message" || session.turnId) {
            emit({
              type: "session.prompt_result",
              sessionId: session.id,
              clientMessageId,
              result: {
                type: "failed",
                error: {
                  message: AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR,
                  code: AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR,
                },
              },
            });
            return;
          }
          const text = contentText(input.prompt.input.content);
          const turnId = randomUUID();
          session.turnId = turnId;
          session.messages = trimHistory(
            [...session.messages, { id: clientMessageId, role: "user", content: text }],
            limits.maxHistoryChars,
          );
          emit({
            type: "session.prompt_result",
            sessionId: session.id,
            clientMessageId,
            result: { type: "turn", turnId },
          });
          emit({ type: "session.turn", sessionId: session.id, turnId, state: "started" });
          startRun(session);
          return;
        }
        case "session.permission": {
          const session = sessions.get(input.sessionId);
          if (session && !session.closed) answer(session, input.permissionId, input.response);
          return;
        }
        case "session.interrupt": {
          const session = sessions.get(input.sessionId);
          if (session) {
            const turnId = session.turnId;
            session.abort?.();
            session.abort = null;
            session.turnId = null;
            for (const id of session.interrupts.keys()) {
              emit({
                type: "session.permission_resolved",
                sessionId: session.id,
                permissionId: id,
              });
            }
            session.interrupts.clear();
            if (turnId) {
              emit({ type: "session.turn", sessionId: session.id, turnId, state: "canceled" });
            }
          }
          emit({ type: "request.completed", requestId: input.requestId });
          return;
        }
        case "session.close": {
          const session = sessions.get(input.sessionId);
          if (session) {
            session.closed = true;
            session.abort?.();
            session.abort = null;
            session.interrupts.clear();
            sessions.delete(session.id);
            emit({ type: "session.closed", sessionId: session.id });
          }
          emit({ type: "request.completed", requestId: input.requestId });
          return;
        }
        case "session.can_stop_runtime":
          emit({
            type: "session.can_stop_runtime",
            requestId: input.requestId,
            sessionId: input.sessionId,
            canStop: !sessions.get(input.sessionId)?.turnId,
          });
          return;
        default: {
          const requestId = "requestId" in input ? input.requestId : undefined;
          failRequest(requestId, AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        }
      }
    },
    async close() {
      for (const session of sessions.values()) {
        session.closed = true;
        session.abort?.();
        session.abort = null;
        session.interrupts.clear();
      }
      sessions.clear();
      listeners.clear();
    },
  };
}
