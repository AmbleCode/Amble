import { afterEach, expect, test, vi } from "vitest";
import type { AgentManagerEvent, ManagedAgent } from "../../../server/agent/agent-manager.js";
import type {
  AgentRunOptions,
  AgentRunResult,
  AgentStreamEvent,
  AgentTimelineItem,
  SteerResult,
} from "../../../server/agent/agent-sdk-types.js";
import {
  ContextHandoffService,
  HANDOFF_NEXT,
  HANDOFF_PREVIOUS,
  HANDOFF_STATE,
  type ContextHandoffDependencies,
} from "./service.js";
import {
  HANDOFF_ACCEPT,
  HANDOFF_ASSIGNMENTS,
  HANDOFF_PENDING,
  HANDOFF_PLAN,
  HANDOFF_SUMMARY,
  HANDOFF_SUGGESTION,
  HANDOFF_SUGGESTION_DISMISSED,
  HANDOFF_SUGGESTION_ID,
} from "./contracts.js";
import { HANDOFF_REQUEST } from "./summary.js";

const usage = { contextWindowUsedTokens: 90, contextWindowMaxTokens: 100 };
const summary =
  "<lyre_handoff>Objective: finish the change. Already tested the parser. Next: verify settings.</lyre_handoff>";
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture(options: { reuseChat?: boolean } = {}) {
  const source = {
    id: "original",
    session: {},
    provider: "codex",
    cwd: "/approved",
    workspaceId: "workspace",
    config: {
      provider: "codex",
      cwd: "/approved",
      model: "old",
      title: "Feature",
      thinkingOptionId: "old-thinking",
      providerOptions: { account: "selected" },
      systemPrompt: "retained",
      toolPolicy: { denied: ["danger"] },
    },
    runtimeInfo: {
      provider: "codex",
      sessionId: "native-original",
      model: "resolved",
      thinkingOptionId: "high",
    },
    currentModeId: "review",
    labels: {
      personal: "keep",
      "amble.open-agent-tab.desktop": "1",
      "paseo.open-agent-tab.desktop": "1",
    },
    lifecycle: "idle",
    pendingPermissions: new Map(),
    activeTurnId: null,
    lastUsage: usage,
  } as unknown as ManagedAgent;
  const agents = new Map([[source.id, source]]);
  const originalHistory = [
    {
      type: "user_message",
      text: "PRIVATE transcript",
      taskMode: "plan",
      clientMessageId: "original-input",
    },
  ] as AgentTimelineItem[];
  const listeners = new Set<(event: AgentManagerEvent) => void>();
  const emit = (event: AgentStreamEvent, id = source.id) => {
    for (const listener of listeners) listener({ type: "agent_stream", agentId: id, event });
  };
  let enabled = true;
  let denied = false;
  let handoffText = summary;
  const result = (): AgentRunResult => ({
    sessionId: "native-original",
    finalText: handoffText,
    timeline: originalHistory,
  });
  const manager = {
    subscribe: vi.fn((listener: (event: AgentManagerEvent) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    // Real AgentManager returns cloned snapshots; never rely on object identity.
    getAgent: vi.fn((id: string) => {
      const agent = agents.get(id);
      return agent ? { ...agent } : undefined;
    }),
    getTimeline: vi.fn(() => originalHistory),
    listAgents: vi.fn(() => Array.from(agents.values(), (agent) => ({ ...agent }))),
    hasInFlightRun: vi.fn(() => false),
    steerAgentRun: vi.fn(
      async (_id: string, _text: unknown, runOptions?: AgentRunOptions): Promise<SteerResult> => {
        runOptions?.assertCanRun?.();
        return { status: "unavailable" as const };
      },
    ),
    runAgent: vi.fn(async (id: string, text: unknown, runOptions?: AgentRunOptions) => {
      runOptions?.assertCanRun?.();
      if (id !== source.id || String(text).includes("Continue the user's task from this handoff"))
        emit({ type: "turn_started", provider: "codex", turnId: "continuing" }, id);
      return result();
    }),
    getLastAssistantMessage: vi.fn(async () => handoffText),
    renewAgentContext: vi.fn(
      async (
        id: string,
        _overrides: unknown,
        assertCanRenew: () => void,
      ): Promise<ManagedAgent> => {
        assertCanRenew();
        const agent = agents.get(id)!;
        Object.assign(agent, { session: {}, lastUsage: undefined });
        return { ...agent };
      },
    ),
    createAgent: vi.fn(
      async (
        config: ManagedAgent["config"],
        id: string,
        createOptions: {
          labels: Record<string, string>;
          owner?: ManagedAgent["owner"];
          workspaceId?: string;
        },
      ) => {
        const successor = {
          ...source,
          id,
          config,
          labels: createOptions.labels,
          owner: createOptions.owner,
          workspaceId: createOptions.workspaceId,
          session: {},
          lastUsage: undefined,
        } as ManagedAgent;
        agents.set(id, successor);
        return { ...successor };
      },
    ),
    updateAgentMetadata: vi.fn(
      async (id: string, metadataOptions: { labels: Record<string, string> }) => {
        const agent = agents.get(id)!;
        agent.labels = { ...agent.labels, ...metadataOptions.labels };
        for (const listener of listeners) listener({ type: "agent_state", agent: { ...agent } });
        return { ...agent };
      },
    ),
  };
  const dependencies: ContextHandoffDependencies = {
    manager: manager as unknown as ContextHandoffDependencies["manager"],
    enabled: () => enabled,
    ...(options.reuseChat ? { reuseChat: () => true } : {}),
    authorize: vi.fn(async () => {
      if (denied) throw new Error("CONTEXT_HANDOFF_DENIED");
    }),
    assertAuthority: vi.fn(() => {
      if (denied) throw new Error("CONTEXT_HANDOFF_DENIED");
    }),
    runOptions: vi.fn(() => ({ remoteExecutionActor: { kind: "owner" as const } })),
    report: vi.fn(),
  };
  const service = new ContextHandoffService(dependencies);
  return {
    source,
    agents,
    originalHistory,
    listeners,
    manager,
    dependencies,
    service,
    emit,
    disable: () => {
      enabled = false;
      service.configurationChanged();
    },
    deny: () => {
      denied = true;
    },
    trigger: () => emit({ type: "usage_updated", usage, provider: "codex" }),
    complete: () => {
      const turnId = source.activeTurnId ?? undefined;
      Object.assign(source, { lifecycle: "idle", activeTurnId: null });
      emit({ type: "turn_completed", provider: "codex", turnId });
    },
    completePlanTurn: (turnId = "turn-1") => {
      Object.assign(source, { lifecycle: "idle", activeTurnId: null });
      emit({ type: "turn_completed", provider: "codex", turnId });
    },
    acceptSuggestion: () => {
      const id = source.labels[HANDOFF_SUGGESTION_ID]!;
      const agent = agents.get(source.id)!;
      agent.labels = { ...agent.labels, [HANDOFF_ACCEPT]: id };
      for (const listener of listeners) listener({ type: "agent_state", agent: { ...agent } });
    },
    withheldUsage: () => {
      source.lastUsage = { inputTokens: 100_000 };
    },
    setHandoffSummary: (text: string) => {
      handoffText = text;
    },
  };
}
const fixtures: ReturnType<typeof fixture>[] = [];
afterEach(async () => {
  for (const f of fixtures.splice(0)) {
    f.service.close();
    await f.service.settled();
  }
});
function setup(options: { reuseChat?: boolean } = {}) {
  const f = fixture(options);
  fixtures.push(f);
  return f;
}

test("unowned local Owner transfers only a summary into a fresh configured agent once", async () => {
  const f = setup();
  const before = structuredClone(f.originalHistory);
  f.trigger();
  f.trigger();
  await f.service.settled();
  f.complete();
  await f.service.settled();
  expect(f.manager.createAgent).toHaveBeenCalledTimes(1);
  const [config, successorId, options] = f.manager.createAgent.mock.calls[0]!;
  expect(config).toMatchObject({
    provider: "codex",
    cwd: "/approved",
    model: "resolved",
    thinkingOptionId: "high",
    modeId: "review",
    providerOptions: { account: "selected" },
    systemPrompt: "retained",
  });
  expect(options).toMatchObject({
    workspaceId: "workspace",
    owner: undefined,
    labels: { personal: "keep", [HANDOFF_PREVIOUS]: "original" },
  });
  expect(options.labels["amble.open-agent-tab.desktop"]).toBeUndefined();
  expect(options.labels["paseo.open-agent-tab.desktop"]).toBeUndefined();
  expect(f.source.labels).toMatchObject({
    [HANDOFF_STATE]: "continued",
    [HANDOFF_NEXT]: successorId,
  });
  expect(f.manager.runAgent.mock.calls[0]?.slice(0, 2)).toEqual(["original", HANDOFF_REQUEST]);
  const continuation = f.manager.runAgent.mock.calls[1]!;
  expect(continuation[0]).toBe(successorId);
  expect(continuation[1]).toContain("Next: verify settings.");
  expect(continuation[1]).not.toContain("PRIVATE transcript");
  expect(continuation[1]).not.toContain("native-original");
  expect(continuation[2]).toMatchObject({
    taskMode: "plan",
    remoteExecutionActor: { kind: "owner" },
  });
  f.disable();
  f.deny(); // Source opt-out no longer owns an admitted successor.
  expect(() => continuation[2]?.assertCanRun?.()).toThrow("CONTEXT_HANDOFF_DENIED"); // Creator's live authority still does.
  expect(f.originalHistory).toEqual(before);
  expect(f.source.lifecycle).toBe("idle");
});

test("steering terminal delivery may precede its acceptance promise", async () => {
  const f = setup();
  Object.assign(f.source, { lifecycle: "running", activeTurnId: "original-turn" });
  const steering = deferred<{ status: "accepted" }>();
  f.manager.steerAgentRun.mockImplementationOnce(async () => {
    f.complete();
    return steering.promise;
  });
  f.trigger();
  await vi.waitFor(() => expect(f.manager.steerAgentRun).toHaveBeenCalledOnce());
  steering.resolve({ status: "accepted" });
  await f.service.settled();
  expect(f.manager.createAgent).toHaveBeenCalledOnce();
  expect(f.manager.runAgent).toHaveBeenCalledOnce(); // Only successor; summary arrived on original turn.
});

test("explicit runtime model/thinking reset never restores a stale configured selection", async () => {
  const f = setup();
  Object.assign(f.source.runtimeInfo!, { model: null, thinkingOptionId: null });
  f.trigger();
  await f.service.settled();
  const config = f.manager.createAgent.mock.calls[0]?.[0];
  expect(config?.model).toBeUndefined();
  expect(config?.thinkingOptionId).toBeUndefined();
});

test("unsupported steering waits for a successful terminal without interrupting", async () => {
  const f = setup();
  Object.assign(f.source, { lifecycle: "running", activeTurnId: "turn" });
  f.trigger();
  await f.service.settled();
  f.emit({ type: "timeline", provider: "codex", item: f.originalHistory[0]! });
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.manager.createAgent).not.toHaveBeenCalled();
  f.emit({ type: "turn_failed", provider: "codex", turnId: "stale", error: "old failure" });
  f.complete();
  await f.service.settled();
  expect(f.manager.runAgent).toHaveBeenCalledTimes(2);
});

test.each(["disable", "stop", "new input", "label cancel", "revocation", "dispose"])(
  "%s abandons a waiting handoff without a new agent",
  async (action) => {
    const f = setup();
    Object.assign(f.source, {
      lifecycle: "running",
      activeTurnId: "turn",
      owner: { kind: "device", principalId: "device" },
    });
    f.trigger();
    await f.service.settled();
    if (action === "disable") f.disable();
    if (action === "stop")
      f.emit({ type: "turn_canceled", provider: "codex", turnId: "turn", reason: "user" });
    if (action === "new input")
      f.emit({
        type: "timeline",
        provider: "codex",
        item: { type: "user_message", text: "new instruction", clientMessageId: "new" },
      });
    if (action === "label cancel") f.source.labels[HANDOFF_STATE] = "canceled";
    if (action === "revocation") {
      f.service.revokePrincipal("device");
      f.deny();
    }
    if (action === "dispose") f.service.close();
    f.complete();
    await f.service.settled();
    expect(f.manager.createAgent).not.toHaveBeenCalled();
    expect(f.manager.runAgent).not.toHaveBeenCalled();
  },
);

test("own accepted steer echoes do not cancel handoff", async () => {
  const f = setup();
  Object.assign(f.source, { lifecycle: "running", activeTurnId: "turn" });
  f.manager.steerAgentRun.mockImplementationOnce(async (_id, _text, options) => {
    f.emit({
      type: "timeline",
      provider: "codex",
      item: {
        type: "user_message",
        text: HANDOFF_REQUEST,
        clientMessageId: options?.clientMessageId,
      },
    });
    return { status: "accepted" };
  });
  f.trigger();
  await f.service.settled();
  f.complete();
  await f.service.settled();
  expect(f.manager.createAgent).toHaveBeenCalledOnce();
});

test.each(["complete", "invalid"])(
  "%s summary never creates a successor or retries on duplicate usage",
  async (kind) => {
    const f = setup();
    f.manager.runAgent.mockResolvedValueOnce({
      sessionId: "native-original",
      finalText: kind === "complete" ? "<lyre_task_complete/> Done" : "unparseable",
      timeline: [],
    });
    f.trigger();
    await f.service.settled();
    f.trigger();
    await f.service.settled();
    expect(f.manager.createAgent).not.toHaveBeenCalled();
    expect(f.manager.runAgent).toHaveBeenCalledOnce();
    expect(f.source.labels[HANDOFF_STATE]).toBe(kind === "complete" ? "complete" : "failed");
  },
);

test("revocation during creation retains both histories but prevents continuation", async () => {
  const f = setup();
  const create = f.manager.createAgent.getMockImplementation()!;
  f.manager.createAgent.mockImplementationOnce(async (...args) => {
    const successor = await create(...args);
    f.deny();
    return successor;
  });
  f.trigger();
  await f.service.settled();
  expect(f.manager.createAgent).toHaveBeenCalledOnce();
  expect(f.manager.runAgent).toHaveBeenCalledOnce();
  expect(f.agents.size).toBe(2);
  expect(f.source.labels[HANDOFF_STATE]).toBe("failed");
  f.trigger();
  await f.service.settled();
  expect(f.manager.createAgent).toHaveBeenCalledOnce();
});

test("a permission-mode change while creation yields cannot start the stale mode", async () => {
  const f = setup();
  const create = f.manager.createAgent.getMockImplementation()!;
  f.manager.createAgent.mockImplementationOnce(async (...args) => {
    const successor = await create(...args);
    f.source.currentModeId = "new-restricted-mode";
    return successor;
  });
  f.trigger();
  await f.service.settled();
  expect(f.manager.createAgent).toHaveBeenCalledOnce();
  expect(f.manager.runAgent).toHaveBeenCalledOnce(); // Summary only; retained successor stays unadmitted.
  expect(f.source.labels[HANDOFF_STATE]).toBe("canceled");
});

test("restart converts ambiguous durable intent into review without replaying a run", async () => {
  const f = setup();
  f.service.close();
  f.source.labels = { [HANDOFF_STATE]: "creating", [HANDOFF_NEXT]: "retained-successor" };
  const restored = new ContextHandoffService(f.dependencies);
  await restored.settled();
  f.trigger();
  await restored.settled();
  expect(f.source.labels).toEqual({
    [HANDOFF_STATE]: "failed",
    [HANDOFF_NEXT]: "retained-successor",
  });
  expect(f.manager.createAgent).not.toHaveBeenCalled();
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  restored.close();
});

test("successor admission failure keeps a linked idle agent and never creates twice", async () => {
  const f = setup();
  f.manager.runAgent.mockImplementation(async (id, _text, options) => {
    options?.assertCanRun?.();
    if (id !== "original") throw new Error("provider failed with private details");
    return { sessionId: "native-original", finalText: summary, timeline: [] };
  });
  f.trigger();
  await f.service.settled();
  await vi.waitFor(() => expect(f.source.labels[HANDOFF_STATE]).toBe("failed"));
  expect(f.dependencies.report).toHaveBeenCalledWith(
    "CONTEXT_HANDOFF_CONTINUATION_FAILED",
    f.source.labels[HANDOFF_NEXT],
  );
  expect(f.agents.size).toBe(2);
  f.trigger();
  await f.service.settled();
  expect(f.manager.createAgent).toHaveBeenCalledOnce();
});

test.each(["internal", "cross-host", "daemon", "child", "legacy", "unknown usage", "off"])(
  "leaves %s lifecycle alone",
  async (kind) => {
    const f = setup();
    if (kind === "internal") f.source.internal = true;
    if (kind === "cross-host") f.source.crossHostLocalWorker = true;
    if (kind === "daemon")
      f.source.owner = { kind: "daemon", daemonId: "host", executionId: "scheduled" };
    if (kind === "child") f.source.labels["amble.parent-agent-id"] = "parent";
    if (kind === "legacy") f.source.workspaceId = undefined;
    if (kind === "unknown usage") f.source.lastUsage = { inputTokens: 100_000 };
    if (kind === "off") f.disable();
    f.trigger();
    await f.service.settled();
    expect(f.manager.runAgent).not.toHaveBeenCalled();
    expect(f.manager.createAgent).not.toHaveBeenCalled();
  },
);

const structuredSummary = `<lyre_handoff>Objective: finish the feature.
Plan:
- summarize the boundary
Assignments:
- worker: notice
Pending checks:
- compact browser flow</lyre_handoff>`;

test("records a research boundary suggestion without dispatching or renewing", async () => {
  const f = setup();
  f.withheldUsage();
  f.completePlanTurn();
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("research-to-implementation");
  expect(f.source.labels[HANDOFF_SUGGESTION_ID]).toBeTruthy();
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.manager.renewAgentContext).not.toHaveBeenCalled();
  expect(f.manager.createAgent).not.toHaveBeenCalled();
});

