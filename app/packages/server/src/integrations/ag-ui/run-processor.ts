import type { ProviderTimelineItem } from "@getpaseo/plugin/server/provider";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { AG_UI_DIAGNOSTIC_CODES, AgUiError, type AgUiDiagnosticCode } from "./errors.js";

/** One AG-UI message as Amble keeps it between runs (the wire shape of RunAgentInput.messages). */
export type AgUiMessage =
  | { id: string; role: "system" | "user"; content: string }
  | {
      id: string;
      role: "assistant";
      content?: string;
      toolCalls?: Array<{
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }>;
    }
  | { id: string; role: "tool"; toolCallId: string; content: string };

export interface RunBounds {
  maxEvents: number;
  maxMessageChars: number;
  maxArgsChars: number;
  maxStateChars: number;
  maxResultChars: number;
  maxOpenItems: number;
}

export const DEFAULT_RUN_BOUNDS: RunBounds = {
  maxEvents: 200_000,
  maxMessageChars: 4 * 1024 * 1024,
  maxArgsChars: 256 * 1024,
  maxStateChars: 1024 * 1024,
  maxResultChars: 16 * 1024,
  maxOpenItems: 64,
};

export interface OpenInterrupt {
  id: string;
  reason: string;
  message?: string;
  toolCallId?: string;
}

export type RunOutcome =
  | { type: "running" }
  | { type: "finished" }
  | { type: "interrupted"; interrupts: OpenInterrupt[] }
  | { type: "failed"; code: AgUiDiagnosticCode; message?: string };

function stripControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x08 || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f)) continue;
    if (code === 0x7f) continue;
    output += character;
  }
  return output;
}

/** Remote text is untrusted: strip control characters and cap the length. */
export function cleanRemoteText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const cleaned = stripControlCharacters(value);
  return cleaned.length > max ? `${cleaned.slice(0, max)}...` : cleaned;
}

function str(event: Record<string, unknown>, key: string): string | undefined {
  const value = event[key];
  return typeof value === "string" ? value : undefined;
}

function parseArgs(raw: string): JsonValue {
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw) as JsonValue;
  } catch {
    return { unparsed: raw.slice(0, 2000) };
  }
}

interface OpenTool {
  name: string;
  args: string;
  ended: boolean;
}

/**
 * Turns the events of one AG-UI run into Amble timeline items and conversation history.
 * Every event is untrusted data: unknown types are counted and ignored, a text or tool
 * event for something never started is a protocol error, and every buffer is bounded.
 */
export class RunProcessor {
  readonly appended: AgUiMessage[] = [];
  state: unknown;
  stateKnown: boolean;
  ignored = 0;
  private events = 0;
  private done = false;
  private readonly texts = new Map<string, string>();
  private readonly reasoning = new Map<string, string>();
  private readonly tools = new Map<string, OpenTool>();
  private readonly toolOrder: string[] = [];
  private readonly resolved = new Set<string>();
  private chunkText: string | null = null;
  private assistantText = "";

  constructor(
    private readonly emit: (item: ProviderTimelineItem) => void,
    private readonly bounds: RunBounds,
    initialState: unknown,
    private readonly newId: () => string,
  ) {
    this.state = initialState;
    this.stateKnown = true;
  }

  private fail(code: AgUiDiagnosticCode, message?: string): RunOutcome {
    this.done = true;
    return { type: "failed", code, ...(message ? { message } : {}) };
  }

