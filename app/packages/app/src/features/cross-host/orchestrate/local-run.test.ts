// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  canSendRunHelperModels,
  resolveRunSubmission,
  selectRunHelperModels,
  toOrchestrationHint,
} from "./local-run";

const saved = [
  { provider: "codex", model: "gpt-5.4" },
  { provider: "claude", model: "opus" },
];

describe("native commands with orchestration helpers", () => {
  it.each(["/goal Ship the app", " /goal pause ", "/goal resume", "/goal clear", "/compact"])(
    "keeps saved helpers but refuses to discard overrides for %s",
    (task) => {
      expect(canSendRunHelperModels({ task, perRun: saved, saved })).toBe(true);
      expect(canSendRunHelperModels({ task, perRun: [], saved })).toBe(false);
      expect(canSendRunHelperModels({ task, perRun: saved.toReversed(), saved })).toBe(false);
    },
  );
  it.each(["Continue the active goal", "Explain /goal pause", "/tmp/project/file.ts"])(
    "retains per-run models for ordinary text %s",
    (task) => {
      expect(canSendRunHelperModels({ task, perRun: [saved[0]!], saved })).toBe(true);
    },
  );
});

describe("selectRunHelperModels", () => {
  it("sends nothing when this run matches the host's saved defaults", () => {
    expect(selectRunHelperModels({ perRun: saved, saved })).toBeNull();
  });

  it("sends this run's addition", () => {
    expect(
      selectRunHelperModels({
        perRun: [...saved, { provider: "opencode", model: "qwen" }],
        saved,
      }),
    ).toEqual([...saved, { provider: "opencode", model: "qwen" }]);
  });

  it("sends an emptied list, which is the only way to say use no helpers", () => {
    expect(selectRunHelperModels({ perRun: [], saved })).toEqual([]);
  });

  it("treats a reordering as a difference and copies the refs it returns", () => {
    const chosen = saved.toReversed();
    const result = selectRunHelperModels({ perRun: chosen, saved });
    expect(result).toEqual(chosen);
    expect(result?.[0]).not.toBe(chosen[0]);
  });
});

describe("toOrchestrationHint", () => {
  it("formats per-run refs as explicit provider/model values", () => {
    expect(toOrchestrationHint([{ provider: "codex", model: "gpt-5.4" }])).toEqual({
      subAgentModels: ["codex/gpt-5.4"],
    });
  });

  it("adds nothing when the saved defaults apply", () => {
    expect(toOrchestrationHint(null)).toBeUndefined();
    expect(toOrchestrationHint([])).toBeUndefined();
  });
});

describe("resolveRunSubmission", () => {
  it("uses the composer's mode for an ordinary send", () => {
    expect(resolveRunSubmission(undefined, "plan")).toEqual({
      taskMode: "plan",
      orchestration: undefined,
    });
  });

  it("keeps a run's own mode and helper-model refs", () => {
    expect(
      resolveRunSubmission(
        { taskMode: "multitask", orchestration: { subAgentModels: ["codex/gpt-5.4"] } },
        "agent",
      ),
    ).toEqual({ taskMode: "multitask", orchestration: { subAgentModels: ["codex/gpt-5.4"] } });
  });

  it("keeps a run that matches the saved defaults, which carries no refs", () => {
    // The run still has to be Multitask: the framing is how the agent learns to
    // start helpers at all, and it reads the saved models from get_orchestration.
    expect(
      resolveRunSubmission({ taskMode: "multitask", orchestration: undefined }, "ask"),
    ).toEqual({ taskMode: "multitask", orchestration: undefined });
  });
});
