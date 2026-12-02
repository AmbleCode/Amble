import { describe, expect, it } from "vitest";
import { AGENT_GOAL_METADATA_KEY } from "@getpaseo/protocol/agent-goal";
import { goalActions, readAgentGoal, supportsAgentGoal, supportsGoalCommand } from "./observation";

describe("goal observation", () => {
  it("binds managed goals to their host agent while preserving an empty Clear confirmation", () => {
    const runtimeInfo = {
      sessionId: "native-session",
      extra: {
        [AGENT_GOAL_METADATA_KEY]: {
          version: 1,
          engine: "managed",
          agentId: "host-agent",
          threadId: "host-agent",
          availability: "ready",
          goal: null,
        },
      },
    };
    expect(readAgentGoal(runtimeInfo, "host-agent")).toMatchObject({
      availability: "ready",
      goal: null,
    });
    expect(readAgentGoal(runtimeInfo, "another-agent").availability).toBe("unknown");
  });
  it("keeps automatic Resume behind native Plan and a pending mode turn", () => {
    const snapshot = {
      version: 1 as const,
      threadId: "thread",
      availability: "ready" as const,
      goal: { objective: "Ship", status: "paused" as const },
    };
    expect(goalActions({ ...snapshot, workflowMode: "plan" })).toEqual(["clear"]);
    expect(
      goalActions({ ...snapshot, workflowMode: "agent", workflowNeedsUserTurn: true }),
    ).toEqual(["clear"]);
    expect(
      goalActions({ ...snapshot, workflowMode: "agent", workflowNeedsUserTurn: false }),
    ).toEqual(["resume", "clear"]);
  });
  it("distinguishes unsupported, invalid and a matching native thread", () => {
    expect(readAgentGoal(undefined).availability).toBe("unsupported");
    expect(
      readAgentGoal({
        sessionId: "new",
        extra: {
          [AGENT_GOAL_METADATA_KEY]: {
            version: 1,
            threadId: "old",
            availability: "ready",
            goal: null,
          },
        },
      }).availability,
    ).toBe("unknown");
    expect(
      readAgentGoal({
        sessionId: "native",
        extra: {
          [AGENT_GOAL_METADATA_KEY]: {
            version: 1,
            threadId: "native",
            availability: "ready",
            goal: null,
          },
        },
      }),
    ).toMatchObject({ availability: "ready", goal: null });
    expect(
      readAgentGoal({
        sessionId: "native",
        extra: { [AGENT_GOAL_METADATA_KEY]: { objective: "Invented" } },
      }).availability,
    ).toBe("unknown");
  });
  it("preserves the last native goal on read failure", () => {
    const goal = { objective: "Ship the app", status: "paused" };
    const result = readAgentGoal({
      sessionId: "native",
      extra: {
        [AGENT_GOAL_METADATA_KEY]: {
          version: 1,
          threadId: "native",
          availability: "unavailable",
          goal,
        },
      },
    });
    expect(result).toMatchObject({ availability: "unavailable", goal });
    expect(goalActions(result)).toEqual([]);
  });
  it("requires native command metadata rather than a skill name or provider guess", () => {
    expect(
      supportsGoalCommand([{ name: "goal", kind: "skill", description: "", argumentHint: "" }]),
    ).toBe(false);
    expect(
      supportsGoalCommand([{ name: "goal", kind: "command", description: "", argumentHint: "" }]),
    ).toBe(true);
    expect(supportsGoalCommand([])).toBe(false);
  });
  it("retains every native status and only offers its relevant actions", () => {
    for (const status of [
      "active",
      "paused",
      "blocked",
      "usageLimited",
      "budgetLimited",
      "complete",
    ] as const) {
      const observation = {
        version: 1 as const,
        threadId: "native",
        availability: "ready" as const,
        goal: { objective: "Ship", status },
      };
      let expected = ["resume", "clear"];
      if (status === "active") expected = ["pause", "clear"];
      if (status === "complete") expected = ["clear"];
      expect(goalActions(observation)).toEqual(expected);
    }
  });
  it("uses matching native metadata as support without a catalog; unavailable does not permit mutation", () => {
    for (const availability of ["ready", "unavailable"] as const) {
      const observation = readAgentGoal({
        sessionId: "thread",
        extra: {
          [AGENT_GOAL_METADATA_KEY]: {
            version: 1,
            threadId: "thread",
            availability,
            goal: { objective: "Ship Amble", status: "active" },
          },
        },
      });
      expect(supportsAgentGoal(observation, [])).toBe(true);
      expect(goalActions(observation)).toEqual(availability === "ready" ? ["pause", "clear"] : []);
    }
    expect(supportsAgentGoal(readAgentGoal(undefined), [])).toBe(false);
  });
});
