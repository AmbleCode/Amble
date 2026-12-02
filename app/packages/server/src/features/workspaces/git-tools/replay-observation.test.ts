import { expect, test } from "vitest";
import { observeReplaySequencer } from "./replay-observation.js";
import type { ValidatedReplayPlan } from "./replay-plans.js";
const plan: ValidatedReplayPlan = {
  workspaceId: "w",
  planId: "p",
  revision: "a".repeat(64),
  previewId: "v",
  branch: "main",
  originalHead: "c".repeat(40),
  upstreamOid: "d".repeat(40),
  ontoOid: "d".repeat(40),
  steps: [
    { kind: "edit", commitId: "a".repeat(64), oid: "a".repeat(40) },
    { kind: "pick", commitId: "b".repeat(64), oid: "b".repeat(40) },
    { kind: "pick", commitId: "c".repeat(64), oid: "c".repeat(40) },
  ],
  droppedCount: 0,
  survivingCount: 3,
};
const [a, b, c] = plan.steps.map((step) => `${step.kind} ${step.oid}\n`);
test("checkpoint grammar retains exact executed prefix and remaining suffix", () => {
  expect(observeReplaySequencer(plan, a!, b! + c!, "a".repeat(40))).toMatchObject({
    doneCount: 1,
    remainingSteps: 2,
    step: plan.steps[0],
  });
});
test("checkpoint grammar refuses unknown/exec/duplicate/reordered/kind-changed/missing commands and stopped marker", () => {
  for (const [done, todo, stopped] of [
    [a! + "exec arbitrary\n", b! + c!, "a".repeat(40)],
    [a!, b! + "exec arbitrary\n" + c!, "a".repeat(40)],
    [a! + a!, b! + c!, "a".repeat(40)],
    [a!, c! + b!, "a".repeat(40)],
    [a!.replace("edit", "pick"), b! + c!, "a".repeat(40)],
    [a!, b!, "a".repeat(40)],
    [a!, b! + c!, "b".repeat(40)],
    [a!, b! + "break\n" + c!, "a".repeat(40)],
  ])
    expect(() => observeReplaySequencer(plan, done!, todo!, stopped!)).toThrow("SEQUENCER_CHANGED");
});