test("duplicate completed turns keep one suggestion and one label write", async () => {
  const f = setup();
  f.withheldUsage();
  f.completePlanTurn("turn-1");
  f.completePlanTurn("turn-1");
  await f.service.settled();
  const writes = f.manager.updateAgentMetadata.mock.calls.filter(
    ([, patch]) => patch.labels[HANDOFF_SUGGESTION] === "research-to-implementation",
  );
  expect(writes).toHaveLength(1);
  expect(f.source.labels[HANDOFF_SUGGESTION_ID]).toBe("research-to-implementation|turn-1|||plan");
});

test("unknown usage never triggers the automatic handoff but explicit boundaries still suggest", async () => {
  const f = setup();
  f.withheldUsage();
  f.trigger();
  await f.service.settled();
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBeUndefined();
  f.completePlanTurn();
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("research-to-implementation");
});

test("a task-complete turn never suggests another handoff", async () => {
  const f = setup();
  f.withheldUsage();
  f.originalHistory.push({
    type: "assistant_message",
    text: "<lyre_task_complete/> Finished the requested work.",
  });
  f.completePlanTurn();
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBeUndefined();
  expect(f.manager.runAgent).not.toHaveBeenCalled();
});

test("a completed milestone or review suggests milestone-review", async () => {
  const f = setup();
  f.withheldUsage();
  f.originalHistory[0] = {
    type: "user_message",
    text: "review the change",
    taskMode: "debug",
    clientMessageId: "review-input",
  };
  f.completePlanTurn();
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("milestone-review");
});

