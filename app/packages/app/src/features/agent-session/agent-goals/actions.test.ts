import { afterEach, describe, expect, it, vi } from "vitest";
import { openGoalActions, type GoalActionContext } from "./actions";

const active = (): GoalActionContext => ({
  agentId: "coordinator",
  canAct: true,
  observation: {
    version: 1,
    threadId: "thread",
    availability: "ready",
    goal: { objective: "Ship Amble", status: "active", taskMode: "multitask" },
  },
});
const models: Array<ReturnType<typeof openGoalActions>> = [];
function mount(context = active(), send = vi.fn(async () => undefined)) {
  let current = context;
  const model = openGoalActions({ read: () => current, send });
  models.push(model);
  return {
    model,
    send,
    set: (next: GoalActionContext) => {
      current = next;
      model.observe(next.observation);
    },
  };
}
function beforeDispatch(fixture: ReturnType<typeof mount>, effect: () => void) {
  fixture.model.subscribe(() => {
    if (fixture.model.getState().pending) effect();
  });
}
afterEach(() => {
  models.splice(0).forEach((model) => model.close());
  vi.useRealTimers();
});

describe("native goal requests", () => {
  it("rejects a direct clear for a recreated timestamp-free goal before dispatch", async () => {
    const context = active();
    const observation = {
      ...context.observation,
      workflowGoalId: "first",
    } as typeof context.observation;
    const fixture = mount({ ...context, observation });
    beforeDispatch(fixture, () => {
      fixture.set({
        ...context,
        observation: { ...observation, workflowGoalId: "second" } as typeof observation,
      });
    });
    await fixture.model.request("clear");
    expect(fixture.send).not.toHaveBeenCalled();
    expect(fixture.model.getState().error).toContain("AGENT_GOAL_CHANGED");
  });
  it("sends raw immediate native command, preserves Multitask intent and awaits real status", async () => {
    const fixture = mount();
    await fixture.model.request("pause");
    expect(fixture.send).toHaveBeenCalledWith("coordinator", "/goal pause", {
      taskMode: "multitask",
    });
    expect(fixture.model.getState().pending).toBe("pause");
    expect(active().observation.goal?.status).toBe("active");
    fixture.set({
      ...active(),
      observation: {
        version: 1,
        threadId: "thread",
        availability: "ready",
        goal: { objective: "Ship Amble", status: "paused" },
      },
    });
    expect(fixture.model.getState()).toEqual({ pending: null, error: null });
  });
  it.each(["pause", "resume", "clear"] as const)(
    "rejects denied/offline %s requests",
    async (action) => {
      const denied = mount({ ...active(), canAct: false });
      await denied.model.request(action);
      expect(denied.send).not.toHaveBeenCalled();
    },
  );
  it("sends clear immediately and suppresses duplicates until the native cleared snapshot", async () => {
    const fixture = mount();
    const request = fixture.model.request("clear");
    expect(fixture.send).toHaveBeenCalledWith("coordinator", "/goal clear", {
      taskMode: "multitask",
    });
    await request;
    await fixture.model.request("clear");
    expect(fixture.send).toHaveBeenCalledTimes(1);
    expect(fixture.model.getState().pending).toBe("clear");
    fixture.set({
      ...active(),
      observation: { version: 1, threadId: "thread", availability: "ready", goal: null },
    });
    expect(fixture.model.getState()).toEqual({ pending: null, error: null });
  });
  it("rechecks revoked access and native session before direct clear dispatch", async () => {
    const fixture = mount();
    beforeDispatch(fixture, () => fixture.set({ ...active(), canAct: false }));
    await fixture.model.request("clear");
    expect(fixture.send).not.toHaveBeenCalled();
    expect(fixture.model.getState().error).toContain("AGENT_GOAL_CHANGED");
    const changed = mount();
    beforeDispatch(changed, () => {
      changed.set({
        ...active(),
        observation: {
          ...active().observation,
          threadId: "another",
          availability: "ready",
          version: 1,
        },
      });
    });
    await changed.model.request("clear");
    expect(changed.send).not.toHaveBeenCalled();
  });
  it("does not send a clear after unmount or disposal before dispatch", async () => {
    const unmounted = mount();
    unmounted.model.close();
    await unmounted.model.request("clear");
    expect(unmounted.send).not.toHaveBeenCalled();
    const fixture = mount();
    beforeDispatch(fixture, () => fixture.model.close());
    await fixture.model.request("clear");
    expect(fixture.send).not.toHaveBeenCalled();
  });
  it("does not clear a replacement goal with the same objective and native thread", async () => {
    const initial = active();
    if (initial.observation.goal) initial.observation.goal.createdAt = 100;
    const fixture = mount(initial);
    const replacement = active();
    if (replacement.observation.goal) replacement.observation.goal.createdAt = 200;
    beforeDispatch(fixture, () => fixture.set(replacement));
    await fixture.model.request("clear");
    expect(fixture.send).not.toHaveBeenCalled();
    expect(fixture.model.getState().error).toContain("AGENT_GOAL_CHANGED");
  });
  it("reports safe failure and unknown result without exposing native error text", async () => {
    const failed = mount(
      active(),
      vi.fn(async () => {
        throw new Error("secret token path");
      }),
    );
    await failed.model.request("pause");
    expect(failed.model.getState().error).toContain("AGENT_GOAL_ACTION_FAILED");
    expect(failed.model.getState().error).not.toContain("secret");
    vi.useFakeTimers();
    const fixture = mount();
    await fixture.model.request("pause");
    vi.advanceTimersByTime(20_000);
    expect(fixture.model.getState().error).toContain("AGENT_GOAL_UNCONFIRMED");
    expect(fixture.model.getState().pending).toBeNull();
  });
  it.each(["thread", "createdAt"])(
    "does not confirm a pause from a replacement %s after send",
    async (changedField) => {
      const initial = active();
      if (initial.observation.goal) initial.observation.goal.createdAt = 1;
      const fixture = mount(initial);
      await fixture.model.request("pause");
      const replacement = active();
      if (replacement.observation.availability === "ready" && replacement.observation.goal) {
        replacement.observation.goal.status = "paused";
        replacement.observation.goal.createdAt = changedField === "createdAt" ? 2 : 1;
        replacement.observation.threadId = changedField === "thread" ? "new-thread" : "thread";
      }
      fixture.set(replacement);
      expect(fixture.model.getState().pending).toBeNull();
      expect(fixture.model.getState().error).toContain("AGENT_GOAL_CHANGED");
    },
  );
  it("rejects replacement while clear is held and does not let an old acknowledgement affect a new request", async () => {
    let finish!: () => void;
    const send = vi.fn(
      () =>
        new Promise<undefined>((resolve) => {
          finish = () => resolve(undefined);
        }),
    );
    const fixture = mount(active(), send);
    const request = fixture.model.request("clear");
    await Promise.resolve();
    const replacement = active();
    if (replacement.observation.goal) replacement.observation.goal.createdAt = 2;
    fixture.set(replacement);
    expect(fixture.model.getState().error).toContain("AGENT_GOAL_CHANGED");
    fixture.set({
      ...replacement,
      observation: { version: 1, threadId: "thread", availability: "ready", goal: null },
    });
    finish();
    await request;
    expect(fixture.model.getState().error).toContain("AGENT_GOAL_CHANGED");
  });
});

