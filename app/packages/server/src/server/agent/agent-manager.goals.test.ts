import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { AGENT_GOAL_METADATA_KEY, readAgentGoalSnapshot } from "@getpaseo/protocol/agent-goal";
import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { toAgentPayload } from "./agent-projections.js";
import { buildStoredAgentPayload } from "./agent-projections.js";
import { startAgentRun } from "./agent-prompt.js";
import type { GoalAdmission } from "../../features/agent-session/agent-goals/index.js";
import { ensureAgentLoaded } from "./agent-loading.js";
import { FinishedSubagentCleanup } from "../../features/agent-session/subagent-cleanup/index.js";
import {
  ContextHandoffService,
  HANDOFF_NEXT,
  HANDOFF_STATE,
} from "../../features/conversations/context-handoff/index.js";
import type {
  AgentClient,
  AgentSession,
  AgentStreamEvent,
  AgentPromptInput,
  AgentRunOptions,
} from "./agent-sdk-types.js";

async function harness(provider = "claude", native = false) {
  const root = await mkdtemp(join(tmpdir(), "amble-managed-goal-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, "agents"), logger);
  const sessions: ReturnType<typeof makeSession>[] = [];
  const history: AgentStreamEvent[] = [];
  let handoff: ContextHandoffService | undefined;
  const continuationHolds = new Set<string>();
  let authorize: (id: string, principal?: string) => Promise<GoalAdmission> = async () => ({
    assertCanRun: () => {},
  });
  function makeSession(id = randomUUID()) {
    const listeners = new Set<(event: AgentStreamEvent) => void>();
    const emit = (event: AgentStreamEvent) => {
      for (const listener of listeners) listener(event);
    };
    const session = {
      provider,
      id,
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: false,
        supportsMcpServers: false,
        supportsReasoningStream: false,
        supportsToolInvocations: true,
      },
      run: async () => ({ sessionId: id, finalText: "", timeline: [] }),
      startTurn: vi.fn(async (_prompt: AgentPromptInput, _options?: AgentRunOptions) => ({
        turnId: randomUUID(),
      })),
      steerActiveTurn: vi.fn(async () => ({ status: "accepted" as const })),
      subscribe: (listener: (event: AgentStreamEvent) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      history,
      async *streamHistory(): AsyncGenerator<AgentStreamEvent> {
        yield* this.history;
      },
      getRuntimeInfo: async () => ({
        provider,
        sessionId: id,
        ...(native
          ? {
              extra: {
                [AGENT_GOAL_METADATA_KEY]: {
                  version: 1,
                  threadId: id,
                  availability: "ready",
                  goal: null,
                },
              },
            }
          : {}),
      }),
      getAvailableModes: async () => [],
      getCurrentMode: async () => null,
      setMode: async () => {},
      getPendingPermissions: () => [],
      respondToPermission: async () => {},
      describePersistence: () => ({ provider, sessionId: id }),
      interrupt: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      listCommands: async () => [],
      emit,
    } satisfies AgentSession & { emit: typeof emit; history: AgentStreamEvent[] };
    sessions.push(session);
    return session;
  }
  const first = makeSession();
  let created = 0;
  const client: AgentClient = {
    provider,
    capabilities: first.capabilities,
    isAvailable: async () => true,
    createSession: async () => (created++ === 0 ? first : makeSession()),
    resumeSession: async (handle) => makeSession(handle.sessionId),
  };
  const manager = new AgentManager({
    clients: { [provider]: client },
    registry: storage,
    logger,
    authorizeManagedGoal: (agent, principal) => authorize(agent.id, principal),
    deferGoalContinuation: (agentId) =>
      continuationHolds.has(agentId) || (handoff?.isTransitioning(agentId) ?? false),
  });
  const agent = await manager.createAgent(
    { provider, cwd: root, model: "example-model" },
    undefined,
    { workspaceId: "approved-workspace" },
  );
  onTestFinished(async () => {
    handoff?.close();
    await handoff?.settled();
    manager.prepareForShutdown();
    for (const current of manager.listAgents()) await manager.closeAgent(current.id);
    await manager.flushForShutdown();
    await rm(root, { recursive: true, force: true });
  });
  const snapshot = () =>
    readAgentGoalSnapshot(toAgentPayload(manager.getAgent(agent.id)!).runtimeInfo, agent.id)!;
  const command = async (text: string, options?: Parameters<typeof startAgentRun>[4]) => {
    expect(await startAgentRun(manager, agent.id, text, logger, options)).toEqual({
      disposition: "out_of_band",
    });
  };
  const settle = (
    type: "turn_completed" | "turn_failed" | "turn_canceled" = "turn_completed",
    text: string = "Continuing useful work toward the objective.",
  ) => {
    const turnId = manager.getAgent(agent.id)?.activeTurnId;
    if (!turnId) throw new Error("Fixture has no active turn to settle");
    if (text)
      first.emit({ type: "timeline", provider, turnId, item: { type: "assistant_message", text } });
    if (type === "turn_failed") first.emit({ type, provider, turnId, error: "Failure" });
    else if (type === "turn_canceled")
      first.emit({ type, provider, turnId, reason: "Cancelled by the user" });
    else first.emit({ type, provider, turnId });
  };
  const installHandoff = (reuseChat = false, assertAuthority = () => {}) => {
    handoff = new ContextHandoffService({
      manager,
      enabled: () => true,
      reuseChat: () => reuseChat,
      authorize: async () => {},
      assertAuthority,
      runOptions: () => ({}),
      report: vi.fn(),
      transferGoal: (sourceId, targetId, options) =>
        manager.transferGoalForContextHandoff(sourceId, targetId, options),
      sourceGoalOptions: (id, options) => manager.goalOptionsForContextHandoffSource(id, options),
      releaseContinuation: (id, failedGoal) => manager.wakeGoalContinuation(id, failedGoal),
    });
    return handoff;
  };
  return {
    manager,
    storage,
    agent,
    first,
    sessions,
    snapshot,
    command,
    settle,
    logger,
    installHandoff,
    nativeRuntime: () => {
      native = true;
    },
    hold: (id: string) => continuationHolds.add(id),
    authorizeWith: (check: typeof authorize) => {
      authorize = check;
    },
  };
}

test.each([
  "claude",
  "codex",
  "opencode",
  "copilot",
  "gemini",
  "pi",
  "omp",
  "kiro",
  "antigravity",
  "muse",
  "amble-ai",
  "remote-model-example",
  "custom-plugin",
])(
  "%s composes persistent goals and automatic continuation through the real manager",
  async (provider) => {
    const h = await harness(provider);
    expect(
      (await h.manager.listAgentCommands(h.agent.id)).some((command) => command.name === "goal"),
    ).toBe(true);
    await h.command("/goal Ship the app");
    await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
    expect(h.snapshot().goal).toMatchObject({ objective: "Ship the app", status: "active" });
    expect(h.manager.getAgent(h.agent.id)?.persistence?.sessionId).toBe(h.first.id);
    h.settle();
    await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(2));
    const prompt = h.first.startTurn.mock.calls[1][0] as string;
    const nonce = /LYRE_GOAL_REPORT ([a-f0-9-]+) /u.exec(prompt)?.[1];
    expect(nonce).toBeTruthy();
    const reply = `Requested behavior and tests verified.\nLYRE_GOAL_REPORT ${nonce} {"status":"complete","evidence":"Requested behavior and checks pass"}`;
    const turnId = h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined;
    for (let offset = 0; offset < reply.length; offset += 5)
      h.first.emit({
        type: "timeline",
        provider,
        turnId,
        item: {
          type: "assistant_message",
          messageId: `reply:${turnId}`,
          text: reply.slice(offset, offset + 5),
        },
      });
    h.settle("turn_completed", "");
    await vi.waitFor(() => expect(h.snapshot().goal?.status).toBe("complete"));
    expect(h.first.startTurn).toHaveBeenCalledTimes(2);
    await h.manager.flush();
    expect((await h.storage.get(h.agent.id))?.managedGoal?.evidence).toBe(
      "Requested behavior and checks pass",
    );
    const history = h.manager.fetchTimeline(h.agent.id, { direction: "tail", limit: 50 });
    expect(JSON.stringify(history)).not.toContain(`LYRE_GOAL_REPORT ${nonce}`);
  },
);

test("Pause and Clear stop automatic continuation without interrupting the foreground turn", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  await h.command("/goal pause");
  await vi.waitFor(() => expect(h.snapshot().goal?.status).toBe("paused"));
  expect(h.first.interrupt).not.toHaveBeenCalled();
  h.settle();
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  expect(h.first.startTurn).toHaveBeenCalledTimes(1);
  await h.command("/goal clear");
  await vi.waitFor(() => expect(h.snapshot().goal).toBeNull());
  expect(h.manager.getAgent(h.agent.id)?.config.model).toBe("example-model");
});

