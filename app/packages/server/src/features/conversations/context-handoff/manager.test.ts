import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import type {
  AgentClient,
  AgentPromptInput,
  AgentRunOptions,
  AgentRunResult,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
  SteerActiveTurnOptions,
} from "../../../server/agent/agent-sdk-types.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CodexProviderOptionsSchema } from "../../../server/agent/providers/codex/options.js";
import { ContextHandoffService, HANDOFF_NEXT, HANDOFF_STATE } from "./service.js";
import { HANDOFF_REQUEST } from "./summary.js";

function deferred() {
  let resolve!: () => void;
  let settled = false;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return {
    promise,
    resolve: () => {
      settled = true;
      resolve();
    },
    get settled() {
      return settled;
    },
  };
}
interface Controls {
  sourceRace?: "start" | "steer";
  entered: ReturnType<typeof deferred>;
  release: ReturnType<typeof deferred>;
  holdSuccessor?: boolean;
  order: string[];
}
const handoff =
  "<amble_handoff>Finish settings checks. Parser check passed. Keep review mode.</amble_handoff>";
/** Real manager lifecycle with an in-memory provider; no CLI/account/network execution. */
class FixtureSession implements AgentSession {
  readonly provider = "codex";
  readonly id = randomUUID();
  readonly capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: true,
    supportsMcpServers: false,
    supportsReasoningStream: false,
    supportsToolInvocations: false,
  };
  private listeners = new Set<(event: AgentStreamEvent) => void>();
  private turn: string | undefined;
  private turnCount = 0;
  get hasActiveTurn(): boolean {
    return Boolean(this.turn);
  }
  interruptCount = 0;
  constructor(
    readonly config: AgentSessionConfig,
    readonly continuation: boolean,
    private controls: Controls,
  ) {}
  subscribe(callback: (event: AgentStreamEvent) => void) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }
  private emit(event: AgentStreamEvent) {
    for (const listener of this.listeners) listener(event);
  }
  pressure(): void {
    this.emit({
      type: "usage_updated",
      provider: this.provider,
      usage: { contextWindowUsedTokens: 95, contextWindowMaxTokens: 100 },
    });
  }
  finish(text = "Continued successfully."): void {
    const turnId = this.turn;
    if (!turnId) return;
    this.turn = undefined;
    this.controls.order.push(this.continuation ? "successor-terminal" : "source-terminal");
    this.emit({
      type: "timeline",
      provider: this.provider,
      turnId,
      item: { type: "assistant_message", text },
    });
    this.emit({
      type: "turn_completed",
      provider: this.provider,
      turnId,
      usage: {
        contextWindowUsedTokens: this.continuation ? 10 : 95,
        contextWindowMaxTokens: 100,
      },
    });
  }
  async startTurn(prompt: AgentPromptInput, options?: AgentRunOptions) {
    options?.assertCanRun?.();
    const turnId = randomUUID();
    this.turn = turnId;
    const first = ++this.turnCount === 1;
    this.controls.order.push(this.continuation ? "successor-start" : "source-start");
    this.emit({ type: "turn_started", provider: this.provider, turnId });
    if (this.continuation && this.controls.holdSuccessor) return { turnId };
    if (!this.continuation && first && this.controls.sourceRace === "steer") {
      setImmediate(() =>
        this.emit({
          type: "usage_updated",
          provider: this.provider,
          turnId,
          usage: { contextWindowUsedTokens: 95, contextWindowMaxTokens: 100 },
        }),
      );
      return { turnId };
    }
    setImmediate(() => {
      const response = this.continuation ? "Continued successfully." : "PRIVATE previous response";
      this.finish(prompt === HANDOFF_REQUEST ? handoff : response);
      if (!this.continuation && first && this.controls.sourceRace === "start")
        this.controls.entered.resolve();
    });
    if (!this.continuation && first && this.controls.sourceRace === "start") {
      await this.controls.release.promise;
      this.controls.order.push("source-start-accepted");
    }
    return { turnId };
  }
  async steerActiveTurn(
    _prompt: AgentPromptInput,
    options: SteerActiveTurnOptions,
  ): Promise<{ status: "accepted" } | { status: "unavailable" }> {
    if (this.continuation || this.controls.sourceRace !== "steer") return { status: "unavailable" };
    expect(options.expectedTurnId).toBe(this.turn);
    this.controls.order.push("steer-entered");
    this.finish(handoff); // Terminal arrives before the provider accepts the steer.
    this.controls.entered.resolve();
    await this.controls.release.promise;
    this.controls.order.push("steer-accepted");
    return { status: "accepted" };
  }
  async run(): Promise<AgentRunResult> {
    throw new Error("Manager must use observed turns");
  }
  async *streamHistory(): AsyncGenerator<AgentStreamEvent> {}
  async getRuntimeInfo() {
    return {
      provider: this.provider,
      sessionId: this.id,
      model: "reported-model",
      thinkingOptionId: "high",
    };
  }
  async getAvailableModes() {
    return [{ id: "review", label: "Review" }];
  }
  async getCurrentMode() {
    return "review";
  }
  async setMode() {}
  getPendingPermissions() {
    return [];
  }
  async respondToPermission() {}
  describePersistence() {
    return { provider: this.provider, sessionId: this.id, nativeHandle: "native:" + this.id };
  }
  async interrupt() {
    this.interruptCount++;
    if (this.turn) {
      const turnId = this.turn;
      this.turn = undefined;
      this.emit({ type: "turn_canceled", provider: this.provider, turnId, reason: "user Stop" });
    }
  }
  async close() {
    this.listeners.clear();
  }
}