test("provider compaction timeline items never create or renew a handoff", async () => {
  const f = setup();
  f.withheldUsage();
  f.originalHistory[0] = {
    type: "user_message",
    text: "ordinary work",
    taskMode: "agent",
    clientMessageId: "ordinary-input",
  };
  f.emit({
    type: "timeline",
    provider: "codex",
    item: { type: "compaction", status: "completed" },
  });
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBeUndefined();
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.manager.renewAgentContext).not.toHaveBeenCalled();
});

test.each(["new input", "stop", "disable", "revocation"])(
  "%s clears an unaccepted suggestion without dispatching",
  async (action) => {
    const f = setup();
    f.source.owner = { kind: "device", principalId: "device" };
    f.withheldUsage();
    f.completePlanTurn();
    await f.service.settled();
    expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("research-to-implementation");
    if (action === "new input")
      f.emit({
        type: "timeline",
        provider: "codex",
        item: { type: "user_message", text: "new instruction", clientMessageId: "new" },
      });
    if (action === "stop")
      f.emit({ type: "turn_canceled", provider: "codex", turnId: "turn-1", reason: "user" });
    if (action === "disable") f.disable();
    if (action === "revocation") f.service.revokePrincipal("device");
    await f.service.settled();
    expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("");
    expect(f.source.labels[HANDOFF_SUGGESTION_ID]).toBe("");
    expect(f.manager.runAgent).not.toHaveBeenCalled();
    expect(f.manager.renewAgentContext).not.toHaveBeenCalled();
  },
);

