import { describe, expect, it } from "vitest";
import { AGENT_GOAL_METADATA_KEY } from "@getpaseo/protocol/agent-goal";
import { carriedManagedGoal, nativeGoalCommands } from "./carry.js";
import { createManagedGoal } from "./state.js";

function nativeRuntime(status: string, extra: Record<string, unknown> = {}) {
  return {
    provider: "codex",
    sessionId: "thread-1",
    extra: {
      [AGENT_GOAL_METADATA_KEY]: {
        version: 1,
        threadId: "thread-1",
        availability: "ready",
        goal: { objective: "Convert Amble to Rust", status, createdAt: 10, updatedAt: 20 },
        ...extra,
      },
    },
  };
}

describe("carriedManagedGoal", () => {
  it("keeps an existing managed goal as it is", () => {
    const managedGoal = createManagedGoal("Ship it", "agent");
    expect(carriedManagedGoal({ managedGoal })).toBe(managedGoal);
  });

  it("rebuilds a native goal that a provider limit stopped, and keeps it active", () => {
    const goal = carriedManagedGoal({ runtimeInfo: nativeRuntime("usageLimited") });
    expect(goal?.goal).toMatchObject({
      objective: "Convert Amble to Rust",
      status: "active",
      createdAt: 10,
    });
    expect(goal?.workflowMode).toBe("agent");
  });

  it("keeps a paused native goal paused", () => {
    expect(carriedManagedGoal({ runtimeInfo: nativeRuntime("paused") })?.goal.status).toBe(
      "paused",
    );
  });

  it("drops a finished goal and a chat with none", () => {
    expect(carriedManagedGoal({ runtimeInfo: nativeRuntime("complete") })).toBeUndefined();
    expect(carriedManagedGoal({})).toBeUndefined();
  });
});

describe("nativeGoalCommands", () => {
  it("sets the goal and pauses it when it was not active", () => {
    const goal = createManagedGoal("Ship it", "agent");
    expect(nativeGoalCommands(goal)).toEqual(["/goal Ship it"]);
    expect(nativeGoalCommands({ ...goal, goal: { ...goal.goal, status: "paused" } })).toEqual([
      "/goal Ship it",
      "/goal pause",
    ]);
  });
});