test("the owner-selected unlimited goal continues beyond twenty turns and pauses on an empty result", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  for (let turns = 1; turns <= 22; turns++) {
    await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(turns));
    h.settle();
  }
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(23));
  h.settle("turn_completed", "");
  await vi.waitFor(() =>
    expect(h.snapshot()).toMatchObject({
      goal: { status: "paused" },
      error: "AGENT_GOAL_NO_PROGRESS",
    }),
  );
  expect(h.first.startTurn).toHaveBeenCalledTimes(23);
});

test.each(["turn_failed", "turn_canceled"] as const)(
  "an older %s turn cannot mutate its replacement goal",
  async (type) => {
    const h = await harness();
    await h.command("/goal First");
    await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
    await h.command("/goal Second");
    h.settle(type);
    await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(2));
    expect(h.snapshot().goal).toMatchObject({ objective: "Second", status: "active" });
    await h.command("/goal pause");
    h.settle();
  },
);

test("raw provider goal ownership suspends managed work while retaining its saved objective", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  h.first.listCommands = async () => [
    { name: "goal", kind: "command" as const, description: "Native", argumentHint: "" },
  ];
  await h.manager.listAgentCommands(h.agent.id);
  await vi.waitFor(() =>
    expect(h.manager.getAgent(h.agent.id)?.managedGoal?.goal).toMatchObject({
      objective: "Ship",
      status: "paused",
    }),
  );
  expect(
    readAgentGoalSnapshot(toAgentPayload(h.manager.getAgent(h.agent.id)!).runtimeInfo, h.agent.id),
  ).toBeUndefined();
  h.settle();
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  expect(h.first.startTurn).toHaveBeenCalledTimes(1);
});

test("stored-only managed goals show paused and Clear has an authoritative empty observation", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  await h.manager.flush();
  const saved = await h.storage.get(h.agent.id);
  if (!saved) throw new Error("Fixture record missing");
  expect(
    readAgentGoalSnapshot(
      buildStoredAgentPayload(saved, ["claude"], (provider, own) =>
        h.manager.effectiveOptionsFor(provider, own),
      ).runtimeInfo,
      h.agent.id,
    )?.goal?.status,
  ).toBe("paused");
  await h.command("/goal clear");
  await vi.waitFor(() =>
    expect(h.snapshot()).toMatchObject({ engine: "managed", agentId: h.agent.id, goal: null }),
  );
  h.settle();
});

test("an accepted legacy-framed Plan request pauses automatic execution", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  await h.command("/goal pause");
  h.settle();
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  await h.command("/goal resume");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(2));
  const { buildTaskModePrompt } = await import("@getpaseo/client/internal/task-mode");
  await startAgentRun(
    h.manager,
    h.agent.id,
    buildTaskModePrompt({ mode: "plan", text: "Plan the next step" }),
    h.logger,
    { replaceRunning: true },
  );
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(3));
  expect(h.first.startTurn.mock.calls[2][1]?.taskMode).toBe("plan");
  await vi.waitFor(() => expect(h.snapshot().goal?.status).toBe("paused"));
  // The provider call precedes manager admission; the canceled turn already paused the Goal.
  const planTurn = await h.first.startTurn.mock.results[2].value;
  await vi.waitFor(() =>
    expect(h.manager.getAgent(h.agent.id)?.activeTurnId).toBe(planTurn.turnId),
  );
  h.settle();
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  expect(h.first.startTurn).toHaveBeenCalledTimes(3);
});

test.each(["turn_failed", "turn_canceled"] as const)(
  "%s retains the objective and suspends automatic work",
  async (type) => {
    const h = await harness();
    await h.command("/goal Ship");
    await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
    h.settle(type);
    await vi.waitFor(() => expect(h.snapshot().goal?.status).toBe("paused"));
    expect(h.first.startTurn).toHaveBeenCalledTimes(1);
  },
);

test("Plan goals remain paused and refuse automatic Resume", async () => {
  const h = await harness();
  await h.command("/goal Plan the app", { runOptions: { taskMode: "plan" } });
  await vi.waitFor(() => expect(h.snapshot().goal?.status).toBe("paused"));
  expect(h.first.startTurn).not.toHaveBeenCalled();
  await h.command("/goal resume");
  await h.manager.flush();
  expect(h.first.startTurn).not.toHaveBeenCalled();
  expect(h.snapshot().workflowNeedsUserTurn).toBe(true);
});

test("revocation before continuation admission prevents the next provider turn", async () => {
  const h = await harness();
  let allowed = true;
  await h.command("/goal Ship", {
    runOptions: {
      assertCanRun: () => {
        if (!allowed) throw new Error("revoked");
      },
    },
  });
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  allowed = false;
  h.settle();
  await vi.waitFor(() =>
    expect(h.snapshot()).toMatchObject({
      goal: { status: "paused" },
      error: "AGENT_GOAL_START_FAILED",
    }),
  );
  expect(h.first.startTurn).toHaveBeenCalledTimes(1);
});

test("saved goal intent survives reopening with fresh Resume required", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  await h.command("/goal pause");
  await vi.waitFor(() => expect(h.snapshot().goal?.status).toBe("paused"));
  h.settle();
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  await h.manager.closeAgent(h.agent.id);
  await ensureAgentLoaded(h.agent.id, {
    agentManager: h.manager,
    agentStorage: h.storage,
    logger: h.logger,
  });
  expect(h.snapshot().goal).toMatchObject({ objective: "Ship", status: "paused" });
  expect(h.sessions[1].startTurn).not.toHaveBeenCalled();
});

test("native goal metadata preserves the native dispatcher", async () => {
  const h = await harness("codex", true);
  expect(h.snapshot().engine).toBeUndefined();
  expect(h.snapshot().threadId).toBe(h.first.id);
  expect(h.manager.getAgent(h.agent.id)?.managedGoal).toBeUndefined();
});