test("a pending permission decision blocks a boundary suggestion", async () => {
  const f = setup();
  f.withheldUsage();
  f.source.pendingPermissions.set("ask", {} as never);
  f.completePlanTurn();
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBeUndefined();
});

test("a running managed child blocks a boundary suggestion", async () => {
  const f = setup();
  f.withheldUsage();
  f.agents.set("child", {
    ...f.source,
    id: "child",
    labels: { "amble.parent-agent-id": "original" },
    lifecycle: "running",
  } as ManagedAgent);
  f.completePlanTurn();
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBeUndefined();
});

test("a dismissed boundary is not suggested again for the same evidence", async () => {
  const f = setup();
  f.withheldUsage();
  f.completePlanTurn("turn-1");
  await f.service.settled();
  const id = f.source.labels[HANDOFF_SUGGESTION_ID]!;
  f.source.labels = {
    ...f.source.labels,
    [HANDOFF_SUGGESTION]: "",
    [HANDOFF_SUGGESTION_ID]: "",
    [HANDOFF_SUGGESTION_DISMISSED]: id,
  };
  f.completePlanTurn("turn-1");
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("");
  expect(f.manager.runAgent).not.toHaveBeenCalled();
});

test("a denied project change never dispatches or renews an accepted suggestion", async () => {
  const f = setup();
  f.withheldUsage();
  f.completePlanTurn();
  await f.service.settled();
  f.deny();
  f.acceptSuggestion();
  await f.service.settled();
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.manager.renewAgentContext).not.toHaveBeenCalled();
  expect(f.dependencies.authorize).toHaveBeenCalled();
  expect(f.source.labels[HANDOFF_STATE]).toBe("failed");
});