function fixture(
  input: Pick<Controls, "sourceRace" | "holdSuccessor"> & { reuseChat?: boolean } = {},
) {
  const controls: Controls = { ...input, entered: deferred(), release: deferred(), order: [] };
  const sessions: FixtureSession[] = [];
  const configs: AgentSessionConfig[] = [];
  let enabled = true;
  const client: AgentClient = {
    provider: "codex",
    capabilities: new FixtureSession({ provider: "codex", cwd: process.cwd() }, false, controls)
      .capabilities,
    async isAvailable() {
      return true;
    },
    async createSession(config) {
      configs.push(config);
      const session = new FixtureSession(config, sessions.length > 0, controls);
      sessions.push(session);
      return session;
    },
    async resumeSession() {
      throw new Error("Native resume must never be used for handoff");
    },
    async fetchCatalog() {
      return { models: [], modes: [{ id: "review", label: "Review" }] };
    },
  };
  const manager = new AgentManager({
    clients: { codex: client },
    logger: createTestLogger(),
    agentStreamCoalesceWindowMs: 0,
    providerDefinitions: {
      codex: {
        enabled: true,
        cliAccountSource: "codex",
        cliAccountKey: "selected-account",
        validateOptions: (options) =>
          options === undefined ? undefined : CodexProviderOptionsSchema.parse(options),
      },
    },
  });
  const service = new ContextHandoffService({
    manager,
    enabled: () => enabled,
    reuseChat: () => input.reuseChat === true,
    authorize: async () => undefined,
    assertAuthority: () => undefined,
    runOptions: () => ({}),
    report: vi.fn(),
  });
  return {
    manager,
    service,
    sessions,
    configs,
    controls,
    reuseChat: input.reuseChat === true,
    disable: () => {
      enabled = false;
      service.configurationChanged();
    },
    async close() {
      controls.release.resolve();
      service.close();
      await service.settled();
      manager.prepareForShutdown();
      for (const agent of manager.listAgents()) await manager.closeAgent(agent.id);
      await manager.flushForShutdown();
    },
  };
}

