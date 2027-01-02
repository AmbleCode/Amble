import { describe, expect, it, vi } from "vitest";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { readAgentGoalSnapshot } from "@getpaseo/protocol/agent-goal";
import { CodexAppServerAgentSession } from "./codex-app-server-agent.js";
import type { AgentRuntimeInfo, AgentStreamEvent } from "../agent-sdk-types.js";
import { asInternals } from "../../test-utils/class-mocks.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";

const goal = (status = "active") => ({
  threadId: "root",
  objective: "Ship the app",
  status,
  createdAt: 10,
  updatedAt: 11,
  tokensUsed: 20,
  tokenBudget: 5000,
  timeUsedSeconds: 2,
});

function fixture(options: { enabled?: boolean; retained?: unknown } = {}) {
  let currentGoal: unknown = null;
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    if (method === "thread/loaded/list") return { data: ["root"] };
    if (method === "thread/goal/get") return { goal: currentGoal };
    if (method === "thread/goal/set") {
      const input = params as { objective?: string; status: string };
      currentGoal = {
        ...goal(input.status),
        ...(input.objective === undefined && currentGoal && typeof currentGoal === "object"
          ? currentGoal
          : {}),
        ...(input.objective ? { objective: input.objective } : {}),
        status: input.status,
      };
      return { goal: currentGoal };
    }
    if (method === "thread/goal/clear") {
      currentGoal = null;
      return {};
    }
    return {};
  });
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/approved-project", model: "gpt-6.1-sol", modeId: "full-access" },
    options.retained ? { sessionId: "root", metadata: { ambleGoal: options.retained } } : null,
    createTestLogger(),
    () => {
      throw new Error("Offline goal tests must not start a provider");
    },
    {},
    false,
    options.enabled !== false,
  );
  const internals = asInternals<{
    connectionState: string;
    currentThreadId: string;
    savedThreadId: string | null;
    currentTurnId: string | null;
    activeForegroundTurnId: string | null;
    cachedRuntimeInfo: AgentRuntimeInfo | null;
    collaborationModes: Array<{ name: string; mode: string; model: string }>;
    client: { request: typeof request };
    await;
    handleNotification(method: string, params: unknown): void;
    buildTurnStartParams(prompt: string): Promise<{ params: Record<string, unknown> }>;
  }>(session);
  internals.connectionState = "connected";
  internals.currentThreadId = "root";
  // A thread Codex has written to disk is the only one a session reports.
  internals.savedThreadId = "root";
  // Upstream now applies instruction snapshots on thread load; this offline fixture has no server banner.
  (internals as unknown as { supportsInstructionSnapshots: boolean }).supportsInstructionSnapshots =
    true;
  internals.client = { request };
  internals.collaborationModes = [
    { name: "Plan", mode: "plan", model: "gpt-6.1-sol" },
    { name: "Code", mode: "code", model: "gpt-6.1-sol" },
  ];
  const events: AgentStreamEvent[] = [];
  session.subscribe((event) => events.push(event));
  return {
    session,
    internals,
    request,
    events,
    setNative: (value: unknown) => {
      currentGoal = value;
    },
  };
}

function expectGoalControlStatus(
  current: ReturnType<typeof readAgentGoalSnapshot>,
  command: string,
  taskMode: string,
) {
  if (command === "clear") expect(current?.goal).toBeNull();
  else
    expect(current?.goal?.status).toBe(
      command === "pause" || taskMode === "plan" ? "paused" : "active",
    );
}

