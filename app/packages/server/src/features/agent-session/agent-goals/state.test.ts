import { describe, expect, it } from "vitest";
import {
  createManagedGoal,
  changeManagedGoalStatus,
  changeManagedGoalMode,
  editManagedGoalObjective,
  managedGoalSnapshot,
  reportManagedGoal,
  restoreManagedGoal,
} from "./state.js";
import { prepareManagedGoalPrompt, readGoalTurnReport } from "./prompt.js";
import { parseManagedGoalCommand, withGoalCommand } from "./commands.js";

describe("provider-independent goal state", () => {
  it("keeps unknown accounting absent and binds the snapshot to the host agent", () => {
    const state = createManagedGoal("Ship the app", "agent");
    const snapshot = managedGoalSnapshot("host-agent", state);
    expect(snapshot).toMatchObject({
      engine: "managed",
      agentId: "host-agent",
      threadId: "host-agent",
    });
    expect(snapshot.goal).toMatchObject({
      objective: "Ship the app",
      status: "active",
      tokenBudget: null,
    });
    expect(snapshot.goal?.tokensUsed).toBeUndefined();
  });
  it("bounds the actual objective by Unicode characters", () => {
    expect(createManagedGoal("🙂".repeat(4000), "agent").goal.objective).toHaveLength(8000);
    expect(() => createManagedGoal("🙂".repeat(4001), "agent")).toThrow(
      "AGENT_GOAL_INVALID_OBJECTIVE",
    );
    expect(() => createManagedGoal("  ", "agent")).toThrow("AGENT_GOAL_INVALID_OBJECTIVE");
  });
  it("restores durable active intent paused without fabricating execution authority", () => {
    const goal = createManagedGoal("Ship", "multitask");
    expect(restoreManagedGoal(goal)).toMatchObject({
      id: goal.id,
      workflowMode: "multitask",
      goal: { status: "paused" },
    });
    expect(restoreManagedGoal({ nonsense: true })).toBeUndefined();
    expect(restoreManagedGoal(changeManagedGoalStatus(goal, "blocked"))?.goal.status).toBe(
      "blocked",
    );
  });
  it("requires current identity and evidence for actual completion", () => {
    const state = createManagedGoal("Ship", "agent");
    expect(() =>
      reportManagedGoal(state, { goalId: "foreign", status: "complete", evidence: "Tests pass" }),
    ).toThrow("AGENT_GOAL_CHANGED");
    expect(() =>
      reportManagedGoal(state, { goalId: state.id, status: "complete", evidence: " " }),
    ).toThrow("AGENT_GOAL_EVIDENCE_REQUIRED");
    const completed = reportManagedGoal(state, {
      goalId: state.id,
      status: "complete",
      evidence: "Tests and requested behavior verified",
    });
    expect(completed.goal.status).toBe("complete");
    expect(() => changeManagedGoalStatus(completed, "active")).toThrow(
      "AGENT_GOAL_ALREADY_COMPLETE",
    );
    expect(() =>
      reportManagedGoal(changeManagedGoalStatus(state, "paused"), {
        goalId: state.id,
        status: "complete",
        evidence: "Done",
      }),
    ).toThrow("AGENT_GOAL_CHANGED");
  });
  it("retains the objective and gates Resume through both Plan boundaries", () => {
    const state = createManagedGoal("Ship", "agent");
    const change = {
      threadId: "a",
      goalId: state.id,
      objective: "Ship",
      createdAt: state.goal.createdAt,
      expectedMode: "agent" as const,
      mode: "plan" as const,
    };
    const planning = changeManagedGoalMode("a", state, change);
    expect(planning).toMatchObject({
      id: state.id,
      workflowMode: "plan",
      workflowNeedsUserTurn: true,
      goal: { objective: "Ship", status: "paused" },
    });
    const leaving = changeManagedGoalMode("a", planning, {
      ...change,
      expectedMode: "plan",
      mode: "debug",
    });
    expect(() => changeManagedGoalStatus(leaving, "active")).toThrow(
      "AGENT_GOAL_NEXT_REQUEST_REQUIRED",
    );
    expect(() => changeManagedGoalMode("b", state, change)).toThrow("AGENT_GOAL_CHANGED");
  });
});