describe("editing the goal in place", () => {
  const managed = (objective = "Ship Amble"): GoalActionContext => ({
    agentId: "coordinator",
    canAct: true,
    observation: {
      version: 1,
      engine: "managed",
      agentId: "coordinator",
      threadId: "coordinator",
      availability: "ready",
      goal: { objective, status: "active" },
      workflowGoalId: "goal-1",
    },
  });
  it("sends the identity it read and never sends a chat message", async () => {
    const send = vi.fn(async () => undefined);
    const edit = vi.fn(async () => undefined);
    const model = openGoalActions({ read: () => managed(), send, edit });
    models.push(model);
    await expect(model.edit("  Ship Amble today ")).resolves.toBe(true);
    expect(edit).toHaveBeenCalledWith("coordinator", {
      threadId: "coordinator",
      goalId: "goal-1",
      expectedObjective: "Ship Amble",
      objective: "Ship Amble today",
    });
    expect(send).not.toHaveBeenCalled();
    expect(model.getState()).toEqual({ pending: null, error: null });
  });
  it("shows the host's refusal when the goal changed", async () => {
    const edit = vi.fn(async () => {
      throw new Error("AGENT_GOAL_CHANGED");
    });
    const model = openGoalActions({ read: () => managed(), send: vi.fn(), edit });
    models.push(model);
    await expect(model.edit("Different")).resolves.toBe(false);
    expect(model.getState().error).toContain("AGENT_GOAL_CHANGED");
  });
  it("does not offer editing for native goals or without a host edit path", async () => {
    const edit = vi.fn(async () => undefined);
    const native = openGoalActions({ read: () => active(), send: vi.fn(), edit });
    models.push(native);
    await expect(native.edit("Other")).resolves.toBe(false);
    const none = openGoalActions({ read: () => managed(), send: vi.fn() });
    models.push(none);
    await expect(none.edit("Other")).resolves.toBe(false);
    expect(edit).not.toHaveBeenCalled();
  });
});