  handle(raw: unknown): RunOutcome {
    if (this.done) return { type: "running" };
    if (typeof raw !== "object" || raw === null) {
      return this.fail(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
    }
    if (++this.events > this.bounds.maxEvents) {
      return this.fail(AG_UI_DIAGNOSTIC_CODES.RESPONSE_TOO_LARGE);
    }
    const event = raw as Record<string, unknown>;
    try {
      return this.dispatch(String(event.type), event);
    } catch (error) {
      if (error instanceof AgUiError) return this.fail(error.code);
      return this.fail(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
    }
  }

  /** Close open buffers when the stream ends without RUN_FINISHED. */
  finalize(): void {
    this.flushChunkText();
    for (const [id, text] of this.texts) this.endText(id, text);
    this.texts.clear();
    this.closeToolCalls();
  }

  private dispatch(type: string, event: Record<string, unknown>): RunOutcome {
    switch (type) {
      case "RUN_STARTED":
      case "STEP_STARTED":
      case "STEP_FINISHED":
        return { type: "running" };
      case "TEXT_MESSAGE_START": {
        this.flushChunkText();
        const id = str(event, "messageId");
        if (!id) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        if (this.texts.size >= this.bounds.maxOpenItems) {
          throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.RESPONSE_TOO_LARGE);
        }
        // Only assistant text is shown; another role is read and dropped.
        if ((str(event, "role") ?? "assistant") === "assistant") this.texts.set(id, "");
        else this.ignored += 1;
        return { type: "running" };
      }
      case "TEXT_MESSAGE_CONTENT": {
        const id = str(event, "messageId");
        const delta = str(event, "delta");
        if (id === undefined || delta === undefined) {
          throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        }
        const current = this.texts.get(id);
        if (current === undefined) {
          this.ignored += 1;
          return { type: "running" };
        }
        if (current.length + delta.length > this.bounds.maxMessageChars) {
          throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.RESPONSE_TOO_LARGE);
        }
        this.texts.set(id, current + delta);
        return { type: "running" };
      }
      case "TEXT_MESSAGE_END": {
        const id = str(event, "messageId");
        const text = id === undefined ? undefined : this.texts.get(id);
        if (id !== undefined && text !== undefined) {
          this.texts.delete(id);
          this.endText(id, text);
        }
        return { type: "running" };
      }
      case "TEXT_MESSAGE_CHUNK": {
        const delta = str(event, "delta") ?? "";
        const next = (this.chunkText ?? "") + delta;
        if (next.length > this.bounds.maxMessageChars) {
          throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.RESPONSE_TOO_LARGE);
        }
        this.chunkText = next;
        return { type: "running" };
      }
      case "REASONING_MESSAGE_START": {
        const id = str(event, "messageId");
        if (id && this.reasoning.size < this.bounds.maxOpenItems) this.reasoning.set(id, "");
        return { type: "running" };
      }
      case "REASONING_MESSAGE_CONTENT": {
        const id = str(event, "messageId");
        const delta = str(event, "delta");
        const current = id === undefined ? undefined : this.reasoning.get(id);
        if (id !== undefined && current !== undefined && delta !== undefined) {
          this.reasoning.set(id, (current + delta).slice(0, this.bounds.maxMessageChars));
        }
        return { type: "running" };
      }
      case "REASONING_MESSAGE_END": {
        const id = str(event, "messageId");
        const text = id === undefined ? undefined : this.reasoning.get(id);
        if (id !== undefined && text !== undefined) {
          this.reasoning.delete(id);
          const clean = cleanRemoteText(text, this.bounds.maxMessageChars);
          if (clean) this.emit({ type: "reasoning", id: `reasoning-${id}`, text: clean });
        }
        return { type: "running" };
      }
      case "TOOL_CALL_START": {
        this.flushChunkText();
        const id = str(event, "toolCallId");
        const name = str(event, "toolCallName");
        if (!id || !name) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        this.startTool(id, name);
        return { type: "running" };
      }
      case "TOOL_CALL_ARGS": {
        const tool = this.tools.get(str(event, "toolCallId") ?? "");
        const delta = str(event, "delta");
        if (!tool || delta === undefined) {
          throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        }
        this.appendArgs(tool, delta);
        return { type: "running" };
      }
      case "TOOL_CALL_CHUNK": {
        const id = str(event, "toolCallId");
        if (!id) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        let tool = this.tools.get(id);
        if (!tool) {
          const name = str(event, "toolCallName");
          if (!name) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
          tool = this.startTool(id, name);
        }
        this.appendArgs(tool, str(event, "delta") ?? "");
        return { type: "running" };
      }
      case "TOOL_CALL_END": {
        const id = str(event, "toolCallId") ?? "";
        const tool = this.tools.get(id);
        if (!tool) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        tool.ended = true;
        this.emitTool(id, tool, "running", null);
        return { type: "running" };
      }
      case "TOOL_CALL_RESULT": {
        const id = str(event, "toolCallId") ?? "";
        const tool = this.tools.get(id);
        if (!tool) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        tool.ended = true;
        const content = cleanRemoteText(event.content, this.bounds.maxResultChars);
        this.resolved.add(id);
        this.appended.push({
          id: this.newId(),
          role: "tool",
          toolCallId: id,
          content,
        });
        this.emitTool(id, tool, "completed", content);
        return { type: "running" };
      }
      case "STATE_SNAPSHOT": {
        const snapshot = event.snapshot;
        let size = 0;
        try {
          size = JSON.stringify(snapshot ?? null).length;
        } catch {
          size = Number.POSITIVE_INFINITY;
        }
        if (size > this.bounds.maxStateChars) {
          throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.RESPONSE_TOO_LARGE);
        }
        this.state = snapshot;
        this.stateKnown = true;
        return { type: "running" };
      }
      case "STATE_DELTA":
        // No JSON-patch engine here: a delta makes the kept state unknown, so none is sent next run.
        this.stateKnown = false;
        this.state = undefined;
        this.ignored += 1;
        return { type: "running" };
      case "RUN_ERROR": {
        this.finalize();
        return this.fail(
          AG_UI_DIAGNOSTIC_CODES.RUN_ERROR,
          cleanRemoteText(str(event, "message") ?? "", 500),
        );
      }
      case "RUN_FINISHED":
        return this.finish(event);
      default:
        // MESSAGES_SNAPSHOT, ACTIVITY_*, SUBAGENT_*, CUSTOM, RAW, THINKING_*, unknown: counted only.
        this.ignored += 1;
        return { type: "running" };
    }
  }

  private finish(event: Record<string, unknown>): RunOutcome {
    this.finalize();
    this.done = true;
    const outcome = event.outcome as { type?: unknown; interrupts?: unknown } | undefined;
    if (outcome && outcome.type === "interrupt") {
      const raw = outcome.interrupts;
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > this.bounds.maxOpenItems) {
        return this.fail(AG_UI_DIAGNOSTIC_CODES.INTERRUPT_UNSUPPORTED);
      }
      const interrupts: OpenInterrupt[] = [];
      for (const entry of raw) {
        const item = entry as Record<string, unknown> | null;
        const id = item && typeof item.id === "string" ? item.id : "";
        if (!id || id.length > 200 || interrupts.some((known) => known.id === id)) {
          return this.fail(AG_UI_DIAGNOSTIC_CODES.INTERRUPT_UNSUPPORTED);
        }
        interrupts.push({
          id,
          reason: cleanRemoteText(item?.reason, 200) || "input",
          ...(typeof item?.message === "string"
            ? { message: cleanRemoteText(item.message, 1000) }
            : {}),
          ...(typeof item?.toolCallId === "string" ? { toolCallId: item.toolCallId } : {}),
        });
      }
      return { type: "interrupted", interrupts };
    }
    return { type: "finished" };
  }

  private startTool(id: string, name: string): OpenTool {
    if (this.tools.size >= this.bounds.maxOpenItems) {
      throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.RESPONSE_TOO_LARGE);
    }
    const tool: OpenTool = { name: cleanRemoteText(name, 200) || "tool", args: "", ended: false };
    this.tools.set(id, tool);
    this.toolOrder.push(id);
    this.emitTool(id, tool, "running", null);
    return tool;
  }

  private appendArgs(tool: OpenTool, delta: string): void {
    if (tool.args.length + delta.length > this.bounds.maxArgsChars) {
      throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.RESPONSE_TOO_LARGE);
    }
    tool.args += delta;
  }

  private emitTool(
    id: string,
    tool: OpenTool,
    status: "running" | "completed" | "canceled",
    output: string | null,
  ): void {
    this.emit({
      type: "tool_call",
      id: `tool-${id}`,
      callId: id,
      name: tool.name,
      detail: { type: "unknown", input: parseArgs(tool.args), output },
      // Amble did not run this and cannot gate it (ADR-0005 Tier 2).
      metadata: { ranOn: "remote-agent" },
      status,
      error: null,
    });
  }

  private endText(id: string, text: string): void {
    const clean = cleanRemoteText(text, this.bounds.maxMessageChars);
    if (!clean) return;
    this.assistantText += (this.assistantText ? "\n\n" : "") + clean;
    this.emit({ type: "assistant_message", id: `assistant-${id}`, messageId: id, text: clean });
  }

  private flushChunkText(): void {
    if (this.chunkText === null) return;
    const text = this.chunkText;
    this.chunkText = null;
    this.endText(this.newId(), text);
  }

  private closeToolCalls(): void {
    for (const id of this.toolOrder) {
      if (this.resolved.has(id)) continue;
      const tool = this.tools.get(id)!;
      // An unanswered call gets a synthetic result so the agent never sees one dangling.
      this.appended.push({
        id: this.newId(),
        role: "tool",
        toolCallId: id,
        content: "not run: the turn ended before this tool finished",
      });
      this.resolved.add(id);
      this.emitTool(id, tool, "canceled", null);
    }
  }

  /** History for this run in order: one assistant message with its calls, then the results. */
  history(): AgUiMessage[] {
    const calls = this.toolOrder.map((id) => ({
      id,
      type: "function" as const,
      function: { name: this.tools.get(id)!.name, arguments: this.tools.get(id)!.args || "{}" },
    }));
    if (!this.assistantText && calls.length === 0) return [...this.appended];
    return [
      {
        id: this.newId(),
        role: "assistant",
        ...(this.assistantText ? { content: this.assistantText } : {}),
        ...(calls.length ? { toolCalls: calls } : {}),
      },
      ...this.appended,
    ];
  }
}
