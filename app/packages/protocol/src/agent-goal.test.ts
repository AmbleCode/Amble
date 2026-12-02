import { describe, expect, it } from "vitest";
import {
  AGENT_GOAL_METADATA_KEY,
  AgentGoalSnapshotSchema,
  AgentGoalModeChangeSchema,
  readAgentGoalSnapshot,
} from "./agent-goal.js";

describe("agent goal runtime contract", () => {
  it("binds managed goals to the current host agent even before a native thread exists", () => {
    const managed = {
      version: 1,
      engine: "managed",
      agentId: "a",
      threadId: "a",
      availability: "ready",
      goal: { objective: "Ship", status: "active" },
    };
    const runtime = { sessionId: null, extra: { [AGENT_GOAL_METADATA_KEY]: managed } };
    expect(readAgentGoalSnapshot(runtime, "a")).toEqual(managed);
    expect(readAgentGoalSnapshot(runtime, "b")).toBeUndefined();
    expect(readAgentGoalSnapshot(runtime)).toBeUndefined();
    expect(readAgentGoalSnapshot({ sessionId: "a", extra: runtime.extra }, "b")).toBeUndefined();
  });
  it("keeps workflow configuration beside native goal state and accepts older snapshots", () => {
    const native = { objective: "Ship", status: "active", tokenBudget: 1000, tokensUsed: 12 };
    const parsed = AgentGoalSnapshotSchema.parse({
      version: 1,
      threadId: "a",
      availability: "ready",
      goal: native,
      workflowMode: "debug",
      modeChangeSupported: true,
    });
    expect(parsed.goal).toEqual(native);
    expect(parsed.workflowMode).toBe("debug");
    expect(AgentGoalSnapshotSchema.parse({ ...parsed, workflowMode: undefined }).goal).toEqual(
      native,
    );
    expect(
      AgentGoalModeChangeSchema.safeParse({
        threadId: "a",
        objective: "x".repeat(4001),
        expectedMode: "agent",
        mode: "ask",
      }).success,
    ).toBe(false);
    expect(
      AgentGoalModeChangeSchema.safeParse({
        threadId: "a",
        objective: "🙂".repeat(4000),
        expectedMode: "agent",
        mode: "ask",
      }).success,
    ).toBe(true);
    expect(
      AgentGoalModeChangeSchema.safeParse({
        threadId: "a",
        objective: "Ship",
        expectedMode: "multitask",
        mode: "orchestrate",
      }).success,
    ).toBe(false);
  });
  const snapshot = {
    version: 1,
    threadId: "thread-a",
    availability: "ready",
    goal: { objective: "Ship the app", status: "active", taskMode: "multitask" },
  };

  it("retains native goal status and optional Multitask intent", () => {
    expect(AgentGoalSnapshotSchema.parse(snapshot)).toEqual(snapshot);
  });

  it("fences retained metadata by the native thread identity", () => {
    expect(
      readAgentGoalSnapshot({
        sessionId: "thread-b",
        extra: { [AGENT_GOAL_METADATA_KEY]: snapshot },
      }),
    ).toBeUndefined();
    expect(
      readAgentGoalSnapshot({
        sessionId: "thread-a",
        extra: { [AGENT_GOAL_METADATA_KEY]: snapshot },
      }),
    ).toEqual(snapshot);
  });

  it("keeps old peers and malformed metadata distinct from an empty goal", () => {
    expect(readAgentGoalSnapshot({ sessionId: "thread-a" })).toBeUndefined();
    expect(
      readAgentGoalSnapshot({
        sessionId: "thread-a",
        extra: {
          [AGENT_GOAL_METADATA_KEY]: {
            ...snapshot,
            goal: { objective: "Work", status: "made-up" },
          },
        },
      }),
    ).toBeUndefined();
    expect(AgentGoalSnapshotSchema.parse({ ...snapshot, goal: null }).goal).toBeNull();
  });

  it.each(["paused", "blocked", "usageLimited", "budgetLimited", "complete"])(
    "preserves native %s instead of reporting completion",
    (status) => {
      expect(
        AgentGoalSnapshotSchema.parse({ ...snapshot, goal: { objective: "Work", status } }).goal
          ?.status,
      ).toBe(status);
    },
  );
});