test("a goal set during an active turn does not obstruct worker-result delivery", async () => {
  const h = await harness();
  await startAgentRun(h.manager, h.agent.id, "Existing task", h.logger);
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.snapshot().goal?.status).toBe("active"));
  await h.manager.enqueueSystemNotification(h.agent.id, () =>
    h.manager.deliverSystemNotification(h.agent.id, "Worker result is ready"),
  );
  expect(h.first.steerActiveTurn).toHaveBeenCalledTimes(1);
  expect(h.first.startTurn).toHaveBeenCalledTimes(1);
  h.settle();
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(2));
});

test.each(["pause", "clear"])(
  "%s during pending continuation admission cancels quietly",
  async (control) => {
    const h = await harness();
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let checks = 0;
    await h.command("/goal Ship", {
      runOptions: {
        assertAdmissionCurrent: async () => {
          if (++checks > 1) await held;
        },
      },
    });
    await vi.waitFor(() => expect(checks).toBeGreaterThan(1));
    expect(h.first.startTurn).not.toHaveBeenCalled();
    await h.command(`/goal ${control}`);
    await vi.waitFor(() =>
      expect(control === "clear" ? h.snapshot().goal : h.snapshot().goal?.status).toBe(
        control === "clear" ? null : "paused",
      ),
    );
    release();
    await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
    expect(h.first.startTurn).not.toHaveBeenCalled();
    expect(
      (await h.manager.getTimeline(h.agent.id)).some(
        (item) => item.type === "assistant_message" && item.text.includes("[Error]"),
      ),
    ).toBe(false);
  },
);

test("a replacement goal starts after a superseded pending continuation cancels", async () => {
  const h = await harness();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let checks = 0;
  await h.command("/goal Original", {
    runOptions: {
      assertAdmissionCurrent: async () => {
        if (++checks > 1) await held;
      },
    },
  });
  await vi.waitFor(() => expect(checks).toBeGreaterThan(1));
  await h.command("/goal Replacement");
  await vi.waitFor(() => expect(h.snapshot().goal?.objective).toBe("Replacement"));
  release();
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  expect(h.first.startTurn.mock.calls[0][0]).toContain('Goal: "Replacement"');
  expect(h.snapshot().goal?.status).toBe("active");
});

test("continuations retain remote execution authority and exclude private goal fields from providers", async () => {
  const h = await harness("remote-model-example");
  const authority = vi.fn(async () => {});
  const actor = { kind: "developer" as const, principalId: "approved-device" };
  await h.command("/goal Ship", {
    runOptions: { assertRemoteExecutionAuthority: authority, remoteExecutionActor: actor },
  });
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  const options = h.first.startTurn.mock.calls[0][1];
  expect(options?.assertRemoteExecutionAuthority).toBe(authority);
  expect(options?.remoteExecutionActor).toEqual(actor);
  expect(options?.managedGoalContinuation).toBeUndefined();
});

test("old turn receipts cannot complete a confirmed new workflow", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  const snapshot = h.snapshot();
  const nonce = /LYRE_GOAL_REPORT ([a-f0-9-]+) /u.exec(
    h.first.startTurn.mock.calls[0][0] as string,
  )?.[1];
  await h.manager.setAgentGoalMode(
    h.agent.id,
    {
      threadId: h.agent.id,
      goalId: snapshot.workflowGoalId,
      createdAt: snapshot.goal?.createdAt,
      objective: "Ship",
      expectedMode: "agent",
      mode: "debug",
    },
    async () => {},
  );
  h.settle(
    "turn_completed",
    `Old work.\nLYRE_GOAL_REPORT ${nonce} {"status":"complete","evidence":"Earlier workflow"}`,
  );
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(2));
  expect(h.snapshot()).toMatchObject({ workflowMode: "debug", goal: { status: "active" } });
  expect(h.first.startTurn.mock.calls[1][1]?.taskMode).toBe("debug");
});

test("clearing an active goal removes its receipt from visible history without completing a new goal", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  const nonce = /LYRE_GOAL_REPORT ([a-f0-9-]+) /u.exec(
    h.first.startTurn.mock.calls[0][0] as string,
  )?.[1];
  await h.command("/goal clear");
  await vi.waitFor(() => expect(h.snapshot().goal).toBeNull());
  h.settle(
    "turn_completed",
    `Finished the foreground request.\nLYRE_GOAL_REPORT ${nonce} {"status":"complete","evidence":"Finished"}`,
  );
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  expect(JSON.stringify(await h.manager.getTimeline(h.agent.id))).not.toContain("LYRE_GOAL_REPORT");
  expect(h.snapshot().goal).toBeNull();
});

test.each([false, true])(
  "native metadata reload drains the lifecycle lane (managed intent=%s)",
  async (withGoal) => {
    const h = await harness("codex");
    if (withGoal) {
      await h.command("/goal Ship");
      await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
      await h.command("/goal pause");
      h.settle();
      await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
    }
    h.nativeRuntime();
    await h.manager.reloadAgentSession(h.agent.id);
    expect(h.snapshot().engine).toBeUndefined();
    expect(h.sessions).toHaveLength(2);
    expect(h.sessions[1].startTurn).not.toHaveBeenCalled();
    await h.manager.flushForShutdown();
  },
);

test("held lifecycle settlement cannot admit a continuation before a Complete receipt", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  await h.manager.flush();
  let release!: () => void;
  let entered!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const lane = h.manager as unknown as {
    runLifecycleMutation(id: string, action: () => Promise<void>): Promise<void>;
  };
  const mutation = lane.runLifecycleMutation(h.agent.id, async () => {
    entered();
    await held;
  });
  await ready;
  const nonce = /LYRE_GOAL_REPORT ([a-f0-9-]+) /u.exec(
    h.first.startTurn.mock.calls[0][0] as string,
  )?.[1];
  try {
    h.settle(
      "turn_completed",
      `Verified.\nLYRE_GOAL_REPORT ${nonce} {"status":"complete","evidence":"Checks passed"}`,
    );
    await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
    expect(h.first.startTurn).toHaveBeenCalledTimes(1);
  } finally {
    release();
  }
  await mutation;
  await vi.waitFor(() => expect(h.snapshot().goal?.status).toBe("complete"));
  expect(h.first.startTurn).toHaveBeenCalledTimes(1);
});

test.each([
  ["worker delivery", { goalUserRequest: false }],
  ["restart recovery", { isRestartRecovery: true }],
  ["handoff summary", { goalHandoffSummary: true }],
] as const)("%s cannot acknowledge the required ordinary user turn", async (_kind, options) => {
  const h = await harness();
  await h.command("/goal Ship", { runOptions: { taskMode: "plan" } });
  await vi.waitFor(() => expect(h.snapshot().workflowMode).toBe("plan"));
  const current = h.snapshot();
  await h.manager.setAgentGoalMode(
    h.agent.id,
    {
      threadId: h.agent.id,
      goalId: current.workflowGoalId,
      objective: "Ship",
      createdAt: current.goal?.createdAt,
      expectedMode: "plan",
      mode: "agent",
    },
    async () => {},
  );
  expect(h.snapshot().workflowNeedsUserTurn).toBe(true);
  const automatic = h.manager.runAgent(h.agent.id, "Automatic delivery", {
    ...options,
    taskMode: "agent",
  });
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.activeTurnId).toBeTruthy());
  h.settle();
  await automatic;
  await h.manager.flush();
  expect(h.snapshot().workflowNeedsUserTurn).toBe(true);
  await startAgentRun(h.manager, h.agent.id, "Continue in Agent", h.logger, {
    runOptions: { taskMode: "agent" },
  });
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(h.snapshot().workflowNeedsUserTurn).toBe(false));
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.activeTurnId).toBeTruthy());
  h.settle();
});

