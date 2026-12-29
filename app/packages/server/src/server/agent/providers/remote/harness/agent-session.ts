import { randomUUID } from "node:crypto";

import type {
  AgentCapabilityFlags,
  AgentMode,
  AgentPersistenceHandle,
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentPromptInput,
  AgentProvider,
  AgentRunOptions,
  AgentRunResult,
  AgentRuntimeInfo,
  AgentSession,
  AgentStreamEvent,
  AgentTimelineItem,
  AgentUsage,
  ToolCallTimelineItem,
} from "../../../agent-sdk-types.js";
import {
  HarnessEvidenceAdaptation,
  abortableExperimentCompletion,
} from "../../../../../features/providers/harness-experiments/runtime/index.js";
import type {
  RemoteReplayItem,
  RemoteToolReplayItem,
} from "../../../../../features/models/remote-models/index.js";
import {
  buildWorkspaceToolDefinitions,
  executeWorkspaceTool,
  HARNESS_WRITE_TOOLS,
  type HarnessWorkspaceToolResult,
} from "./workspace-tools.js";
import {
  reasoningReplay,
  type HarnessChatMessage,
  type HarnessChatResult,
  type HarnessChatUsage,
  type HarnessReasoning,
  type HarnessToolCall,
} from "./vendor-client.js";

/**
 * Tool loop shared by the remote-model adapters (`../index.ts`).
 *
 * The adapter supplies `complete` (the model call over a user-owned route), `executeTool`
 * and the authority checks; this class owns the turn loop, plan/build/auto approval of write
 * tools, history and the host-private checkpoints. It used to also serve the hosted Amble AI
 * provider, which was removed on 2026-11-17: there is no hosted transport, credential lease,
 * budget or screening here any more.
 */
export const HARNESS_PROVIDER_FALLBACK_ID = "remote-agent";

const HARNESS_MAX_TOOL_ITERATIONS = 40;

const HARNESS_CAPABILITIES: AgentCapabilityFlags = {
  supportsStreaming: false,
  supportsSessionPersistence: false,
  supportsDynamicModes: true,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: true,
};

const HARNESS_PROVIDER_MODES: AgentMode[] = [
  {
    id: "build",
    label: "Build",
    description: "Edits workspace files and runs read-only searches after approval",
    icon: "Shield",
    colorTier: "moderate",
  },
  {
    id: "plan",
    label: "Plan",
    description: "Read-only: investigates and proposes without editing",
    icon: "ShieldEllipsis",
    colorTier: "planning",
  },
  {
    id: "auto",
    label: "Auto accept",
    description: "Runs every file edit without asking; use only for tasks you trust",
    icon: "ShieldOff",
    colorTier: "dangerous",
  },
];

const READ_ONLY_TOOLS = new Set(["read_file", "list_files", "grep"]);
/** Write tools addressed by a single `path` input, which a per-agent path guard can check. */
const PATH_WRITE_TOOLS = new Set(["write_file", "edit_file"]);

function promptToText(prompt: AgentPromptInput): string {
  if (typeof prompt === "string") return prompt;
  return prompt
    .map((block) => (block.type === "text" ? block.text : ""))
    .filter((text) => text.length > 0)
    .join("\n");
}

function toAgentUsage(usage: HarnessChatUsage | undefined): AgentUsage | undefined {
  if (!usage) return undefined;
  const mapped: AgentUsage = {};
  if (usage.inputTokens !== undefined) mapped.inputTokens = usage.inputTokens;
  if (usage.outputTokens !== undefined) mapped.outputTokens = usage.outputTokens;
  return mapped;
}

function sumUsage(
  current: AgentUsage | undefined,
  next: AgentUsage | undefined,
): AgentUsage | undefined {
  if (!current) return next;
  if (!next) return current;
  return {
    inputTokens: (current.inputTokens ?? 0) + (next.inputTokens ?? 0),
    outputTokens: (current.outputTokens ?? 0) + (next.outputTokens ?? 0),
  };
}

function normalizeModeId(modeId: string | undefined): string {
  if (modeId === "plan") return "plan";
  if (modeId === "auto") return "auto";
  // "default" is the pre-mode id; map it and anything unknown to build.
  return "build";
}

function reasoningFor(thinkingOptionId: string | undefined): HarnessReasoning | undefined {
  if (thinkingOptionId === "low" || thinkingOptionId === "high" || thinkingOptionId === "max") {
    return { effort: thinkingOptionId };
  }
  return undefined;
}