test.each([undefined, "start", "steer"] as const)(
  "same chat preserves identity/history with fresh context after %s ordering",
  async (sourceRace) => {
    const f = fixture({ reuseChat: true, sourceRace });
    try {
      const source = await f.manager.createAgent(
        { provider: "codex", cwd: process.cwd(), model: "configured", title: "Retained title" },
        undefined,
        { workspaceId: "workspace" },
      );
      const run = f.manager.runAgent(source.id, "PRIVATE original instruction", {
        clientMessageId: randomUUID(),
        taskMode: "plan",
      });
      if (sourceRace) {
        await vi.waitFor(() => expect(f.controls.entered.settled).toBe(true));
        f.controls.release.resolve();
      }
      await run;
      await f.service.settled();
      await vi.waitFor(() =>
        expect(f.manager.getAgent(source.id)?.labels[HANDOFF_STATE]).toBe("continued_here"),
      );
      await vi.waitFor(() => expect(f.manager.getAgent(source.id)?.lifecycle).toBe("idle"));
      expect(f.manager.listAgents()).toHaveLength(1);
      const current = f.manager.getAgent(source.id)!;
      expect(current.config.title).toBe("Retained title");
      expect(current.workspaceId).toBe(source.workspaceId);
      expect(current.createdAt).toEqual(source.createdAt);
      expect(current.persistence?.nativeHandle).not.toBe(source.persistence?.nativeHandle);
      expect(current.labels[HANDOFF_NEXT]).toBeUndefined();
      expect(f.sessions).toHaveLength(2);
      const history = await f.manager.getTimeline(source.id);
      expect(history).toContainEqual(
        expect.objectContaining({ type: "user_message", text: "PRIVATE original instruction" }),
      );
      const continuation = history.findLast((item) => item.type === "user_message")!;
      expect(continuation).toMatchObject({ type: "user_message", taskMode: "plan" });
      if (continuation.type !== "user_message") throw new Error("Missing continuation");
      expect(continuation.text).toContain("Finish settings checks.");
      expect(continuation.text).not.toContain("PRIVATE");
      expect(f.sessions[0]!.interruptCount).toBe(0);
      expect(current.lastUsage?.contextWindowUsedTokens).toBe(10);
    } finally {
      await f.close();
    }
  },
  15_000,
);
async function begin(f: ReturnType<typeof fixture>) {
  const source = await f.manager.createAgent(
    {
      provider: "codex",
      cwd: process.cwd(),
      modeId: "review",
      providerOptions: { sandbox_mode: "read-only", web_search: "disabled" },
    },
    undefined,
    { workspaceId: "workspace" },
  );
  const run = f.manager.runAgent(source.id, "PRIVATE original instruction", {
    clientMessageId: randomUUID(),
    taskMode: "plan",
  });
  if (f.controls.sourceRace) {
    await vi.waitFor(() => expect(f.controls.entered.settled).toBe(true), { timeout: 5_000 });
    f.controls.release.resolve();
  }
  await run;
  await f.service.settled();
  await vi.waitFor(() =>
    expect(f.manager.getAgent(source.id)?.labels[HANDOFF_STATE]).toBe(
      f.reuseChat ? "continued_here" : "continued",
    ),
  );
  return {
    source: f.manager.getAgent(source.id)!,
    successorId: f.reuseChat ? source.id : f.manager.getAgent(source.id)!.labels[HANDOFF_NEXT]!,
  };
}
async function checkFreshHistory(
  f: ReturnType<typeof fixture>,
  sourceId: string,
  successorId: string,
) {
  const source = f.manager.getAgent(sourceId)!;
  const successor = f.manager.getAgent(successorId)!;
  expect(f.sessions).toHaveLength(2);
  expect(f.configs[1]).toMatchObject({
    provider: "codex",
    model: "reported-model",
    thinkingOptionId: "high",
    modeId: "review",
    providerOptions: { sandbox_mode: "read-only", web_search: "disabled" },
  });
  expect(successor.persistence?.sessionId).not.toBe(source.persistence?.sessionId);
  expect(successor.persistence?.nativeHandle).not.toBe(source.persistence?.nativeHandle);
  expect(successor.workspaceId).toBe(source.workspaceId);
  expect(successor.owner).toBeUndefined();
  expect(await f.manager.getTimeline(source.id)).toContainEqual(
    expect.objectContaining({ type: "user_message", text: "PRIVATE original instruction" }),
  );
  const firstPrompt = (await f.manager.getTimeline(successorId)).find(
    (item) => item.type === "user_message",
  );
  expect(firstPrompt).toMatchObject({ type: "user_message", taskMode: "plan" });
  if (firstPrompt?.type !== "user_message") throw new Error("Missing continuation prompt");
  expect(firstPrompt.text).toContain("Finish settings checks.");
  expect(firstPrompt.text).not.toContain("PRIVATE");
  expect(firstPrompt.text).not.toContain(source.persistence!.nativeHandle!);
  expect(source.lifecycle).toBe("idle");
  expect(f.sessions[0]!.interruptCount).toBe(0);
}