test("acceptance while a tool or permission decision is pending does not renew", async () => {
  const f = setup();
  f.withheldUsage();
  f.completePlanTurn();
  await f.service.settled();
  f.source.pendingPermissions.set("ask", {} as never);
  f.acceptSuggestion();
  await f.service.settled();
  expect(f.source.labels[HANDOFF_ACCEPT]).toBe("");
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("research-to-implementation");
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.manager.renewAgentContext).not.toHaveBeenCalled();
});

test("acceptance while a run is still in flight does not renew", async () => {
  const f = setup();
  f.withheldUsage();
  f.completePlanTurn();
  await f.service.settled();
  f.manager.hasInFlightRun.mockReturnValue(true);
  f.acceptSuggestion();
  await f.service.settled();
  expect(f.source.labels[HANDOFF_ACCEPT]).toBe("");
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("research-to-implementation");
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.manager.renewAgentContext).not.toHaveBeenCalled();
});

test("an accepted boundary enters the existing authorized same-chat path", async () => {
  const f = setup({ reuseChat: true });
  f.setHandoffSummary(structuredSummary);
  f.withheldUsage();
  f.completePlanTurn("turn-1");
  await f.service.settled();
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("research-to-implementation");
  f.acceptSuggestion();
  await f.service.settled();
  await vi.waitFor(() => expect(f.source.labels[HANDOFF_STATE]).toBe("continued_here"));
  expect(f.dependencies.authorize).toHaveBeenCalled();
  expect(f.manager.renewAgentContext).toHaveBeenCalledOnce();
  expect(f.manager.runAgent).toHaveBeenCalledTimes(2);
  expect(f.manager.runAgent.mock.calls[0]?.slice(0, 2)).toEqual(["original", HANDOFF_REQUEST]);
  expect(f.manager.runAgent.mock.calls[1]?.[1]).toContain("Assignments:");
  expect(f.source.labels[HANDOFF_SUMMARY]).toContain("Objective: finish the feature.");
  expect(f.source.labels[HANDOFF_PLAN]).toContain("summarize the boundary");
  expect(f.source.labels[HANDOFF_ASSIGNMENTS]).toContain("worker: notice");
  expect(f.source.labels[HANDOFF_PENDING]).toContain("compact browser flow");
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("");
});