test.each([
  "success",
  "open",
  "failed",
  "stopped",
  "off",
  "root",
  "detached",
  "new-work",
  "bot",
] as const)("host finished-child cleanup: %s", async (state) => {
  const h = await harness();
  let enabled = state !== "off";
  const cleanup = new FinishedSubagentCleanup({
    manager: h.manager,
    enabled: () => enabled,
    report: vi.fn(),
  });
  const child = await h.manager.createAgent({ provider: "claude", cwd: h.agent.cwd }, undefined, {
    workspaceId: h.agent.workspaceId,
    labels:
      state === "root"
        ? {}
        : {
            "paseo.parent-agent-id": h.agent.id,
            ...(state === "open" ? { "paseo.open-agent-tab.client": "true" } : {}),
            ...(state === "bot"
              ? {
                  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
                    version: 1,
                    dotId: "bot-dot",
                    name: "Background Bot",
                    instructions: "Watch the queue.",
                    createdAt: 1,
                  }),
                }
              : {}),
          },
  });
  try {
    const run = h.manager.runAgent(child.id, "Delegated task");
    void run.catch(() => {});
    await vi.waitFor(() => expect(h.manager.getAgent(child.id)?.activeTurnId).toBeTruthy());
    if (state === "detached") await h.manager.detachAgent(child.id);
    const turnId = h.manager.getAgent(child.id)?.activeTurnId ?? undefined;
    if (state === "failed")
      h.sessions[1].emit({
        type: "turn_failed",
        provider: "claude",
        turnId,
        error: "fixture failure",
      });
    else if (state === "stopped")
      h.sessions[1].emit({ type: "turn_canceled", provider: "claude", turnId });
    else h.sessions[1].emit({ type: "turn_completed", provider: "claude", turnId });
    await run.catch(() => {});
    let next: Promise<unknown> | undefined;
    if (state === "new-work") {
      next = h.manager.runAgent(child.id, "New work started before cleanup");
      void next.catch(() => {});
    }
    await cleanup.settled();
    await h.manager.flush();
    expect(Boolean((await h.storage.get(child.id))?.archivedAt)).toBe(
      state === "success" || state === "open",
    );
    expect(h.manager.getAgent(h.agent.id)).toBeTruthy();
    if (next) {
      await vi.waitFor(() => expect(h.manager.getAgent(child.id)?.activeTurnId).toBeTruthy());
      enabled = false;
      h.sessions[1].emit({
        type: "turn_completed",
        provider: "claude",
        turnId: h.manager.getAgent(child.id)?.activeTurnId ?? undefined,
      });
      await next;
    }
  } finally {
    cleanup.close();
    await cleanup.settled();
  }
});

test("host finished-child cleanup retains an agent started by a bot", async () => {
  const h = await harness();
  const cleanup = new FinishedSubagentCleanup({
    manager: h.manager,
    enabled: () => true,
    report: vi.fn(),
  });
  const bot = await h.manager.createAgent({ provider: "claude", cwd: h.agent.cwd }, undefined, {
    workspaceId: h.agent.workspaceId,
    labels: {
      "paseo.parent-agent-id": h.agent.id,
      [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
        version: 1,
        dotId: "bot-dot",
        name: "Background Bot",
        instructions: "Watch the queue.",
        createdAt: 1,
      }),
    },
  });
  const child = await h.manager.createAgent({ provider: "claude", cwd: h.agent.cwd }, undefined, {
    workspaceId: h.agent.workspaceId,
    labels: { "paseo.parent-agent-id": bot.id },
  });
  try {
    const run = h.manager.runAgent(child.id, "Bot-delegated task");
    void run.catch(() => {});
    await vi.waitFor(() => expect(h.manager.getAgent(child.id)?.activeTurnId).toBeTruthy());
    h.sessions[2].emit({
      type: "turn_completed",
      provider: "claude",
      turnId: h.manager.getAgent(child.id)?.activeTurnId ?? undefined,
    });
    await run.catch(() => {});
    await cleanup.settled();
    await h.manager.flush();
    expect(Boolean((await h.storage.get(child.id))?.archivedAt)).toBe(false);
  } finally {
    cleanup.close();
    await cleanup.settled();
  }
});

test.each(
  (["cleanup", "manager"] as const).flatMap((route) =>
    [undefined, "", " ", "\t\n"].map((parentMarker) => ({ route, parentMarker })),
  ),
)(
  "finished-child $route retains a main chat with parent marker $parentMarker",
  async ({ route, parentMarker }) => {
    const h = await harness();
    const archive = vi.spyOn(h.manager, "archiveFinishedSubagent");
    const report = vi.fn();
    const cleanup =
      route === "cleanup"
        ? new FinishedSubagentCleanup({ manager: h.manager, enabled: () => true, report })
        : undefined;
    try {
      if (parentMarker !== undefined) {
        await h.manager.updateAgentMetadata(h.agent.id, {
          labels: { "paseo.parent-agent-id": parentMarker },
        });
      }
      expect(getParentAgentIdFromLabels(h.manager.getAgent(h.agent.id)?.labels)).toBeNull();
      const run = h.manager.runAgent(h.agent.id, "Ordinary main chat request");
      await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.activeTurnId).toBeTruthy());
      h.settle();
      await run;
      if (route === "manager") {
        await h.manager.archiveFinishedSubagent(h.agent.id, h.first, () => true);
      } else {
        await cleanup?.settled();
        expect(archive).not.toHaveBeenCalled();
      }
      await h.manager.flush();
      expect((await h.storage.get(h.agent.id))?.archivedAt).toBeFalsy();
      expect(h.manager.getAgent(h.agent.id)).toBeTruthy();
      expect(report).not.toHaveBeenCalled();
    } finally {
      cleanup?.close();
      await cleanup?.settled();
    }
  },
);