describe("goal commands and turn receipts", () => {
  it("keeps goal controls and ordinary requests distinct", () => {
    expect(parseManagedGoalCommand("/goal pause")).toEqual({ kind: "pause", mode: "agent" });
    expect(parseManagedGoalCommand("/goal Make a release")).toEqual({
      kind: "set",
      objective: "Make a release",
      mode: "agent",
    });
    expect(parseManagedGoalCommand("/goalkeeper")).toBeNull();
    expect(parseManagedGoalCommand([{ type: "text", text: "/goal clear" }])).toBeNull();
    const commands = withGoalCommand([]);
    expect(withGoalCommand(commands)).toEqual(commands);
  });
  it("uses a fresh admitted-turn receipt and rejects quoted, foreign and incomplete reports", () => {
    const state = createManagedGoal("Ship", "agent");
    const prepared = prepareManagedGoalPrompt("User request", state);
    const other = prepareManagedGoalPrompt("User request", state);
    const text = `Verified the requested behavior.\nAMBLE_GOAL_REPORT ${prepared.report.nonce} ${JSON.stringify({ status: "complete", evidence: "Checks pass" })}`;
    expect(readGoalTurnReport(text, prepared.report)).toEqual({
      status: "complete",
      evidence: "Checks pass",
      text: "Verified the requested behavior.",
    });
    expect(readGoalTurnReport(text, other.report)).toBeUndefined();
    expect(readGoalTurnReport(text + "\n```", prepared.report)).toBeUndefined();
    expect(
      readGoalTurnReport(`AMBLE_GOAL_REPORT ${prepared.report.nonce} {}`, prepared.report),
    ).toBeUndefined();
    expect(
      readGoalTurnReport(`AMBLE_GOAL_REPORT ${prepared.report.nonce} {`, prepared.report),
    ).toBeUndefined();
  });
  it("preserves image identity and the original request while adding goal guidance", () => {
    const image = { type: "image" as const, data: "bytes", mimeType: "image/png" };
    const original = [{ type: "text" as const, text: "Change this app" }, image];
    const prepared = prepareManagedGoalPrompt(original, createManagedGoal("Ship", "multitask"));
    expect(Array.isArray(prepared.prompt) && prepared.prompt.slice(0, 2)).toEqual(original);
    expect(original).toHaveLength(2);
  });
});

// Cases adapted from Hermes Agent tests/tui_gateway/test_session_control.py
// test_edit_changes_only_goal_text_and_next_prompt (MIT, Copyright (c) 2025 Nous Research)
// at 613a54a30. Test label: hermes-conduit.
describe("editing a goal in place (hermes-conduit)", () => {
  const edit = (state: ReturnType<typeof createManagedGoal>, objective: string) => ({
    threadId: "agent",
    goalId: state.id,
    expectedObjective: state.goal.objective,
    objective,
  });
  it("changes only the objective and keeps status, mode and judge", () => {
    const paused = changeManagedGoalStatus(
      createManagedGoal("Check the deployment", "agent"),
      "paused",
    );
    const edited = editManagedGoalObjective(
      "agent",
      paused,
      edit(paused, "Check the deployment\nReport failures"),
    );
    expect(edited.goal.objective).toBe("Check the deployment\nReport failures");
    expect(edited.goal.status).toBe("paused");
    expect(edited.workflowMode).toBe(paused.workflowMode);
    expect(edited.id).toBe(paused.id);
    expect(edited.goal.createdAt).toBe(paused.goal.createdAt);
    expect(edited.revision).toBe(paused.revision + 1);
  });
  it("refuses a goal that changed under the editor", () => {
    const state = createManagedGoal("Ship", "agent");
    expect(() =>
      editManagedGoalObjective("agent", state, {
        ...edit(state, "Ship it"),
        expectedObjective: "Other",
      }),
    ).toThrow("AGENT_GOAL_CHANGED");
    expect(() =>
      editManagedGoalObjective("agent", state, { ...edit(state, "Ship it"), goalId: "foreign" }),
    ).toThrow("AGENT_GOAL_CHANGED");
    expect(() => editManagedGoalObjective("other", state, edit(state, "Ship it"))).toThrow(
      "AGENT_GOAL_CHANGED",
    );
  });
  it("refuses empty text, a completed goal, and leaves an unchanged edit alone", () => {
    const state = createManagedGoal("Ship", "agent");
    expect(() => editManagedGoalObjective("agent", state, edit(state, "  "))).toThrow(
      "AGENT_GOAL_INVALID_OBJECTIVE",
    );
    expect(editManagedGoalObjective("agent", state, edit(state, " Ship "))).toBe(state);
    const done = reportManagedGoal(state, {
      goalId: state.id,
      status: "complete",
      evidence: "Done",
    });
    expect(() => editManagedGoalObjective("agent", done, edit(done, "More"))).toThrow(
      "AGENT_GOAL_ALREADY_COMPLETE",
    );
  });
});