test("dismissing and then accepting the same stale identity does nothing", async () => {
  const f = setup();
  f.withheldUsage();
  f.completePlanTurn("turn-1");
  await f.service.settled();
  const id = f.source.labels[HANDOFF_SUGGESTION_ID]!;
  f.source.labels = {
    ...f.source.labels,
    [HANDOFF_SUGGESTION_DISMISSED]: id,
    [HANDOFF_ACCEPT]: id,
  };
  for (const listener of f.listeners) listener({ type: "agent_state", agent: { ...f.source } });
  await f.service.settled();
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.source.labels[HANDOFF_ACCEPT]).toBe("");
});

test("a restart retains a suggestion but never replays an acceptance", async () => {
  const f = setup({ reuseChat: true });
  f.withheldUsage();
  f.completePlanTurn();
  await f.service.settled();
  const id = f.source.labels[HANDOFF_SUGGESTION_ID]!;
  f.source.labels[HANDOFF_ACCEPT] = id;
  f.service.close();
  const restored = new ContextHandoffService(f.dependencies);
  await restored.settled();
  expect(f.source.labels[HANDOFF_ACCEPT]).toBe("");
  expect(f.source.labels[HANDOFF_SUGGESTION]).toBe("research-to-implementation");
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.manager.renewAgentContext).not.toHaveBeenCalled();
  restored.close();
});

test("cancellation after acceptance never renews or creates a successor", async () => {
  const f = setup({ reuseChat: true });
  f.withheldUsage();
  f.completePlanTurn();
  await f.service.settled();
  f.acceptSuggestion();
  f.disable();
  await f.service.settled();
  expect(f.manager.runAgent).not.toHaveBeenCalled();
  expect(f.manager.renewAgentContext).not.toHaveBeenCalled();
  expect(f.manager.createAgent).not.toHaveBeenCalled();
});