test.each([undefined, "start", "steer"] as const)(
  "real manager handles %s acceptance ordering with a fresh summary-only session",
  async (sourceRace) => {
    const f = fixture({ sourceRace });
    try {
      const { source, successorId } = await begin(f);
      await vi.waitFor(() => expect(f.manager.getAgent(successorId)?.lifecycle).toBe("idle"));
      await checkFreshHistory(f, source.id, successorId);
      if (sourceRace === "start")
        expect(f.controls.order.indexOf("source-terminal")).toBeLessThan(
          f.controls.order.indexOf("source-start-accepted"),
        );
      if (sourceRace === "steer")
        expect(f.controls.order.indexOf("source-terminal")).toBeLessThan(
          f.controls.order.indexOf("steer-accepted"),
        );
    } finally {
      await f.close();
    }
  },
  15_000,
);

test("new foreground input supersedes a renewal before native close without changing its lifecycle", async () => {
  const f = fixture({ sourceRace: "steer" });
  f.disable();
  const entered = deferred();
  const release = deferred();
  try {
    const source = await f.manager.createAgent(
      { provider: "codex", cwd: process.cwd() },
      undefined,
      { workspaceId: "workspace" },
    );
    Object.assign(f.sessions[0]!, {
      getIdleRuntimeReleaseSafety: async () => {
        entered.resolve();
        await release.promise;
        return "safe" as const;
      },
    });
    const renewal = f.manager.renewAgentContext(source.id, {}, () => {});
    void renewal.catch(() => {});
    await entered.promise;
    const run = f.manager.runAgent(source.id, "New foreground work");
    await vi.waitFor(() => expect(f.manager.getAgent(source.id)?.lifecycle).toBe("running"));
    release.resolve();
    await expect(renewal).rejects.toThrow("CONTEXT_HANDOFF_CANCELED");
    expect(f.manager.getAgent(source.id)?.lifecycle).toBe("running");
    expect(f.sessions).toHaveLength(1);
    f.sessions[0]!.finish("Finished foreground work");
    await run;
  } finally {
    release.resolve();
    await f.close();
  }
}, 15_000);

test("native close reserves the idle chat until its fresh session is registered", async () => {
  const f = fixture();
  f.disable();
  const entered = deferred();
  const release = deferred();
  try {
    const source = await f.manager.createAgent(
      { provider: "codex", cwd: process.cwd() },
      undefined,
      { workspaceId: "workspace" },
    );
    const originalClose = f.sessions[0]!.close.bind(f.sessions[0]);
    vi.spyOn(f.sessions[0]!, "close").mockImplementationOnce(async () => {
      entered.resolve();
      await release.promise;
      await originalClose();
    });
    const renewal = f.manager.renewAgentContext(source.id, {}, () => {});
    await entered.promise;
    await expect(f.manager.runAgent(source.id, "Concurrent input")).rejects.toThrow(
      "refreshing its context",
    );
    release.resolve();
    await renewal;
    expect(f.sessions).toHaveLength(2);
    expect(f.manager.getAgent(source.id)?.lifecycle).toBe("idle");
  } finally {
    release.resolve();
    await f.close();
  }
}, 15_000);