test.each(["agent", "debug"] as const)(
  "same-chat handoff retains %s Goal and its live authority",
  async (workflow) => {
    const h = await harness();
    const service = h.installHandoff(true);
    let allowed = true;
    await h.command("/goal Ship", {
      runOptions: {
        assertCanRun: () => {
          if (!allowed) throw new Error("DEVELOPER_ACCESS_DENIED");
        },
      },
    });
    await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
    if (workflow === "debug") {
      const state = h.snapshot();
      await h.manager.setAgentGoalMode(
        h.agent.id,
        {
          threadId: h.agent.id,
          goalId: state.workflowGoalId,
          objective: "Ship",
          createdAt: state.goal?.createdAt,
          expectedMode: "agent",
          mode: workflow,
        },
        async () => {},
      );
    }
    const goalId = h.manager.getAgent(h.agent.id)?.managedGoal?.id;
    h.first.emit({
      type: "usage_updated",
      provider: "claude",
      turnId: h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined,
      usage: { contextWindowUsedTokens: 95, contextWindowMaxTokens: 100 },
    });
    await vi.waitFor(() => expect(h.first.steerActiveTurn).toHaveBeenCalledTimes(1));
    await service.settled();
    h.settle(
      "turn_completed",
      "<lyre_handoff>Ship the app. Parser passed. Check settings.</lyre_handoff>",
    );
    await vi.waitFor(() =>
      expect(h.manager.getAgent(h.agent.id)?.labels[HANDOFF_STATE]).toBe("continued_here"),
    );
    expect(h.manager.listAgents()).toHaveLength(1);
    expect(h.manager.getAgent(h.agent.id)?.managedGoal).toMatchObject({
      id: goalId,
      goal: { status: "active", objective: "Ship" },
      workflowMode: workflow,
    });
    const started = h.sessions[1].startTurn.mock.calls[0];
    expect(started[0]).toContain("Parser passed");
    expect(started[1]?.taskMode).toBe(workflow);
    allowed = false;
    const goal = h.manager.getAgent(h.agent.id)?.managedGoal;
    const authority = h.manager.goalOptionsForContextHandoffSource(h.agent.id, {
      goalHandoffSource: { agentId: h.agent.id, goalId: goal?.id, revision: goal?.revision },
    });
    expect(() => authority.assertCanRun?.()).toThrow("DEVELOPER_ACCESS_DENIED");
    allowed = true;
    await h.command("/goal pause");
    h.sessions[1].emit({
      type: "turn_completed",
      provider: "claude",
      turnId: h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined,
    });
  },
);

test.each(["agent", "debug"] as const)(
  "%s Goal renewal retains running managed descendants and their ownership",
  async (workflow) => {
    const h = await harness();
    await h.command("/goal Ship");
    await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.activeTurnId).toBeTruthy());
    if (workflow === "debug") {
      const state = h.snapshot();
      await h.manager.setAgentGoalMode(
        h.agent.id,
        {
          threadId: h.agent.id,
          goalId: state.workflowGoalId,
          objective: "Ship",
          createdAt: state.goal?.createdAt,
          expectedMode: "agent",
          mode: workflow,
        },
        async () => {},
      );
    }
    h.hold(h.agent.id);
    h.settle();
    await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.lifecycle).toBe("idle"));
    const child = await h.manager.createAgent({ provider: "claude", cwd: h.agent.cwd }, undefined, {
      workspaceId: h.agent.workspaceId,
      labels: { "paseo.parent-agent-id": h.agent.id },
    });
    const grandchild = await h.manager.createAgent(
      { provider: "claude", cwd: h.agent.cwd },
      undefined,
      {
        workspaceId: h.agent.workspaceId,
        labels: { "paseo.parent-agent-id": child.id },
      },
    );
    const run = h.manager.runAgent(grandchild.id, "Delegated work");
    void run.catch(() => {});
    await vi.waitFor(() => expect(h.manager.getAgent(grandchild.id)?.activeTurnId).toBeTruthy());
    const admission = vi.fn();
    await expect(h.manager.renewAgentContext(h.agent.id, {}, admission)).rejects.toThrow(
      "CONTEXT_HANDOFF_CANCELED",
    );
    expect(admission).toHaveBeenCalled();
    expect(h.first.close).not.toHaveBeenCalled();
    expect(h.manager.getAgent(grandchild.id)?.lifecycle).toBe("running");
    expect(getParentAgentIdFromLabels(h.manager.getAgent(grandchild.id)!.labels)).toBe(child.id);
    expect(h.sessions).toHaveLength(3);
    h.sessions[2].emit({
      type: "turn_completed",
      provider: "claude",
      turnId: h.manager.getAgent(grandchild.id)?.activeTurnId ?? undefined,
    });
    await run;
    // Settled descendants remain attached across the successful renewal.
    await h.manager.renewAgentContext(h.agent.id, {}, admission);
    expect(getParentAgentIdFromLabels(h.manager.getAgent(child.id)!.labels)).toBe(h.agent.id);
    expect(getParentAgentIdFromLabels(h.manager.getAgent(grandchild.id)!.labels)).toBe(child.id);
    expect(h.snapshot().goal?.status).toBe("active");
  },
);

test.each([
  ["agent", "goal"],
  ["debug", "goal"],
  ["agent", "host"],
  ["debug", "host"],
] as const)(
  "%s Goal renewal rejects %s authority revoked during provider safety inspection",
  async (workflow, authority) => {
    const h = await harness();
    let allowed = true;
    const assertAllowed = () => {
      if (!allowed) throw new Error("CONTEXT_HANDOFF_DENIED");
    };
    const service = h.installHandoff(true, authority === "host" ? assertAllowed : () => {});
    await h.command("/goal Ship", {
      runOptions: { assertCanRun: authority === "goal" ? assertAllowed : () => {} },
    });
    await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.activeTurnId).toBeTruthy());
    if (workflow === "debug") {
      const state = h.snapshot();
      await h.manager.setAgentGoalMode(
        h.agent.id,
        {
          threadId: h.agent.id,
          goalId: state.workflowGoalId,
          objective: "Ship",
          createdAt: state.goal?.createdAt,
          expectedMode: "agent",
          mode: workflow,
        },
        async () => {},
      );
    }
    let releaseSafety!: () => void;
    const safety = vi.fn(
      () =>
        new Promise<"safe">((resolve) => {
          releaseSafety = () => resolve("safe");
        }),
    );
    Object.assign(h.first, { getIdleRuntimeReleaseSafety: safety });
    h.first.emit({
      type: "usage_updated",
      provider: "claude",
      turnId: h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined,
      usage: { contextWindowUsedTokens: 95, contextWindowMaxTokens: 100 },
    });
    await vi.waitFor(() => expect(h.first.steerActiveTurn).toHaveBeenCalledTimes(1));
    await service.settled();
    h.settle("turn_completed", "<lyre_handoff>Ship the app. Check settings.</lyre_handoff>");
    await vi.waitFor(() => expect(safety).toHaveBeenCalledTimes(1));
    allowed = false;
    releaseSafety();
    await service.settled();
    expect(h.manager.getAgent(h.agent.id)?.labels[HANDOFF_STATE]).toBe("failed");
    expect(h.first.close).not.toHaveBeenCalled();
    expect(h.sessions).toHaveLength(1);
    expect(h.first.startTurn).toHaveBeenCalledTimes(1);
    allowed = true;
    await h.command("/goal pause");
  },
);

