import { expect, it } from "vitest";
import { GitReplayStateSchema } from "@getpaseo/protocol/git-tools";
import { replayActionOperation, replayActionReason, replayPhaseLabel } from "./replay-actions";
function state() {
  return GitReplayStateSchema.parse({
    workspaceId: "workspace",
    managed: true,
    phase: "edit",
    operation: "rebase",
    head: "a".repeat(40),
    plan: {
      planId: "saved",
      revision: "1".repeat(64),
      branch: "feature",
      originalHead: "b".repeat(40),
      upstreamOid: "c".repeat(40),
      ontoOid: "d".repeat(40),
      steps: [],
      savedAtMs: 1,
      phase: "edit",
    },
    operationId: "operation",
    operationRevision: "2".repeat(64),
    currentCommit: {
      commitId: "3".repeat(64),
      oid: "e".repeat(40),
      summary: "Stopped",
      originallyEmpty: false,
    },
    allowedActions: ["edit-commit", "abort"],
    blockedActions: [{ action: "continue", reasonCode: "STAGED_EDIT_REQUIRED" }],
    runtime: { available: false, kind: "unavailable" },
    savedPlans: [],
    retention: { maxPlans: 32, maxJournalBytes: 1048576, clearRequired: true },
  });
}
it("does not grant runtime actions from a saved plan or an RPC completion", () => {
  const current = state();
  expect(replayActionOperation(current, "abort", { plans: true, runtime: false })).toMatchObject({
    kind: "replayAbort",
    confirm: true,
  });
  expect(replayActionOperation(current, "abort", { plans: false, runtime: true })).toBeNull();
  expect(replayPhaseLabel(current)).toBe("Paused to edit a commit");
  expect(replayActionReason(current, "continue", { plans: true, runtime: true })).toBe(
    "STAGED_EDIT_REQUIRED",
  );
});
it("submits exact saved and operation revisions and the stopped host commit ID", () => {
  const current = { ...state(), allowedActions: ["skip" as const] };
  expect(replayActionOperation(current, "skip", { plans: true, runtime: true })).toEqual({
    kind: "replaySkip",
    planId: "saved",
    revision: "1".repeat(64),
    operationId: "operation",
    operationRevision: "2".repeat(64),
    commitId: "3".repeat(64),
    confirm: true,
  });
  expect(
    replayActionOperation({ ...current, operationRevision: undefined }, "skip", {
      plans: true,
      runtime: true,
    }),
  ).toBeNull();
});
it("keeps explicit saved-plan discard independent of unavailable runtime", () => {
  const current = {
    ...state(),
    phase: "planned" as const,
    allowedActions: ["discard" as const],
    operationId: undefined,
    operationRevision: undefined,
  };
  expect(replayActionOperation(current, "discard", { plans: true, runtime: false })).toEqual({
    kind: "replayDiscard",
    planId: "saved",
    revision: "1".repeat(64),
    confirm: true,
  });
  expect(replayActionOperation(current, "discard", { plans: false, runtime: true })).toBeNull();
});

it("requires managedness and fresh operation guards for Plans-only Abort", () => {
  const current = state();
  expect(
    replayActionOperation({ ...current, managed: false }, "abort", { plans: true, runtime: false }),
  ).toBeNull();
  expect(
    replayActionOperation({ ...current, operationRevision: undefined }, "abort", {
      plans: true,
      runtime: false,
    }),
  ).toBeNull();
  expect(replayActionOperation(current, "start", { plans: true, runtime: false })).toBeNull();
});