function parseToolInput(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function assignHostToolCallIds(
  calls: HarnessToolCall[] | undefined,
): HarnessToolCall[] | undefined {
  return calls?.map((call) => ({ ...call, vendorId: call.vendorId ?? call.id, id: randomUUID() }));
}

function toolCallTimelineItem(
  base: {
    type: "tool_call";
    callId: string;
    name: string;
    detail: ToolCallTimelineItem["detail"];
  },
  outcome: { denied?: boolean; error?: string },
): ToolCallTimelineItem {
  if (outcome.denied) return { ...base, status: "canceled", error: null };
  if (outcome.error) return { ...base, status: "failed", error: outcome.error };
  return { ...base, status: "completed", error: null };
}

function remoteToolStatus(outcome: {
  denied?: boolean;
  error?: string;
}): RemoteToolReplayItem["status"] {
  if (outcome.denied) return "canceled";
  if (outcome.error) return "failed";
  return "completed";
}

function restoredTimelineItem(entry: RemoteReplayItem): AgentTimelineItem {
  if (entry.type !== "tool_call") return entry;
  const detail = { type: "plain_text" as const, label: entry.name, text: entry.content };
  if (entry.status === "failed") {
    return {
      type: "tool_call",
      callId: entry.callId,
      name: entry.name,
      detail,
      status: "failed",
      error: entry.error,
    };
  }
  return {
    type: "tool_call",
    callId: entry.callId,
    name: entry.name,
    detail,
    status: entry.status,
    error: null,
  };
}

export interface HarnessAgentSessionOptions {
  cwd: string;
  model: string;
  modeId: string;
  thinkingOptionId: string | undefined;
  systemPrompt?: string;
  /** Provider identity and execution binding for adapters which reuse this loop. */
  providerId?: AgentProvider;
  toolDefinitions?: () => ReturnType<typeof buildWorkspaceToolDefinitions>;
  /** Adapter-owned tools retain the same plan/build/auto approval boundary. */
  additionalReadOnlyTools?: readonly string[];
  additionalWriteTools?: readonly string[];
  writeToolDescription?: string;
  /** Resolve dispatcher calls to the underlying identity before policy and owner review. */
  toolPermissionIdentity?: (
    name: string,
    input: Record<string, unknown>,
  ) => Pick<AgentPermissionRequest, "name" | "mcp" | "input"> | undefined;
  executeTool?: (
    cwd: string,
    name: string,
    input: Record<string, unknown>,
    assertActive?: () => void,
    actor?: AgentRunOptions["remoteExecutionActor"],
    signal?: AbortSignal,
  ) => Promise<HarnessWorkspaceToolResult>;
  /** Final host authorization immediately before a remote write is committed. */
  beforeWrite?: (name: string, input: Record<string, unknown>) => Promise<void>;
  /**
   * Host-built per-agent path guard (`AgentLaunchContext.guardWorkspaceWrite`). Throws when this
   * agent may not write the requested path; absent for sessions that have no such restriction.
   */
  guardWorkspaceWrite?: (targetPath: string) => Promise<void>;
  complete: (
    request: {
      messages: HarnessChatMessage[];
      tools: ReturnType<typeof buildWorkspaceToolDefinitions>;
      reasoning?: HarnessReasoning;
    },
    signal: AbortSignal,
    assertDispatch?: () => Promise<void>,
  ) => Promise<HarnessChatResult>;
  assertActive?: () => void;
  /** Async destination permission check at tool and final delivery boundaries. */
  assertRecipientActive?: () => Promise<void>;
  /** Pins destination permission for one explicit turn; cleanup owns that exact scope. */
  beginRecipientTurn?: (signal: AbortSignal, onRevoke: () => void) => Promise<() => void>;
  lifetimeSignal?: AbortSignal;
  /** Optional adapter-owned model switch, called only between turns. */
  changeModel?: (modelId: string) => Promise<void> | void;
  onInterrupt?: () => Promise<void> | void;
  onClose?: () => Promise<void> | void;
  /** Optional host-private checkpoint owner for a remote model conversation. */
  context?: {
    readonly timeline: RemoteReplayItem[];
    beginTurn(prompt: string): Promise<void>;
    beforeTool(call: { callId: string; name: string }): Promise<void>;
    afterTool(item: RemoteToolReplayItem): Promise<void>;
    completeTurn(messages: HarnessChatMessage[], timeline: RemoteReplayItem[]): Promise<void>;
    failTurn(): Promise<void>;
  };
  restoredHistory?: HarnessChatMessage[];
  interruptedTurn?: { prompt: string; toolMayHaveRun: boolean } | null;
  persistence?: AgentPersistenceHandle;
}

export class HarnessAgentSession implements AgentSession {
  readonly provider: AgentProvider;
  readonly capabilities: AgentCapabilityFlags;
  readonly id: string;
  private readonly listeners = new Set<(event: AgentStreamEvent) => void>();
  private abortController = new AbortController();
  private activeTurn = false;
  private activeTurnOwner: string | null = null;
  private readonly history: HarnessChatMessage[] = [];
  private recoveryMessage: HarnessChatMessage | null = null;
  private readonly pendingPermissions = new Map<
    string,
    { request: AgentPermissionRequest; resolve: (response: AgentPermissionResponse) => void }
  >();
  private modeId: string;
  private thinkingOptionId: string | undefined;
  private closed = false;
  private closeComplete = false;
  private closePromise?: Promise<void>;
  private lifetimeAbortHandler?: () => void;

  constructor(private readonly options: HarnessAgentSessionOptions) {
    this.provider = options.providerId ?? HARNESS_PROVIDER_FALLBACK_ID;
    this.id = options.persistence?.sessionId ?? `${this.provider}-${randomUUID()}`;
    this.capabilities = {
      ...HARNESS_CAPABILITIES,
      supportsSessionPersistence: Boolean(options.persistence),
    };
    this.modeId = normalizeModeId(options.modeId);
    this.thinkingOptionId = options.thinkingOptionId;
    const systemPrompt = options.systemPrompt?.trim();
    if (systemPrompt) {
      this.history.push({ role: "system", content: systemPrompt });
    }
    this.history.push(...structuredClone(options.restoredHistory ?? []));
    if (options.interruptedTurn) {
      this.recoveryMessage = this.interruptionNotice(options.interruptedTurn);
      this.history.push(this.recoveryMessage);
    }
    if (options.lifetimeSignal) {
      this.lifetimeAbortHandler = () => {
        void this.interrupt().catch(() => undefined);
      };
      if (options.lifetimeSignal.aborted) this.abortController.abort();
      else
        options.lifetimeSignal.addEventListener("abort", this.lifetimeAbortHandler, { once: true });
    }
  }

  private emit(event: AgentStreamEvent): void {
    if (this.closed) return;
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private providerId(): AgentProvider {
    return this.options.providerId ?? HARNESS_PROVIDER_FALLBACK_ID;
  }

  private assertTurnActive(signal: AbortSignal, runOptions?: AgentRunOptions): void {
    if (signal.aborted || this.options.lifetimeSignal?.aborted)
      throw new DOMException("The agent turn was canceled.", "AbortError");
    if (this.closed) throw new Error(`${this.providerId()} is unavailable`);
    runOptions?.assertCanRun?.();
    this.options.assertActive?.();
  }

  private emitToolCall(item: ToolCallTimelineItem): void {
    this.emit({ type: "timeline", provider: this.provider, item });
  }

  private releaseTurn(turnId: string): void {
    if (this.activeTurnOwner !== turnId) return;
    this.activeTurn = false;
    this.activeTurnOwner = null;
  }

  subscribe(callback: (event: AgentStreamEvent) => void): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  streamHistory(): AsyncGenerator<AgentStreamEvent> {
    const provider = this.provider;
    const items = this.options.context?.timeline ?? [];
    return (async function* history() {
      for (const entry of items) {
        yield { type: "timeline", provider, item: restoredTimelineItem(entry) };
      }
    })();
  }

  private interruptionNotice(turn: {
    prompt: string;
    toolMayHaveRun: boolean;
  }): HarnessChatMessage {
    const excerpt = turn.prompt.slice(0, 4_000);
    const suffix = excerpt.length < turn.prompt.length ? " [request truncated]" : "";
    return {
      role: "system",
      content:
        `A previous user request did not complete: ${JSON.stringify(excerpt)}${suffix}. ` +
        (turn.toolMayHaveRun
          ? "A tool may have changed the project. Inspect current state before acting; never repeat its tool call automatically."
          : "No tool dispatch was confirmed. Wait for a new user request; do not retry automatically."),
    };
  }

  async run(prompt: AgentPromptInput, options?: AgentRunOptions) {
    if (this.activeTurn) throw new Error("An agent turn is already running.");
    return await this.executeTurn(randomUUID(), prompt, options);
  }

  async startTurn(
    prompt: AgentPromptInput,
    options?: AgentRunOptions,
  ): Promise<{ turnId: string }> {
    if (this.activeTurn) throw new Error("An agent turn is already running.");
    const turnId = randomUUID();
    void this.executeTurn(turnId, prompt, options).catch(() => undefined);
    return { turnId };
  }

  private toolsForMode() {
    // Plan is the only read-only mode; build and auto-accept both offer the write
    // tools, and auto-accept is what lets them run without a prompt.
    return (this.options.toolDefinitions?.() ?? buildWorkspaceToolDefinitions()).filter(
      (tool) =>
        this.modeId !== "plan" ||
        READ_ONLY_TOOLS.has(tool.name) ||
        this.options.additionalReadOnlyTools?.includes(tool.name) ||
        tool.name === "list_terminals" ||
        tool.name === "capture_terminal" ||
        tool.name === "explain_terminal_activity",
    );
  }

  private isWriteTool(name: string): boolean {
    return (
      HARNESS_WRITE_TOOLS.has(name) || Boolean(this.options.additionalWriteTools?.includes(name))
    );
  }

  private toolPermissionDescription(name: string): string {
    if (this.options.additionalWriteTools?.includes(name))
      return this.options.writeToolDescription ?? "The agent wants to run a tool on this computer.";
    if (name === "sandbox_exec")
      return "The agent wants to run a command in its sandbox container.";
    return HARNESS_WRITE_TOOLS.has(name) && name.includes("terminal")
      ? "The agent wants to control a terminal in this workspace."
      : "The agent wants to change a file in your workspace.";
  }

  private requestPermission(
    call: HarnessToolCall,
    input: Record<string, unknown>,
    detail: HarnessWorkspaceToolResult["detail"],
  ): Promise<AgentPermissionResponse> {
    const identity = this.options.toolPermissionIdentity?.(call.name, input);
    const name = identity?.name ?? call.name;
    const request: AgentPermissionRequest = {
      id: call.id,
      provider: this.provider,
      name,
      ...(identity?.mcp ? { mcp: identity.mcp } : {}),
      // Owner deny and ask rules written for the dispatcher still apply to the call it carries.
      ...(identity ? { metadata: { toolWrapper: { name: call.name, input } } } : {}),
      kind: "tool",
      title: `Approve ${name}`,
      description: this.toolPermissionDescription(call.name),
      input: identity?.input ?? input,
      detail,
      actions: [
        { id: "allow", label: "Allow", behavior: "allow", variant: "primary" },
        { id: "deny", label: "Deny", behavior: "deny", variant: "danger" },
      ],
    };
    return new Promise<AgentPermissionResponse>((resolve) => {
      this.pendingPermissions.set(call.id, { request, resolve });
      this.emit({ type: "permission_requested", provider: this.provider, request });
    });
  }

  private async executeToolCall(
    call: HarnessToolCall,
    signal?: AbortSignal,
    runOptions?: AgentRunOptions,
  ): Promise<{
    detail: HarnessWorkspaceToolResult["detail"];
    result?: HarnessWorkspaceToolResult;
    denied?: boolean;
    error?: string;
  }> {
    const input = parseToolInput(call.arguments);
    const isWrite = this.isWriteTool(call.name);
    const fallbackDetail: HarnessWorkspaceToolResult["detail"] = {
      type: "plain_text",
      label: call.name,
      text: call.arguments,
    };
    if (isWrite && this.modeId === "plan") {
      return { detail: fallbackDetail, denied: true, error: "Plan mode is read-only." };
    }
    const guardedPath = PATH_WRITE_TOOLS.has(call.name) ? this.guardedWritePath(input) : null;
    if (guardedPath !== null) {
      // Refuse before asking the owner to approve a write the host will not perform.
      const refusal = await this.refuseGuardedWrite(guardedPath);
      if (refusal) return { detail: fallbackDetail, denied: true, error: refusal };
    }
    if (isWrite && this.modeId !== "auto") {
      let response: AgentPermissionResponse;
      try {
        response = await this.requestPermission(call, input, fallbackDetail);
      } catch (error) {
        return {
          detail: fallbackDetail,
          error: error instanceof Error ? error.message : "Invalid tool call.",
        };
      }
      if (response.behavior !== "allow") {
        return { detail: fallbackDetail, denied: true, error: "Denied by the user." };
      }
    }
    if (signal) this.assertTurnActive(signal, runOptions);
    await runOptions?.assertRemoteExecutionAuthority?.();
    if (isWrite) await this.options.beforeWrite?.(call.name, input);
    await this.assertManagedRecipient();
    if (signal) this.assertTurnActive(signal, runOptions);
    await runOptions?.assertRemoteExecutionAuthority?.();
    if (guardedPath !== null) {
      // Checked again as late as possible, after approval and every authority await.
      const refusal = await this.refuseGuardedWrite(guardedPath);
      if (refusal) return { detail: fallbackDetail, denied: true, error: refusal };
    }
    try {
      const result = await (this.options.executeTool ?? executeWorkspaceTool)(
        this.options.cwd,
        call.name,
        input,
        signal ? () => this.assertTurnActive(signal, runOptions) : undefined,
        runOptions?.remoteExecutionActor,
        signal,
      );
      return { detail: result.detail, result };
    } catch (error) {
      return {
        detail: fallbackDetail,
        error: error instanceof Error ? error.message : "Tool failed.",
      };
    }
  }

  /** The path a guarded write targets, or null when this session has no guard to apply. */
  private guardedWritePath(input: Record<string, unknown>): string | null {
    if (!this.options.guardWorkspaceWrite) return null;
    // A missing or non-string path is the executor's validation error, but the guard still runs.
    return typeof input.path === "string" ? input.path : "";
  }

  private async refuseGuardedWrite(targetPath: string): Promise<string | null> {
    try {
      await this.options.guardWorkspaceWrite!(targetPath);
      return null;
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      return error instanceof Error && typeof code === "string" && error.message.startsWith(code)
        ? error.message
        : "HOST_METADATA_WRITE_DENIED: this write is not allowed for this agent.";
    }
  }

  private async assertManagedRecipient(): Promise<void> {
    await this.options.assertRecipientActive?.();
  }

  private async beginRecipientTurn(signal: AbortSignal, onRevoke: () => void): Promise<() => void> {
    return (await this.options.beginRecipientTurn?.(signal, onRevoke)) ?? (() => {});
  }

  private async completeTurn(
    signal: AbortSignal,
    tools: ReturnType<typeof buildWorkspaceToolDefinitions>,
    messages: HarnessChatMessage[] = this.history,
    assertDispatch?: () => Promise<void>,
  ): Promise<HarnessChatResult> {
    if (assertDispatch) await assertDispatch();
    return await this.options.complete(
      { messages: [...messages], tools, reasoning: reasoningFor(this.thinkingOptionId) },
      signal,
      assertDispatch,
    );
  }

  private async runToolCalls(
    toolCalls: HarnessToolCall[],
    signal: AbortSignal,
    options: AgentRunOptions | undefined,
    replay: RemoteReplayItem[],
    state: { toolMayHaveRun: boolean },
    harness?: HarnessEvidenceAdaptation,
  ): Promise<void> {
    for (const call of toolCalls) {
      this.assertTurnActive(signal, options);
      await options?.assertRemoteExecutionAuthority?.();
      if (harness) await harness.assertCurrent();
      await this.options.context?.beforeTool({ callId: call.id, name: call.name });
      if (harness) await harness.assertCurrent();
      state.toolMayHaveRun = true;
      this.assertTurnActive(signal, options);
      this.emitToolCall({
        type: "tool_call",
        callId: call.id,
        name: call.name,
        detail: { type: "plain_text", label: call.name, text: call.arguments },
        status: "running",
        error: null,
      });
      const outcome = await this.executeToolCall(call, signal, options);
      const toolText = outcome.error ?? outcome.result?.content ?? "Done.";
      const replayItem: RemoteToolReplayItem = {
        type: "tool_call",
        callId: call.id,
        name: call.name,
        status: remoteToolStatus(outcome),
        error: outcome.error ? outcome.error.slice(0, 4096) : null,
        content: toolText.slice(0, 131_072),
      };
      await this.options.context?.afterTool(replayItem);
      // A file operation may finish after the caller loses access. Preserve
      // its known outcome for recovery without delivering it to that caller.
      await options?.assertRemoteExecutionAuthority?.();
      if (harness) await harness.assertCurrent();
      replay.push(replayItem);
      this.assertTurnActive(signal, options);
      const item = toolCallTimelineItem(
        {
          type: "tool_call",
          callId: call.id,
          name: call.name,
          detail: outcome.detail,
        },
        outcome,
      );
      this.emitToolCall(item);
      this.history.push({
        role: "tool",
        content: toolText,
        toolCallId: call.id,
        vendorToolCallId: call.vendorId,
      });
      harness?.observeTool(call, toolText, outcome);
    }
  }

  private async finishTurnWithoutTools(
    result: HarnessChatResult,
    replay: RemoteReplayItem[],
    timeline: AgentTimelineItem[],
    usage: AgentUsage | undefined,
    turnId: string,
    signal: AbortSignal,
    options?: AgentRunOptions,
    harness?: HarnessEvidenceAdaptation,
  ): Promise<AgentRunResult> {
    this.history.push({ role: "assistant", content: result.text });
    replay.push({ type: "assistant_message", text: result.text });
    await this.options.context?.completeTurn(this.history, replay);
    this.assertTurnActive(signal, options);
    await this.assertManagedRecipient();
    await options?.assertRemoteExecutionAuthority?.();
    if (harness) await harness.assertCurrent();
    this.assertTurnActive(signal, options);
    if (this.recoveryMessage) {
      const index = this.history.indexOf(this.recoveryMessage);
      if (index >= 0) this.history.splice(index, 1);
      this.recoveryMessage = null;
    }
    const item: AgentTimelineItem = { type: "assistant_message", text: result.text };
    timeline.push(item);
    this.emit({ type: "timeline", provider: this.provider, item, turnId });
    // Completion listeners may synchronously admit the next foreground turn.
    this.releaseTurn(turnId);
    this.emit({
      type: "turn_completed",
      provider: this.provider,
      ...(usage ? { usage } : {}),
      turnId,
    });
    return {
      sessionId: this.id,
      finalText: result.text,
      ...(usage ? { usage } : {}),
      timeline,
    };
  }

  private async recoverFailedTurn(
    checkpointStarted: boolean,
    previousHistory: HarnessChatMessage[],
    prompt: string,
    toolMayHaveRun: boolean,
  ): Promise<void> {
    if (!this.options.context) return;
    if (!checkpointStarted) return;
    await this.options.context.failTurn().catch(() => undefined);
    this.history.splice(0, this.history.length, ...previousHistory);
    if (this.recoveryMessage) {
      const old = this.history.indexOf(this.recoveryMessage);
      if (old >= 0) this.history.splice(old, 1);
    }
    this.recoveryMessage = this.interruptionNotice({ prompt, toolMayHaveRun });
    this.history.push(this.recoveryMessage);
  }

  private harnessForTurn(signal: AbortSignal, options: AgentRunOptions | undefined, text: string) {
    const binding = options?.harnessExperiment;
    if (!binding || binding.version !== 1) return undefined;
    return new HarnessEvidenceAdaptation(binding, this.provider, this.options.model, signal, text);
  }

  private async completeIteration(
    signal: AbortSignal,
    options: AgentRunOptions | undefined,
    harness: HarnessEvidenceAdaptation | undefined,
    turnId: string,
    onExtra: (result: HarnessChatResult) => void,
  ) {
    const tools = this.toolsForMode();
    const activeHarness = harness?.forMode(this.modeId);
    const assertDispatch = async () => {
      this.assertTurnActive(signal, options);
      await options?.assertRemoteExecutionAuthority?.();
      if (activeHarness) await activeHarness.assertCurrent();
      this.assertTurnActive(signal, options);
    };
    const evidence = activeHarness
      ? await activeHarness.prepare((proposal, extraSignal) =>
          this.completeHarnessProposal(proposal, extraSignal, assertDispatch, turnId, onExtra),
        )
      : null;
    const messages = evidence
      ? [...this.history, { role: "user" as const, content: evidence }]
      : this.history;
    const result = await this.completeTurn(signal, tools, messages, assertDispatch);
    return { result, activeHarness };
  }

  private async completeHarnessProposal(
    proposal: string,
    signal: AbortSignal,
    assertDispatch: (() => Promise<void>) | undefined,
    turnId: string,
    onExtra: (result: HarnessChatResult) => void,
  ) {
    // Only counters reach this tool-free call, using the fixed session destination.
    const pending = this.completeTurn(
      signal,
      [],
      [{ role: "user", content: proposal }],
      assertDispatch,
    ).then((result) => {
      onExtra(result);
      if (!signal.aborted)
        this.emit({
          type: "task_usage_delta",
          provider: this.provider,
          turnId,
          usage: { ...toAgentUsage(result.usage), totalCostUsd: result.costUsd },
        });
      return result;
    });
    return await abortableExperimentCompletion(pending, signal);
  }
  private recordReasoning(
    result: HarnessChatResult,
    replay: RemoteReplayItem[],
    timeline: AgentTimelineItem[],
    turnId: string,
  ): void {
    reasoningReplay(result);
    if (result.reasoning) {
      const item: AgentTimelineItem = { type: "reasoning", text: result.reasoning };
      timeline.push(item);
      replay.push({ type: "reasoning", text: result.reasoning });
      this.emit({ type: "timeline", provider: this.provider, item, turnId });
    }
  }

  private recordAssistantText(
    text: string,
    replay: RemoteReplayItem[],
    timeline: AgentTimelineItem[],
    turnId: string,
  ): void {
    if (text.length > 0) {
      const item: AgentTimelineItem = { type: "assistant_message", text };
      timeline.push(item);
      replay.push({ type: "assistant_message", text });
      this.emit({ type: "timeline", provider: this.provider, item, turnId });
    }
  }
  private async executeTurn(
    turnId: string,
    prompt: AgentPromptInput,
    options?: AgentRunOptions,
  ): Promise<AgentRunResult> {
    if (this.closed) throw new Error(`${this.providerId()} is unavailable`);
    options?.assertCanRun?.();
    if (this.activeTurn) throw new Error("An agent turn is already running.");
    this.activeTurn = true;
    this.activeTurnOwner = turnId;
    // A completion listener may start the next turn before this one's finally.
    // Each turn owns a distinct signal and recipient cleanup generation.
    const turnAbortController = new AbortController();
    this.abortController = turnAbortController;
    const text = promptToText(prompt);
    const previousHistory = [...this.history];
    let checkpointStarted = false;
    const turnState = { toolMayHaveRun: false };
    const timeline: AgentTimelineItem[] = [];
    const replay: RemoteReplayItem[] = [{ type: "user_message", text }];
    let usage: AgentUsage | undefined;
    const harness = this.harnessForTurn(turnAbortController.signal, options, text);
    let closeRecipientTurn: (() => void) | undefined;
    try {
      this.assertTurnActive(turnAbortController.signal, options);
      closeRecipientTurn = await this.beginRecipientTurn(turnAbortController.signal, () => {
        if (this.activeTurnOwner === turnId && !turnAbortController.signal.aborted)
          void this.interrupt().catch(() => undefined);
      });
      await this.options.context?.beginTurn(text);
      checkpointStarted = true;
      this.assertTurnActive(turnAbortController.signal, options);
      this.emit({ type: "turn_started", provider: this.provider, turnId });
      this.history.push({ role: "user", content: text });
      for (let iteration = 0; iteration < HARNESS_MAX_TOOL_ITERATIONS; iteration += 1) {
        this.assertTurnActive(turnAbortController.signal, options);
        await options?.assertRemoteExecutionAuthority?.();
        const { result, activeHarness } = await this.completeIteration(
          turnAbortController.signal,
          options,
          harness,
          turnId,
          (extra) => {
            usage = sumUsage(usage, toAgentUsage(extra.usage));
          },
        );
        this.assertTurnActive(turnAbortController.signal, options);
        await options?.assertRemoteExecutionAuthority?.();
        if (activeHarness) await activeHarness.assertCurrent();
        if (activeHarness) await activeHarness.assertCurrent();
        await this.assertManagedRecipient();
        this.assertTurnActive(turnAbortController.signal, options);
        // Provider call IDs can restart at 1 on each completion. Give every
        // returned call one host-owned ID before recording or executing it so
        // timeline rows and assistant/tool history retain the same pairing.
        const toolCalls = assignHostToolCallIds(result.toolCalls);
        usage = sumUsage(usage, toAgentUsage(result.usage));
        this.emit({
          type: "task_usage_delta",
          provider: this.provider,
          turnId,
          usage: { ...toAgentUsage(result.usage), totalCostUsd: result.costUsd },
        });
        this.recordReasoning(result, replay, timeline, turnId);
        if (!toolCalls || toolCalls.length === 0) {
          return await this.finishTurnWithoutTools(
            result,
            replay,
            timeline,
            usage,
            turnId,
            turnAbortController.signal,
            options,
            activeHarness,
          );
        }
        this.history.push({
          role: "assistant",
          content: result.text,
          toolCalls,
          reasoning: result.reasoning,
          reasoningDetails: result.reasoningDetails,
        });
        this.recordAssistantText(result.text, replay, timeline, turnId);
        await this.runToolCalls(
          toolCalls,
          turnAbortController.signal,
          options,
          replay,
          turnState,
          activeHarness,
        );
      }
      throw new Error("The agent stopped after too many tool iterations.");
    } catch (error) {
      harness?.fail(turnAbortController.signal.aborted);
      await this.recoverFailedTurn(
        checkpointStarted,
        previousHistory,
        text,
        turnState.toolMayHaveRun,
      );
      const message = error instanceof Error ? error.message : "Agent request failed";
      this.releaseTurn(turnId);
      this.emit({
        type: "turn_failed",
        provider: this.provider,
        error: message,
        turnId,
      });
      throw error;
    } finally {
      closeRecipientTurn?.();
      // A delayed report owns no foreground lifecycle. Its completion must not
      // clear a newer turn admitted by a completion/failure listener.
      this.releaseTurn(turnId);
      if (harness) await harness.finish();
    }
  }

  async getRuntimeInfo(): Promise<AgentRuntimeInfo> {
    return {
      provider: this.provider,
      sessionId: this.id,
      model: this.options.model,
      modeId: this.modeId,
      thinkingOptionId: this.thinkingOptionId ?? null,
    };
  }

  async getAvailableModes(): Promise<AgentMode[]> {
    return HARNESS_PROVIDER_MODES;
  }

  async getCurrentMode(): Promise<string | null> {
    return this.modeId;
  }

  async setMode(modeId: string): Promise<void> {
    this.modeId = normalizeModeId(modeId);
    this.emit({
      type: "mode_changed",
      provider: this.provider,
      currentModeId: this.modeId,
      availableModes: HARNESS_PROVIDER_MODES,
    });
  }

  async setThinkingOption(thinkingOptionId: string | null): Promise<void> {
    this.thinkingOptionId = thinkingOptionId ?? undefined;
    this.emit({
      type: "thinking_option_changed",
      provider: this.provider,
      thinkingOptionId: this.thinkingOptionId ?? null,
    });
  }

  async setModel(modelId: string | null): Promise<void> {
    if (this.closed) throw new Error(`${this.providerId()} is unavailable`);
    if (this.activeTurn) throw new Error("Wait for the current turn before changing models.");
    if (!modelId || !this.options.changeModel) throw new Error("Model switching is unavailable.");
    await this.options.changeModel(modelId);
    this.options.model = modelId;
  }

  getPendingPermissions(): AgentPermissionRequest[] {
    return [...this.pendingPermissions.values()].map((entry) => entry.request);
  }

  async respondToPermission(requestId: string, response: AgentPermissionResponse): Promise<void> {
    const pending = this.pendingPermissions.get(requestId);
    if (!pending) return;
    this.pendingPermissions.delete(requestId);
    pending.resolve(response);
  }

  describePersistence(): AgentPersistenceHandle | null {
    return this.options.persistence ?? null;
  }

  async interrupt(): Promise<void> {
    this.abortController.abort();
    // A fresh controller lets the next turn run; the aborted one only stops the
    // in-flight request.
    this.abortController = new AbortController();
    for (const [id, pending] of this.pendingPermissions) {
      this.pendingPermissions.delete(id);
      pending.resolve({ behavior: "deny", message: "Canceled" });
    }
    await this.options.onInterrupt?.();
  }

  async close(): Promise<void> {
    if (this.closeComplete) return;
    if (this.closePromise) return this.closePromise;
    if (!this.closed) {
      this.closed = true;
      this.abortController.abort();
      for (const [id, pending] of this.pendingPermissions) {
        this.pendingPermissions.delete(id);
        pending.resolve({ behavior: "deny", message: "Session closed" });
      }
      this.listeners.clear();
      if (this.options.lifetimeSignal && this.lifetimeAbortHandler) {
        this.options.lifetimeSignal.removeEventListener("abort", this.lifetimeAbortHandler);
        this.lifetimeAbortHandler = undefined;
      }
    }
    this.closePromise = (async () => {
      try {
        await this.options.onClose?.();
        this.closeComplete = true;
      } finally {
        this.closePromise = undefined;
      }
    })();
    return this.closePromise;
  }
}