test.each(["agent", "debug", "multitask"] as const)(
  "context handoff transfers saved %s workflow after the last Agent request",
  async (workflow) => {
    const h = await harness();
    const service = h.installHandoff();
    await h.command("/goal Ship");
    await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
    const turnId = h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined;
    h.first.emit({
      type: "timeline",
      provider: "claude",
      turnId,
      item: { type: "user_message", text: "Original Agent request", taskMode: "agent" },
    });
    if (workflow !== "agent") {
      const current = h.snapshot();
      await h.manager.setAgentGoalMode(
        h.agent.id,
        {
          threadId: h.agent.id,
          goalId: current.workflowGoalId,
          objective: "Ship",
          createdAt: current.goal?.createdAt,
          expectedMode: "agent",
          mode: workflow,
        },
        async () => {},
      );
    }
    h.first.emit({
      type: "usage_updated",
      provider: "claude",
      turnId,
      usage: { contextWindowUsedTokens: 95, contextWindowMaxTokens: 100 },
    });
    await vi.waitFor(() => expect(h.first.steerActiveTurn).toHaveBeenCalledTimes(1));
    await service.settled();
    h.settle(
      "turn_completed",
      "<lyre_handoff>Ship the app. Verified the parser. Next: settings.</lyre_handoff>",
    );
    await vi.waitFor(() =>
      expect(h.manager.getAgent(h.agent.id)?.labels[HANDOFF_STATE]).toBe("continued"),
    );
    const targetId = h.manager.getAgent(h.agent.id)?.labels[HANDOFF_NEXT];
    if (!targetId) throw new Error("Missing successor");
    await vi.waitFor(() =>
      expect(h.manager.getAgent(targetId)?.managedGoal?.goal.status).toBe("active"),
    );
    expect(h.first.startTurn).toHaveBeenCalledTimes(1);
    expect(h.snapshot().goal?.status).toBe("paused");
    const target = h.manager.getAgent(targetId)?.managedGoal;
    expect(target).toMatchObject({
      goal: { objective: "Ship" },
      workflowMode: workflow,
      workflowNeedsUserTurn: false,
    });
    expect(target?.id).not.toBe(h.manager.getAgent(h.agent.id)?.managedGoal?.id);
    const prompt = h.sessions[1].startTurn.mock.calls[0][0] as string;
    expect(h.sessions[1].startTurn.mock.calls[0][1]?.taskMode).toBe(workflow);
    if (workflow !== "agent") {
      const { buildTaskModePrompt } = await import("@getpaseo/client/internal/task-mode");
      const instructions = buildTaskModePrompt({ mode: workflow, text: "" });
      expect(prompt).toContain(instructions.trim());
    }
    expect(prompt).toContain("Verified the parser");
    const nonce = /LYRE_GOAL_REPORT ([a-f0-9-]+) /u.exec(prompt)?.[1];
    const targetTurnId = h.manager.getAgent(targetId)?.activeTurnId ?? undefined;
    h.sessions[1].emit({
      type: "timeline",
      provider: "claude",
      turnId: targetTurnId,
      item: {
        type: "assistant_message",
        text: `Done.\nLYRE_GOAL_REPORT ${nonce} {"status":"complete","evidence":"Settings passed"}`,
      },
    });
    h.sessions[1].emit({ type: "turn_completed", provider: "claude", turnId: targetTurnId });
    await vi.waitFor(() =>
      expect(h.manager.getAgent(targetId)?.managedGoal?.goal.status).toBe("complete"),
    );
  },
);

test("Clear and provider-history reconstruction retain admitted sanitization provenance", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  const turnId = h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined;
  const prompt = h.first.startTurn.mock.calls[0][0] as string;
  const nonce = /LYRE_GOAL_REPORT ([a-f0-9-]+) /u.exec(prompt)?.[1];
  const response = `Verified.\nLYRE_GOAL_REPORT ${nonce} {"status":"complete","evidence":"Checks passed"}`;
  await h.command("/goal clear");
  h.settle("turn_completed", response);
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  await h.manager.flush();
  h.first.history.push(
    {
      type: "timeline",
      provider: "claude",
      turnId,
      item: { type: "user_message", messageId: "goal-prompt", text: prompt },
    },
    {
      type: "timeline",
      provider: "claude",
      turnId,
      item: { type: "assistant_message", text: response },
    },
    {
      type: "timeline",
      provider: "claude",
      turnId: "unrelated",
      item: { type: "user_message", messageId: "unrelated-prompt", text: prompt },
    },
  );
  await h.manager.hydrateTimelineFromProvider(h.agent.id, { force: true });
  const history = await h.manager.getTimeline(h.agent.id);
  expect(history.filter((item) => item.type === "assistant_message")).toContainEqual(
    expect.objectContaining({ text: "Verified." }),
  );
  expect(history.filter((item) => item.type === "user_message")).toContainEqual(
    expect.objectContaining({ text: prompt }),
  );
  expect(history.filter((item) => item.type === "user_message")).toContainEqual(
    expect.objectContaining({ text: prompt.split("\n\nAmble goal instructions:")[0] }),
  );
  await h.manager.reloadAgentSession(h.agent.id, { rehydrateFromDisk: true });
  await h.manager.hydrateTimelineFromProvider(h.agent.id);
  expect(
    (await h.manager.getTimeline(h.agent.id)).filter((item) => item.type === "assistant_message"),
  ).toContainEqual(expect.objectContaining({ text: "Verified." }));
  expect(h.snapshot().goal).toBeNull();
});

async function heldSourceForTransfer(
  h: Awaited<ReturnType<typeof harness>>,
  options?: AgentRunOptions,
) {
  await h.command("/goal Ship", { runOptions: options });
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  h.hold(h.agent.id);
  h.settle();
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  await h.manager.flush();
  return h.manager.createAgent(
    { provider: "claude", cwd: h.agent.cwd, model: "example-model" },
    undefined,
    { workspaceId: h.agent.workspaceId },
  );
}

test.each(["withdrawal", "cleanup", "role-change"] as const)(
  "handoff retains originating %s authority before the next automatic turn",
  async (kind) => {
    const h = await harness();
    let alive = true;
    let write = true;
    let role = "owner";
    const originalRole = role;
    const assertSession = () => {
      if (!alive || !write) throw new Error("DEVELOPER_ACCESS_DENIED");
    };
    const rebind = (agentId: string): AgentRunOptions => ({
      restartPrincipalId: "remote-owner",
      assertCanRun: assertSession,
      assertAdmissionCurrent: async () => {
        assertSession();
        expect(h.manager.getAgent(agentId)?.workspaceId).toBe(h.agent.workspaceId);
      },
      goalAuthorityForAgent: rebind,
    });
    const target = await heldSourceForTransfer(h, {
      ...rebind(h.agent.id),
      assertGoalOriginCurrent: () => {
        if (role !== originalRole) throw new Error("DEVELOPER_ACCESS_DENIED");
      },
    });
    const fresh = vi.fn(async (_id: string, principal?: string) => {
      expect(principal).toBe("remote-owner");
      return { assertCanRun: () => {} };
    });
    h.authorizeWith(fresh);
    const options = await h.manager.transferGoalForContextHandoff(h.agent.id, target.id, {
      goalUserRequest: false,
    });
    await startAgentRun(h.manager, target.id, "Continue from handoff", h.logger, {
      runOptions: { ...options, goalUserRequest: false },
    });
    await vi.waitFor(() =>
      expect(h.manager.getAgent(target.id)?.managedGoal?.goal.status).toBe("active"),
    );
    expect(fresh).toHaveBeenCalledWith(target.id, "remote-owner");
    if (kind === "withdrawal") write = false;
    if (kind === "cleanup") alive = false;
    if (kind === "role-change") role = "developer";
    const turnId = h.manager.getAgent(target.id)?.activeTurnId ?? undefined;
    h.sessions[1].emit({
      type: "timeline",
      provider: "claude",
      turnId,
      item: { type: "assistant_message", text: "Useful progress" },
    });
    h.sessions[1].emit({ type: "turn_completed", provider: "claude", turnId });
    await vi.waitFor(() =>
      expect(h.manager.getAgent(target.id)?.managedGoal).toMatchObject({
        goal: { status: "paused" },
        error: "AGENT_GOAL_START_FAILED",
      }),
    );
    expect(h.sessions[1].startTurn).toHaveBeenCalledTimes(1);
  },
);