describe("Codex goal controls and runtime UI state", () => {
  it("retains an explicit native Plan choice and requires matching native execution before Resume", async () => {
    const f = fixture();
    await f.session
      .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "plan" })
      ?.run({ emit: () => {} });
    await f.session.setGoalMode(
      {
        threadId: "root",
        objective: "Ship the app",
        createdAt: 10,
        expectedMode: "plan",
        mode: "agent",
      },
      async () => {},
    );
    await f.session.applyOptions({ plan_mode: true });
    await f.session.startTurn("Continue", { taskMode: "agent" });
    expect(f.request.mock.calls.find(([method]) => method === "turn/start")?.[1]).toMatchObject({
      collaborationMode: { mode: "plan" },
    });
    expect(f.session.describePersistence()?.metadata.ambleGoalExplicitPlanMode).toBe(true);
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.workflowNeedsUserTurn).toBe(
      true,
    );
    f.internals.activeForegroundTurnId = null;
    await f.session.applyOptions({ plan_mode: false });
    await f.session.startTurn("Use execution", { taskMode: "agent" });
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.workflowNeedsUserTurn).toBe(
      false,
    );
  });
  it("binds timestamp-free goal notifications before RPC acknowledgement and rejects a recreated goal", async () => {
    const f = fixture();
    const { createdAt: _createdAt, ...native } = goal();
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async (method, params) => {
      if (method === "thread/goal/set" && (params as { objective?: string }).objective) {
        f.setNative(native);
        await f.internals.handleNotification("thread/goal/updated", {
          threadId: "root",
          goal: native,
        });
        return { goal: native };
      }
      return original(method, params);
    });
    const create = () =>
      f.session
        .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "multitask" })
        ?.run({ emit: () => {} });
    await create();
    const before = readAgentGoalSnapshot(await f.session.getRuntimeInfo())!;
    expect(before.workflowMode).toBe("multitask");
    await f.internals.handleNotification("thread/goal/cleared", { threadId: "root" });
    await create();
    const current = readAgentGoalSnapshot(await f.session.getRuntimeInfo())!;
    expect(current.workflowGoalId).not.toBe(before.workflowGoalId);
    const input = {
      threadId: "root",
      objective: "Ship the app",
      expectedMode: "multitask" as const,
      mode: "debug" as const,
    };
    await expect(
      f.session.setGoalMode({ ...input, goalId: before.workflowGoalId }, async () => {}),
    ).rejects.toThrow("AGENT_GOAL_CHANGED");
    await expect(f.session.setGoalMode(input, async () => {})).rejects.toThrow(
      "AGENT_GOAL_CHANGED",
    );
    await f.session.setGoalMode({ ...input, goalId: current.workflowGoalId }, async () => {});
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.workflowMode).toBe("debug");
    await f.session
      .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "agent" })
      ?.run({ emit: () => {} });
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.workflowMode).toBe("debug");
  });
  it.each(["agent", "plan", "debug", "multitask", "ask"] as const)(
    "confirmed %s workflow preserves native objective, accounting and turn identity",
    async (mode) => {
      const f = fixture();
      await f.session
        .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "multitask" })
        ?.run({ emit: () => {} });
      const before = readAgentGoalSnapshot(await f.session.getRuntimeInfo())!;
      f.request.mockClear();
      const assertCanChange = vi.fn(async () => {});
      await f.session.setGoalMode(
        {
          threadId: "root",
          objective: "Ship the app",
          createdAt: 10,
          expectedMode: "multitask",
          mode,
        },
        assertCanChange,
      );
      const state = readAgentGoalSnapshot(await f.session.getRuntimeInfo())!;
      expect(state.workflowMode).toBe(mode);
      expect(state.goal).toMatchObject({
        objective: before.goal!.objective,
        tokensUsed: 20,
        tokenBudget: 5000,
        timeUsedSeconds: 2,
        status: mode === "plan" ? "paused" : "active",
      });
      expect(f.request.mock.calls.filter(([method]) => method.startsWith("turn/"))).toEqual([]);
      const changes = f.request.mock.calls.filter(([method]) => method === "thread/goal/set");
      expect(changes).toEqual(
        mode === "plan" ? [["thread/goal/set", { threadId: "root", status: "paused" }]] : [],
      );
      expect(assertCanChange).toHaveBeenCalled();
      const turn = await f.internals.buildTurnStartParams("Follow the selected workflow");
      expect(turn.params.collaborationMode).toMatchObject({
        mode: mode === "plan" ? "plan" : "code",
      });
    },
  );

  it("rechecks revoked access after a native read before changing workflow", async () => {
    const f = fixture();
    f.setNative(goal());
    await f.session.getRuntimeInfo();
    let allowed = true;
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async (method, params) => {
      const response = await original(method, params);
      if (method === "thread/goal/get") allowed = false;
      return response;
    });
    await expect(
      f.session.setGoalMode(
        {
          threadId: "root",
          objective: "Ship the app",
          createdAt: 10,
          expectedMode: "agent",
          mode: "debug",
        },
        async () => {
          if (!allowed) throw new Error("DEVELOPER_ACCESS_DENIED");
        },
      ),
    ).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.workflowMode).toBe("agent");
    expect(f.request.mock.calls.some(([method]) => method === "thread/goal/set")).toBe(false);
  });

  it("rejects a Plan transition if a foreground turn arrives during pause acknowledgement", async () => {
    const f = fixture();
    await f.session
      .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "multitask" })
      ?.run({ emit: () => {} });
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async (method, params) => {
      const response = await original(method, params);
      if (method === "thread/goal/set") f.internals.currentTurnId = "arrived";
      return response;
    });
    await expect(
      f.session.setGoalMode(
        {
          threadId: "root",
          objective: "Ship the app",
          createdAt: 10,
          expectedMode: "multitask",
          mode: "plan",
        },
        async () => {},
      ),
    ).rejects.toThrow("AGENT_GOAL_MODE_BUSY");
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.workflowMode).toBe("multitask");
    expect(f.request.mock.calls.some(([method]) => method === "turn/interrupt")).toBe(false);
  });

  it("rejects a replacement goal and a Plan switch during an active turn", async () => {
    const f = fixture();
    f.setNative(goal());
    await f.session.getRuntimeInfo();
    f.setNative({ ...goal(), createdAt: 50 });
    const input = {
      threadId: "root",
      objective: "Ship the app",
      createdAt: 10,
      expectedMode: "agent" as const,
      mode: "debug" as const,
    };
    await expect(f.session.setGoalMode(input, async () => {})).rejects.toThrow(
      "AGENT_GOAL_CHANGED",
    );
    f.internals.currentTurnId = "running";
    await expect(f.session.setGoalMode({ ...input, mode: "plan" }, async () => {})).rejects.toThrow(
      "AGENT_GOAL_MODE_BUSY",
    );
    expect(
      f.request.mock.calls.some(
        ([method]) => method === "thread/goal/set" || method === "turn/interrupt",
      ),
    ).toBe(false);
  });

  it("leaving Plan requires a real user turn before automatic resume", async () => {
    const f = fixture();
    await f.session
      .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "plan" })
      ?.run({ emit: () => {} });
    await f.session.setGoalMode(
      {
        threadId: "root",
        objective: "Ship the app",
        createdAt: 10,
        expectedMode: "plan",
        mode: "agent",
      },
      async () => {},
    );
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())).toMatchObject({
      workflowMode: "agent",
      workflowNeedsUserTurn: true,
      goal: { status: "paused" },
    });
    f.request.mockClear();
    await f.session
      .tryHandleOutOfBand?.("/goal resume")
      ?.run({ emit: (event) => f.events.push(event) });
    expect(f.request.mock.calls.some(([method]) => method === "thread/goal/set")).toBe(false);
    await f.session.startTurn("Continue in Agent", { taskMode: "agent" });
    expect(f.request.mock.calls.find(([method]) => method === "turn/start")?.[1]).toMatchObject({
      collaborationMode: { mode: "code" },
    });
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.workflowNeedsUserTurn).toBe(
      false,
    );
    await f.session.tryHandleOutOfBand?.("/goal resume")?.run({ emit: () => {} });
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.goal?.status).toBe("active");
  });
  it.each(["agent", "plan", "debug", "multitask", "ask"] as const)(
    "%s controls preserve the goal and budget without starting or replacing a turn",
    async (taskMode) => {
      const f = fixture();
      const objective = "x".repeat(3990);
      await f.session
        .tryHandleOutOfBand?.(`/goal ${objective}`, { taskMode })
        ?.run({ emit: () => {} });
      expect(f.request).toHaveBeenCalledWith("thread/goal/set", {
        threadId: "root",
        objective,
        status: taskMode === "plan" ? "paused" : "active",
      });
      const state = readAgentGoalSnapshot(await f.session.getRuntimeInfo());
      expect(state?.goal?.objective).toBe(objective);
      expect(state?.goal?.tokenBudget).toBe(5000);
      expect(state?.workflowMode).toBe(taskMode);
      expect(state?.goal?.taskMode).toBe(taskMode === "multitask" ? "multitask" : undefined);
      for (const command of ["pause", "resume", "clear"]) {
        await f.session
          .tryHandleOutOfBand?.(`/goal ${command}`, { taskMode })
          ?.run({ emit: () => {} });
        const current = readAgentGoalSnapshot(await f.session.getRuntimeInfo());
        expectGoalControlStatus(current, command, taskMode);
      }
      expect(f.request.mock.calls.filter(([method]) => method.startsWith("turn/"))).toEqual([]);
      expect(
        f.request.mock.calls.filter(
          ([method, params]) =>
            method === "thread/goal/set" &&
            (params as Record<string, unknown>).objective !== undefined,
        ),
      ).toHaveLength(1);
    },
  );

  it.each(["agent", "plan", "debug", "multitask", "ask"] as const)(
    "pause/resume from %s retain the explicitly chosen Multitask goal policy",
    async (taskMode) => {
      const f = fixture();
      await f.session
        .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "multitask" })
        ?.run({ emit: () => {} });
      for (const command of ["pause", "resume"]) {
        await f.session
          .tryHandleOutOfBand?.(`/goal ${command}`, { taskMode })
          ?.run({ emit: () => {} });
        expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.goal?.taskMode).toBe(
          "multitask",
        );
      }
    },
  );

  it.each(["set", "clear"])(
    "retains a newer native notification after an old %s RPC resolves",
    async (kind) => {
      const f = fixture();
      await f.session.getRuntimeInfo();
      let resolve!: (result: unknown) => void;
      const original = f.request.getMockImplementation()!;
      f.request.mockImplementation(async (method: string, params?: unknown) => {
        if (method === `thread/goal/${kind}`)
          return new Promise((done) => {
            resolve = done;
          });
        return original(method, params);
      });
      const command = f.session
        .tryHandleOutOfBand?.(kind === "clear" ? "/goal clear" : "/goal Ship the app", {
          taskMode: "multitask",
        })
        ?.run({ emit: () => {} });
      await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
      const newer =
        kind === "clear" ? { ...goal(), objective: "New goal", createdAt: 40 } : goal("paused");
      await f.internals.handleNotification("thread/goal/updated", {
        threadId: "root",
        goal: newer,
      });
      resolve(kind === "clear" ? {} : { goal: goal() });
      await command;
      expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.goal).toMatchObject({
        objective: newer.objective,
        status: newer.status,
        createdAt: newer.createdAt,
      });
    },
  );

  it("cannot retarget a queued goal clear after native session replacement", async () => {
    const f = fixture();
    await f.session.getRuntimeInfo();
    let resolve!: (result: unknown) => void;
    const original = f.request.getMockImplementation()!;
    f.request.mockImplementation(async (method: string, params?: unknown) => {
      if (method === "thread/goal/set")
        return new Promise((done) => {
          resolve = done;
        });
      return original(method, params);
    });
    const setting = f.session.tryHandleOutOfBand?.("/goal Ship the app")?.run({ emit: () => {} });
    await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
    const clearing = f.session
      .tryHandleOutOfBand?.("/goal clear")
      ?.run({ emit: (event) => f.events.push(event) });
    f.internals.currentThreadId = "replacement";
    f.internals.savedThreadId = "replacement";
    resolve({ goal: goal() });
    await Promise.all([setting, clearing]);
    expect(f.request.mock.calls.some(([method]) => method === "thread/goal/clear")).toBe(false);
    expect(f.events.at(-1)).toMatchObject({
      type: "timeline",
      item: { text: expect.stringContaining("AGENT_GOAL_CHANGED") },
    });
  });
  it("sets a raw Multitask objective, publishes actual state, and persists its mode", async () => {
    const f = fixture();
    await f.session.getRuntimeInfo();
    await f.session
      .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "multitask" })
      ?.run({ emit: (event) => f.events.push(event) });
    expect(f.request).toHaveBeenCalledWith("thread/goal/set", {
      threadId: "root",
      objective: "Ship the app",
      status: "active",
    });
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.goal).toMatchObject({
      objective: "Ship the app",
      status: "active",
      taskMode: "multitask",
    });
    expect(f.session.describePersistence()?.metadata?.ambleGoal).toMatchObject({
      goal: { taskMode: "multitask" },
    });
    expect(f.events.some((event) => event.type === "model_changed")).toBe(true);
    expect(
      f.request.mock.calls.some(
        ([method]) => method === "turn/interrupt" || method === "turn/start",
      ),
    ).toBe(false);
  });

  it.each(
    (["plan", "debug", "multitask", "ask"] as const).flatMap((mode) =>
      ["pause", "resume", "clear"].map((command) => ({ mode, command })),
    ),
  )(
    "handles the exact previous-client $mode envelope for /goal $command without creating a new objective",
    async ({ mode, command }) => {
      const f = fixture();
      const suffix = buildTaskModePrompt({ mode, text: "request" }).slice("request".length);
      await f.session.tryHandleOutOfBand?.(`/goal ${command}${suffix}`)?.run({ emit: () => {} });
      const mutation = f.request.mock.calls.find(
        ([method]) => method === (command === "clear" ? "thread/goal/clear" : "thread/goal/set"),
      );
      expect(mutation?.[1]).not.toHaveProperty("objective");
      expect(mutation?.[1]).toMatchObject({
        threadId: "root",
        ...(command === "clear" ? {} : { status: command === "pause" ? "paused" : "active" }),
      });
    },
  );

  it("tracks native goal updates and clear, ignoring child threads", async () => {
    const f = fixture();
    await f.session.getRuntimeInfo();
    await f.internals.handleNotification("thread/goal/updated", {
      threadId: "other",
      goal: { ...goal(), threadId: "other" },
    });
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.goal).toBeNull();
    await f.internals.handleNotification("thread/goal/updated", {
      threadId: "root",
      goal: goal("complete"),
    });
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.goal?.status).toBe("complete");
    await f.internals.handleNotification("thread/goal/cleared", { threadId: "root" });
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())?.goal).toBeNull();
  });

  it("applies the retained delegation policy to each native continuation without an objective suffix", async () => {
    const f = fixture();
    await f.session.getRuntimeInfo();
    await f.session
      .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "multitask" })
      ?.run({ emit: () => {} });
    for (const id of ["native-turn-1", "native-turn-2"]) {
      await f.internals.handleNotification("turn/started", { threadId: "root", turn: { id } });
      await Promise.resolve();
    }
    const steering = f.request.mock.calls.filter(([method]) => method === "turn/steer");
    expect(steering).toHaveLength(2);
    expect(
      steering.map(([, params]) => (params as { expectedTurnId: string }).expectedTurnId),
    ).toEqual(["native-turn-1", "native-turn-2"]);
    expect(steering[0]?.[1]).toMatchObject({
      input: [{ type: "text", text: expect.stringContaining("get_multitask_teams") }],
    });
    const mutations = f.request.mock.calls.filter(([method]) => method === "thread/goal/set");
    expect(mutations).toHaveLength(1);
    expect(mutations[0]?.[1]).toMatchObject({ objective: "Ship the app" });
  });

  it("does not expose support or intercept commands with an older native runtime", async () => {
    const f = fixture({ enabled: false });
    expect(f.session.tryHandleOutOfBand?.("/goal Work")).toBeNull();
    expect(readAgentGoalSnapshot(await f.session.getRuntimeInfo())).toBeUndefined();
    expect(f.request.mock.calls.some(([method]) => method === "thread/goal/get")).toBe(false);
  });

  it("keeps a late goal mutation response out of a replacement native session", async () => {
    const f = fixture();
    await f.session.getRuntimeInfo();
    // This connection already holds the thread, so the command does not resume it first.
    (f.internals as unknown as { attachedThreadId: string }).attachedThreadId = "root";
    let resolve!: (result: unknown) => void;
    f.request.mockImplementation(async (method: string) => {
      if (method === "thread/loaded/list") return { data: ["root"] };
      return new Promise((done) => {
        resolve = done;
      });
    });
    const command = f.session
      .tryHandleOutOfBand?.("/goal Ship the app", { taskMode: "multitask" })
      ?.run({ emit: (event) => f.events.push(event) });
    await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
    f.internals.currentThreadId = "replacement";
    f.internals.savedThreadId = "replacement";
    resolve({ goal: goal() });
    await command;
    expect(
      f.events
        .filter((event) => event.type === "model_changed")
        .some((event) => readAgentGoalSnapshot(event.runtimeInfo)?.goal !== null),
    ).toBe(false);
    expect(f.events.at(-1)).toMatchObject({
      type: "timeline",
      item: { text: expect.stringContaining("AGENT_GOAL_CHANGED") },
    });
  });
});
