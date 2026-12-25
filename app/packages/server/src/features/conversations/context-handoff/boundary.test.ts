import { describe, expect, test } from "vitest";
import { suggestHandoffBoundary, type BoundaryEvidence } from "./boundary.js";

function evidence(overrides: Partial<BoundaryEvidence> = {}): BoundaryEvidence {
  return { turnId: "turn-1", ...overrides };
}

describe("explicit task boundaries", () => {
  test.each(["plan", "ask"] as const)("%s mode suggests research-to-implementation", (taskMode) => {
    expect(suggestHandoffBoundary(evidence({ taskMode }))).toMatchObject({
      kind: "research-to-implementation",
    });
  });

  test.each([
    { taskMode: "debug" as const },
    { goal: goal("complete") },
    { lastTodo: { total: 2, completed: 2 } },
  ])("completed review/milestone suggests milestone-review: %j", (overrides) => {
    expect(suggestHandoffBoundary(evidence(overrides))).toMatchObject({
      kind: "milestone-review",
    });
  });

  test("incomplete milestone and ordinary work do not suggest", () => {
    expect(
      suggestHandoffBoundary(evidence({ lastTodo: { total: 2, completed: 1 } })),
    ).toBeUndefined();
    expect(suggestHandoffBoundary(evidence({ taskMode: "agent" }))).toBeUndefined();
    expect(suggestHandoffBoundary(evidence())).toBeUndefined();
  });

  test("an explicit completed task never suggests another handoff", () => {
    expect(
      suggestHandoffBoundary(
        evidence({ taskMode: "plan", lastAssistantText: "  <amble_task_complete/> Done" }),
      ),
    ).toBeUndefined();
  });

  test("duplicate evidence produces the same stable identity", () => {
    const first = suggestHandoffBoundary(evidence({ taskMode: "plan" }));
    const second = suggestHandoffBoundary(evidence({ taskMode: "plan" }));
    expect(first).toEqual(second);
  });

  test("a different turn or goal revision produces a new identity", () => {
    const first = suggestHandoffBoundary(evidence({ taskMode: "plan" }));
    const nextTurn = suggestHandoffBoundary(evidence({ taskMode: "plan", turnId: "turn-2" }));
    const nextGoal = suggestHandoffBoundary(
      evidence({ taskMode: "plan", goal: { ...goal("active"), revision: 3 } }),
    );
    expect(first?.id).not.toBe(nextTurn?.id);
    expect(first?.id).not.toBe(nextGoal?.id);
  });

  test("a completed todo advisory stays stable across ordinary turns", () => {
    const lastTodo = { total: 2, completed: 2 };
    const first = suggestHandoffBoundary(evidence({ turnId: "turn-1", lastTodo }));
    const next = suggestHandoffBoundary(evidence({ turnId: "turn-2", lastTodo }));
    expect(first?.kind).toBe("milestone-review");
    expect(first?.id).toBe(next?.id);
  });

  test("research evidence wins over a simultaneous milestone signal", () => {
    expect(
      suggestHandoffBoundary(evidence({ taskMode: "plan", lastTodo: { total: 1, completed: 1 } })),
    ).toMatchObject({ kind: "research-to-implementation" });
  });
});

function goal(status: "active" | "paused" | "blocked" | "complete") {
  return {
    id: "goal",
    status,
    workflowMode: "agent" as const,
    workflowNeedsUserTurn: false,
    revision: 2,
  };
}