test.each(["plan", "clear", "replace"] as const)(
  "a held transfer cannot activate stale source intent after %s",
  async (kind) => {
    const h = await harness();
    const target = await heldSourceForTransfer(h);
    let release!: () => void;
    let entered!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const ready = new Promise<void>((resolve) => {
      entered = resolve;
    });
    h.authorizeWith(async (id) => {
      if (id === target.id) {
        entered();
        await held;
      }
      return { assertCanRun: () => {} };
    });
    const transfer = h.manager
      .transferGoalForContextHandoff(h.agent.id, target.id, { goalUserRequest: false })
      .then(
        (value) => ({ value, error: undefined }),
        (error: unknown) => ({ value: undefined, error }),
      );
    await ready;
    try {
      if (kind === "plan") {
        const current = h.snapshot();
        await h.manager.setAgentGoalMode(
          h.agent.id,
          {
            threadId: h.agent.id,
            goalId: current.workflowGoalId,
            objective: "Ship",
            createdAt: current.goal?.createdAt,
            expectedMode: "agent",
            mode: "plan",
          },
          async () => {},
        );
      } else await h.command(kind === "clear" ? "/goal clear" : "/goal Replacement");
    } finally {
      release();
    }
    const result = await transfer;
    expect(result.error).toBeInstanceOf(Error);
    expect((result.error as Error).message).toBe("AGENT_GOAL_CHANGED");
    expect(h.sessions[1].startTurn).not.toHaveBeenCalled();
    expect(h.manager.getAgent(target.id)?.managedGoal?.goal.status).not.toBe("active");
  },
);

test("a steer cannot replace the original admitted guidance identity for replay", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  const turnId = h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined;
  const prompt = h.first.startTurn.mock.calls[0][0] as string;
  h.first.emit({
    type: "timeline",
    provider: "claude",
    turnId,
    item: { type: "user_message", messageId: "injected-original", text: prompt },
  });
  h.first.emit({
    type: "timeline",
    provider: "claude",
    turnId,
    item: { type: "user_message", messageId: "injected-alias", text: prompt },
  });
  h.first.emit({
    type: "timeline",
    provider: "claude",
    turnId,
    item: { type: "user_message", messageId: "worker-steer", text: "Keep this worker result" },
  });
  await h.command("/goal clear");
  h.settle();
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  h.first.history.push(
    {
      type: "timeline",
      provider: "claude",
      item: { type: "user_message", messageId: "injected-original", text: prompt },
    },
    {
      type: "timeline",
      provider: "claude",
      item: { type: "user_message", messageId: "injected-alias", text: prompt },
    },
    {
      type: "timeline",
      provider: "claude",
      item: { type: "user_message", messageId: "worker-steer", text: "Keep this worker result" },
    },
  );
  await h.manager.hydrateTimelineFromProvider(h.agent.id, { force: true });
  const users = (await h.manager.getTimeline(h.agent.id)).filter(
    (item) => item.type === "user_message",
  );
  expect(users).toContainEqual(
    expect.objectContaining({ messageId: "worker-steer", text: "Keep this worker result" }),
  );
  expect(users.some((item) => item.text.includes("Amble goal instructions:"))).toBe(false);
});

test.each(["withdrawal", "cleanup", "role-change"] as const)(
  "held target admission retains original %s denial",
  async (kind) => {
    const h = await harness();
    let alive = true;
    let write = true;
    let role = "owner";
    const assertOrigin = () => {
      if (!alive || !write) throw new Error("DEVELOPER_ACCESS_DENIED");
    };
    const rebind = (): AgentRunOptions => ({
      restartPrincipalId: "remote-owner",
      assertCanRun: assertOrigin,
      assertAdmissionCurrent: async () => assertOrigin(),
      goalAuthorityForAgent: rebind,
      assertGoalOriginCurrent: () => {
        if (role !== "owner") throw new Error("DEVELOPER_ACCESS_DENIED");
      },
    });
    const target = await heldSourceForTransfer(h, rebind());
    let release!: () => void;
    let entered!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const ready = new Promise<void>((resolve) => {
      entered = resolve;
    });
    h.authorizeWith(async (id, principal) => {
      expect(principal).toBe("remote-owner");
      if (id === target.id) {
        entered();
        await held;
      }
      return { assertCanRun: () => {} };
    });
    const transfer = h.manager
      .transferGoalForContextHandoff(h.agent.id, target.id, { goalUserRequest: false })
      .then(
        () => undefined,
        (error: unknown) => error,
      );
    await ready;
    if (kind === "withdrawal") write = false;
    if (kind === "cleanup") alive = false;
    if (kind === "role-change") role = "developer";
    release();
    const error = await transfer;
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("DEVELOPER_ACCESS_DENIED");
    expect(h.sessions[1].startTurn).not.toHaveBeenCalled();
  },
);

test("an empty first Goal successor pauses and saved intent cannot use generic restart recovery", async () => {
  const h = await harness();
  const target = await heldSourceForTransfer(h, { restartPrincipalId: "remote-owner" });
  const options = await h.manager.transferGoalForContextHandoff(h.agent.id, target.id, {
    goalUserRequest: false,
  });
  await startAgentRun(h.manager, target.id, "Continue from handoff", h.logger, {
    runOptions: { ...options, goalUserRequest: false },
  });
  await vi.waitFor(() =>
    expect(h.manager.getAgent(target.id)?.managedGoal?.goal.status).toBe("active"),
  );
  await h.manager.flush();
  const saved = await h.storage.get(target.id);
  if (!saved) throw new Error("Missing successor intent");
  expect(saved.restartRecovery).toMatchObject({
    principalId: "remote-owner",
    requiresLiveSession: true,
  });
  const { AgentRestartRecovery, RESTART_RECOVERY_PROMPT } =
    await import("./restart-recovery/index.js");
  const restore = vi.fn(async () => {});
  const resume = vi.fn(async () => {});
  const authorize = vi.fn(async () => {
    throw new Error("Unexpected automatic recovery");
  });
  const recovery = new AgentRestartRecovery({
    enabled: () => true,
    claim: (id) => h.storage.claimRestartRecovery(id),
    abandon: (id) => h.storage.dropRestartRecovery(id),
    list: async () => [saved],
    get: async () => saved,
    isRunning: () => false,
    prompt: () => RESTART_RECOVERY_PROMPT,
    restore,
    authorize,
    continue: resume,
    failed: async () => {},
    warn: () => {},
  });
  await recovery.start();
  expect(restore).not.toHaveBeenCalled();
  expect(authorize).not.toHaveBeenCalled();
  expect(resume).not.toHaveBeenCalled();
  const turnId = h.manager.getAgent(target.id)?.activeTurnId ?? undefined;
  h.sessions[1].emit({ type: "turn_completed", provider: "claude", turnId });
  await vi.waitFor(() =>
    expect(h.manager.getAgent(target.id)?.managedGoal).toMatchObject({
      goal: { status: "paused" },
      error: "AGENT_GOAL_NO_PROGRESS",
    }),
  );
  expect(h.sessions[1].startTurn).toHaveBeenCalledTimes(1);
});