test("reported native background work prevents a context rotation", async () => {
  const f = fixture();
  f.disable();
  try {
    const source = await f.manager.createAgent(
      { provider: "codex", cwd: process.cwd() },
      undefined,
      { workspaceId: "workspace" },
    );
    Object.assign(f.sessions[0]!, { getIdleRuntimeReleaseSafety: async () => "busy" });
    await expect(f.manager.renewAgentContext(source.id, {}, () => {})).rejects.toThrow(
      "CONTEXT_HANDOFF_CANCELED",
    );
    expect(f.manager.getAgent(source.id)?.session).toBe(f.sessions[0]);
    expect(f.manager.getAgent(source.id)?.lifecycle).toBe("idle");
    expect(f.sessions).toHaveLength(1);
  } finally {
    await f.close();
  }
});

test("same chat can renew again at the next context limit", async () => {
  const f = fixture({ reuseChat: true });
  try {
    const { source } = await begin(f);
    await vi.waitFor(() => expect(f.manager.getAgent(source.id)?.lifecycle).toBe("idle"));
    f.sessions[1]!.pressure();
    await vi.waitFor(() => expect(f.sessions).toHaveLength(3));
    await f.service.settled();
    await vi.waitFor(() => expect(f.manager.getAgent(source.id)?.lifecycle).toBe("idle"));
    expect(f.manager.listAgents()).toHaveLength(1);
    expect(f.manager.getAgent(source.id)?.labels[HANDOFF_STATE]).toBe("continued_here");
    expect(await f.manager.getTimeline(source.id)).toContainEqual(
      expect.objectContaining({ text: "PRIVATE original instruction" }),
    );
  } finally {
    await f.close();
  }
}, 15_000);

test("same-chat continuation keeps Stop and new input after handoff is disabled", async () => {
  const f = fixture({ reuseChat: true, holdSuccessor: true });
  try {
    const { source } = await begin(f);
    f.disable();
    await f.manager.cancelAgentRun(source.id);
    expect(f.manager.getAgent(source.id)?.lifecycle).toBe("idle");
    const run = f.manager.runAgent(source.id, "New input", { clientMessageId: randomUUID() });
    await vi.waitFor(() => expect(f.sessions[1]!.hasActiveTurn).toBe(true));
    f.sessions[1]!.finish("Finished new input");
    expect((await run).finalText).toBe("Finished new input");
    expect(f.manager.listAgents()).toHaveLength(1);
  } finally {
    await f.close();
  }
}, 15_000);

test("admitted successor Stop and new input remain independent after predecessor opt-out", async () => {
  const f = fixture({ holdSuccessor: true });
  try {
    const { source, successorId } = await begin(f);
    expect(f.manager.getAgent(successorId)?.lifecycle).toBe("running");
    f.disable();
    await f.manager.updateAgentMetadata(source.id, {
      labels: { [HANDOFF_STATE]: "canceled", personal: "new user label" },
    });
    await f.manager.cancelAgentRun(successorId);
    expect(f.manager.getAgent(successorId)?.lifecycle).toBe("idle");
    expect(f.sessions[1]!.interruptCount).toBe(1);
    const run = f.manager.runAgent(successorId, "New independent input", {
      clientMessageId: randomUUID(),
    });
    await vi.waitFor(() => expect(f.sessions[1]!.hasActiveTurn).toBe(true));
    f.sessions[1]!.finish("Independent input completed.");
    expect((await run).finalText).toContain("Independent input completed.");
    await checkFreshHistory(f, source.id, successorId);
    expect(f.manager.getAgent(source.id)?.labels.personal).toBe("new user label");
    expect(await f.manager.getTimeline(successorId)).toContainEqual(
      expect.objectContaining({ type: "user_message", text: "New independent input" }),
    );
  } finally {
    await f.close();
  }
}, 15_000);
