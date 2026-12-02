import { createHash } from "node:crypto";
import type { ValidatedReplayPlan } from "./replay-plans.js";
export const replayObservationDigest = (value: string) =>
  createHash("sha256").update(value, "utf8").digest("hex");
function commands(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/\r$/, ""))
    .filter((line) => line.trim() && !line.trimStart().startsWith("#"));
}
/** Only the exact host-issued grammar can become a resumable checkpoint. */
export function observeReplaySequencer(
  plan: ValidatedReplayPlan,
  done: string,
  todo: string,
  stopped: string,
) {
  const executed = commands(done),
    remaining = commands(todo);
  const expected = plan.steps.map((step) => `${step.kind} ${step.oid}`);
  if (
    !executed.length ||
    executed.length > expected.length ||
    executed.length + remaining.length !== expected.length ||
    executed.some((line, index) => line !== expected[index]) ||
    remaining.some((line, index) => line !== expected[index + executed.length])
  )
    throw new Error("GIT_TOOLS_SEQUENCER_CHANGED");
  const step = plan.steps[executed.length - 1]!;
  if (stopped.trim() !== step.oid) throw new Error("GIT_TOOLS_SEQUENCER_CHANGED");
  return {
    step,
    doneCount: executed.length,
    remainingSteps: remaining.length,
    sequencerDigest: replayObservationDigest(JSON.stringify([executed, remaining, step.oid])),
  };
}