test("handoff source summary retains the original Session authority and generation", async () => {
  const h = await harness();
  let allowed = true;
  await heldSourceForTransfer(h, {
    restartPrincipalId: "remote-owner",
    assertCanRun: () => {
      if (!allowed) throw new Error("DEVELOPER_ACCESS_DENIED");
    },
  });
  const sourceGoal = h.manager.getAgent(h.agent.id)?.managedGoal;
  const options = h.manager.goalOptionsForContextHandoffSource(h.agent.id, {
    goalUserRequest: false,
    goalHandoffSummary: true,
    goalHandoffSource: {
      agentId: h.agent.id,
      goalId: sourceGoal?.id,
      revision: sourceGoal?.revision,
    },
  });
  expect(options.restartPrincipalId).toBe("remote-owner");
  allowed = false;
  await expect(h.manager.runAgent(h.agent.id, "Summarize for handoff", options)).rejects.toThrow(
    "DEVELOPER_ACCESS_DENIED",
  );
  expect(h.first.startTurn).toHaveBeenCalledTimes(1);
  allowed = true;
  await h.command("/goal clear");
  await vi.waitFor(() => expect(h.snapshot().goal).toBeNull());
  await expect(h.manager.runAgent(h.agent.id, "Summarize for handoff", options)).rejects.toThrow(
    "AGENT_GOAL_CHANGED",
  );
  expect(h.first.startTurn).toHaveBeenCalledTimes(1);
});

test("stale handoff failure releases its reservation without pausing the newer Debug generation", async () => {
  const h = await harness();
  const service = h.installHandoff();
  let release!: () => void;
  let entered!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let holdAdmission = false;
  onTestFinished(() => release());
  await h.command("/goal Ship", {
    runOptions: {
      assertAdmissionCurrent: async () => {
        if (holdAdmission) {
          entered();
          await held;
        }
      },
    },
  });
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  holdAdmission = true;
  const turnId = h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined;
  h.first.emit({
    type: "usage_updated",
    provider: "claude",
    turnId,
    usage: { contextWindowUsedTokens: 95, contextWindowMaxTokens: 100 },
  });
  await ready;
  const before = h.snapshot();
  try {
    await h.manager.setAgentGoalMode(
      h.agent.id,
      {
        threadId: h.agent.id,
        goalId: before.workflowGoalId,
        objective: "Ship",
        createdAt: before.goal?.createdAt,
        expectedMode: "agent",
        mode: "debug",
      },
      async () => {},
    );
  } finally {
    holdAdmission = false;
    release();
  }
  await service.settled();
  await vi.waitFor(() =>
    expect(h.snapshot()).toMatchObject({ workflowMode: "debug", goal: { status: "active" } }),
  );
  expect(h.snapshot().error).not.toBe("AGENT_GOAL_START_FAILED");
  expect(h.first.steerActiveTurn).not.toHaveBeenCalled();
  h.settle();
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(2));
  expect(h.first.startTurn.mock.calls[1][1]?.taskMode).toBe("debug");
  await h.command("/goal pause");
  h.settle();
});

test("a handoff failure still pauses its current Goal generation", async () => {
  const h = await harness();
  const service = h.installHandoff();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  const turnId = h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined;
  h.first.emit({
    type: "usage_updated",
    provider: "claude",
    turnId,
    usage: { contextWindowUsedTokens: 95, contextWindowMaxTokens: 100 },
  });
  await vi.waitFor(() => expect(h.first.steerActiveTurn).toHaveBeenCalledTimes(1));
  await service.settled();
  h.settle("turn_completed", "No handoff summary was supplied.");
  await service.settled();
  await vi.waitFor(() =>
    expect(h.snapshot()).toMatchObject({
      goal: { status: "paused" },
      error: "AGENT_GOAL_START_FAILED",
    }),
  );
  expect(service.isTransitioning(h.agent.id)).toBe(false);
  expect(h.first.startTurn).toHaveBeenCalledTimes(1);
});

test("reconciling unchanged provider history with a goal-wrapped prompt reports no divergence and writes nothing", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  const turnId = h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined;
  const prompt = h.first.startTurn.mock.calls[0][0] as string;
  const live = { type: "user_message" as const, messageId: "goal-prompt", text: prompt };
  const dispatched: unknown[] = [];
  const unsubscribe = h.manager.subscribe((event) => dispatched.push(event), {
    agentId: h.agent.id,
    replayState: false,
  });
  h.first.emit({ type: "timeline", provider: "claude", turnId, item: live });
  await h.command("/goal clear");
  h.settle("turn_completed", "Working.");
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  await h.manager.flush();
  h.first.history.push(
    { type: "timeline", provider: "claude", turnId, item: live },
    {
      type: "timeline",
      provider: "claude",
      turnId,
      item: { type: "assistant_message", text: "Working." },
    },
  );
  const before = await h.manager.getTimeline(h.agent.id);
  expect(before).toContainEqual(
    expect.objectContaining({ type: "user_message", messageId: "goal-prompt" }),
  );
  expect(JSON.stringify(before)).not.toContain("Amble goal instructions:");
  for (let pass = 0; pass < 2; pass++) {
    expect(await h.manager.reconcileProviderHistory(h.agent.id)).toEqual({ kind: "unchanged" });
    expect(await h.manager.getTimeline(h.agent.id)).toEqual(before);
  }
  unsubscribe();
  // Clients get the sanitized prompt; the provider text stays on the host's row. Agent state
  // reaches clients as its payload projection, a stream event as the event itself.
  const clientFacing = JSON.stringify(
    dispatched.map((event) => {
      const value = event as { type: string; agent?: never; event?: unknown };
      if (value.type === "agent_state" && value.agent) return toAgentPayload(value.agent);
      if (value.type === "agent_stream") return value.event;
      return value;
    }),
  );
  expect(clientFacing).toContain('"type":"user_message"');
  expect(clientFacing).not.toContain("providerPromptText");
  expect(clientFacing).not.toContain("Amble goal instructions:");
});

test("a prompt that is only goal instructions adds no empty user row live or from provider history", async () => {
  const h = await harness();
  await h.command("/goal Ship");
  await vi.waitFor(() => expect(h.first.startTurn).toHaveBeenCalledTimes(1));
  const turnId = h.manager.getAgent(h.agent.id)?.activeTurnId ?? undefined;
  const proofs = (
    h.manager.getAgent(h.agent.id) as { goalHistoryProofs?: { instructions: string }[] }
  ).goalHistoryProofs;
  const instructions = proofs?.at(-1)?.instructions;
  expect(instructions).toEqual(expect.any(String));
  const echo = { type: "user_message" as const, messageId: "goal-only", text: instructions! };
  h.first.emit({ type: "timeline", provider: "claude", turnId, item: echo });
  await h.command("/goal clear");
  h.settle("turn_completed", "Done.");
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
  await h.manager.flush();
  h.first.history.push(
    { type: "timeline", provider: "claude", turnId, item: echo },
    {
      type: "timeline",
      provider: "claude",
      turnId,
      item: { type: "assistant_message", text: "Done." },
    },
  );
  const live = await h.manager.getTimeline(h.agent.id);
  // The provider history was read and matched, not rejected or skipped.
  expect(await h.manager.reconcileProviderHistory(h.agent.id)).toEqual({ kind: "unchanged" });
  const timeline = await h.manager.getTimeline(h.agent.id);
  expect(timeline).toEqual(live);
  expect(timeline).toContainEqual(
    expect.objectContaining({ type: "assistant_message", text: "Done." }),
  );
  const users = timeline.filter((item) => item.type === "user_message");
  expect(users.some((item) => !item.text.trim())).toBe(false);
  expect(JSON.stringify(timeline)).not.toContain("Amble goal instructions:");
});
