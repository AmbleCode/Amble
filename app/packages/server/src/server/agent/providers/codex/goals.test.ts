import { describe, expect, it } from "vitest";
import { CodexGoalObserver, MULTITASK_GOAL_INSTRUCTIONS } from "./goals.js";

const native = (status = "active", objective = "Ship the app") => ({
  threadId: "a",
  objective,
  status,
  createdAt: 10,
  updatedAt: 11,
  tokensUsed: 100,
  timeUsedSeconds: 3,
  tokenBudget: 5000,
});

describe("native goal observation", () => {
  it.each(["agent", "plan", "debug", "multitask", "ask"] as const)(
    "keeps %s as the goal stage across native continuations and resume",
    (mode) => {
      const observer = new CodexGoalObserver();
      observer.observe("a", { goal: native() }, mode);
      observer.observe("a", { goal: native("paused") });
      observer.observe("a", { goal: native() });
      expect(observer.snapshot("a")).toMatchObject({
        workflowMode: mode,
        goal: { objective: "Ship the app", tokenBudget: 5000 },
      });
      expect(observer.snapshot("a").goal).not.toHaveProperty("executionMode");
      if (mode === "plan") expect(observer.instructions("a")).toBeUndefined();
      else expect(observer.instructions("a")).toContain(`Current goal stage: ${mode}.`);
      const retained = new CodexGoalObserver(observer.snapshot("a"));
      retained.observe("a", { goal: native() });
      expect(retained.snapshot("a").workflowMode).toBe(mode);
    },
  );
  it("keeps empty stale mutation outcomes unconfirmed until a matching fresh native read", async () => {
    const observer = new CodexGoalObserver();
    const revision = observer.observationRevision();
    observer.observe("a", { goal: native() });
    expect(observer.observeMutation("a", {}, "multitask", revision)).toBe(false);
    await observer.refresh({
      threadId: "a",
      isCurrent: () => true,
      mode: "multitask",
      expectedObjective: "Ship the app",
      expectedCreatedAt: 10,
      read: async () => ({ goal: native() }),
    });
    expect(observer.instructions("a")).toBe(MULTITASK_GOAL_INSTRUCTIONS);
  });

  it("never binds requested mode onto an unrelated or replacement goal from fallback read", async () => {
    for (const replacement of [native("active", "Another goal"), { ...native(), createdAt: 50 }]) {
      const observer = new CodexGoalObserver();
      await observer.refresh({
        threadId: "a",
        isCurrent: () => true,
        mode: "multitask",
        expectedObjective: "Ship the app",
        expectedCreatedAt: 10,
        read: async () => ({ goal: replacement }),
      });
      expect(observer.snapshot("a").goal?.taskMode).toBeUndefined();
    }
  });
  it("preserves newer unavailability and its error after stale same-goal intent confirmation", () => {
    const observer = new CodexGoalObserver();
    observer.observe("a", { goal: native("paused") }, "multitask");
    const revision = observer.observationRevision();
    observer.unavailable("a");
    const before = observer.snapshot("a");
    observer.observeMutation("a", { goal: native() }, "multitask", revision);
    expect(observer.snapshot("a")).toEqual(before);
    expect(observer.instructions("a")).toBeUndefined();
  });
  it("does not transfer Multitask intent across same-objective native threads", () => {
    const observer = new CodexGoalObserver();
    observer.observe("a", { goal: native() }, "multitask");
    observer.observe("b", { goal: { ...native(), threadId: "b" } });
    expect(observer.snapshot("b").goal?.taskMode).toBeUndefined();
  });

  it("never overwrites newer native pause or a new goal with delayed mutation outcomes", () => {
    const observer = new CodexGoalObserver();
    observer.observe("a", { goal: native() }, "multitask");
    const revision = observer.observationRevision();
    observer.observe("a", { goal: native("paused") });
    observer.observeMutation("a", { goal: native() }, "multitask", revision);
    expect(observer.snapshot("a").goal?.status).toBe("paused");
    const clearRevision = observer.observationRevision();
    observer.observe("a", { goal: native("active", "New goal") });
    observer.clearMutation("a", clearRevision);
    expect(observer.snapshot("a").goal?.objective).toBe("New goal");
  });
  it("accepts the documented omitted goal on reads without inventing mutation state", () => {
    const observer = new CodexGoalObserver();
    expect(observer.observeMutation("a", {}, "multitask")).toBe(false);
    expect(observer.observe("a", {})).toBe(true);
    expect(observer.snapshot("a")).toMatchObject({ availability: "ready", goal: null });
  });
  it("keeps Multitask policy outside the native objective and preserves actual accounting", () => {
    const observer = new CodexGoalObserver();
    expect(observer.observe("a", { goal: native() }, "multitask")).toBe(true);
    expect(observer.snapshot("a")).toMatchObject({
      availability: "ready",
      goal: {
        objective: "Ship the app",
        taskMode: "multitask",
        tokensUsed: 100,
        tokenBudget: 5000,
      },
    });
    expect(observer.instructions("a")).toBe(MULTITASK_GOAL_INSTRUCTIONS);
    expect(observer.snapshot("a").goal?.objective).not.toContain(MULTITASK_GOAL_INSTRUCTIONS);
  });

  it.each(["paused", "blocked", "usageLimited", "budgetLimited", "complete"])(
    "retains work but stops goal delegation policy when %s",
    (status) => {
      const observer = new CodexGoalObserver();
      observer.observe("a", { goal: native() }, "multitask");
      observer.observe("a", { goal: native(status) });
      expect(observer.snapshot("a").goal).toMatchObject({ status, taskMode: "multitask" });
      expect(observer.instructions("a")).toBeUndefined();
      const completedIdentity = observer.snapshot("a").workflowGoalId;
      observer.observe("a", { goal: native() });
      if (status === "complete") {
        expect(observer.snapshot("a").workflowGoalId).not.toBe(completedIdentity);
        expect(observer.snapshot("a").workflowMode).toBe("agent");
      } else expect(observer.instructions("a")).toBe(MULTITASK_GOAL_INSTRUCTIONS);
    },
  );

  it("restores mode only onto the same real goal after native verification", () => {
    const observer = new CodexGoalObserver();
    observer.observe("a", { goal: native() }, "multitask");
    const resumed = new CodexGoalObserver(observer.snapshot("a"));
    expect(resumed.instructions("a")).toBeUndefined();
    resumed.observe("a", { goal: native() });
    expect(resumed.instructions("a")).toBe(MULTITASK_GOAL_INSTRUCTIONS);
    resumed.observe("a", { goal: { ...native(), createdAt: 50 } });
    expect(resumed.snapshot("a").goal?.taskMode).toBeUndefined();
  });

  it("rejects another thread and does not transfer delegation to a new objective", () => {
    const observer = new CodexGoalObserver();
    observer.observe("a", { goal: native() }, "multitask");
    expect(observer.observe("b", { goal: native() })).toBe(false);
    expect(observer.snapshot("b").goal).toBeNull();
    observer.observe("a", { goal: native("active", "Different goal") });
    expect(observer.snapshot("a").workflowMode).toBe("agent");
    expect(observer.instructions("a")).not.toBe(MULTITASK_GOAL_INSTRUCTIONS);
  });

  it("seeds tool-created goals from the current request without changing an existing workflow", () => {
    const observer = new CodexGoalObserver();
    observer.setStartingMode("debug");
    observer.observe("a", { goal: native() });
    expect(observer.snapshot("a").workflowMode).toBe("debug");
    observer.setStartingMode("ask");
    observer.observe("a", { goal: native() });
    expect(observer.snapshot("a").workflowMode).toBe("debug");
    observer.observe("a", { goal: native("active", "New goal") });
    expect(observer.snapshot("a").workflowMode).toBe("ask");
  });

  it("changes only workflow metadata, retaining accounting and paused status", () => {
    const observer = new CodexGoalObserver();
    observer.observe("a", { goal: native("paused") }, "multitask");
    const before = observer.snapshot("a").goal!;
    observer.setMode({
      threadId: "a",
      objective: before.objective,
      createdAt: 10,
      expectedMode: "multitask",
      mode: "debug",
    });
    const { taskMode: _legacy, ...nativeBefore } = before;
    expect(observer.snapshot("a").goal).toEqual(nativeBefore);
    expect(observer.snapshot("a").workflowMode).toBe("debug");
    expect(() =>
      observer.setMode({
        threadId: "a",
        objective: before.objective,
        createdAt: 20,
        expectedMode: "debug",
        mode: "agent",
      }),
    ).toThrow("AGENT_GOAL_CHANGED");
    expect(observer.snapshot("a").workflowMode).toBe("debug");
  });

  it("retains the native-mode turn guard across restore and fences late acknowledgements", () => {
    const observer = new CodexGoalObserver();
    observer.observe("a", { goal: native("paused") }, "plan");
    observer.requireWorkflowTurn("a");
    const admitted = observer.snapshot("a");
    const retained = new CodexGoalObserver(admitted);
    retained.observe("a", { goal: native("paused") });
    expect(retained.snapshot("a").workflowNeedsUserTurn).toBe(true);
    retained.observe("a", { goal: native("paused", "Replacement") });
    retained.requireWorkflowTurn("a");
    retained.confirmWorkflowTurn(admitted);
    expect(retained.snapshot("a").workflowNeedsUserTurn).toBe(true);
    retained.confirmWorkflowTurn(retained.snapshot("a"));
    expect(retained.snapshot("a").workflowNeedsUserTurn).toBe(false);
  });

  it("keeps last-known work on read failure and redacts backend errors", async () => {
    const observer = new CodexGoalObserver();
    observer.observe("a", { goal: native() }, "multitask");
    await observer.refresh({
      threadId: "a",
      isCurrent: () => true,
      read: async () => {
        throw new Error("secret token backend error");
      },
    });
    expect(observer.snapshot("a")).toMatchObject({
      availability: "unavailable",
      goal: { objective: "Ship the app" },
    });
    expect(observer.snapshot("a").error).not.toContain("secret");
    expect(observer.instructions("a")).toBeUndefined();
  });

  it("cannot resurrect cleared state through a late native read", async () => {
    let finish!: (value: unknown) => void;
    const observer = new CodexGoalObserver();
    const read = observer.refresh({
      threadId: "a",
      isCurrent: () => true,
      read: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    observer.clear("a");
    finish({ goal: native() });
    await read;
    expect(observer.snapshot("a")).toMatchObject({ availability: "ready", goal: null });
  });

  it("ignores results after session disposal or replacement", async () => {
    const observer = new CodexGoalObserver();
    await observer.refresh({
      threadId: "a",
      isCurrent: () => false,
      read: async () => ({ goal: native() }),
    });
    expect(observer.snapshot("a").availability).toBe("unavailable");
  });
});
