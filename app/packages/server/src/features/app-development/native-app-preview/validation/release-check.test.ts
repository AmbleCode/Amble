import { describe, expect, it } from "vitest";
import { checkFailed, compareToExpected, renderCheck } from "./release-check.js";
import type { ProjectRun, StageResult } from "./matrix.js";

const run = (stages: StageResult[]): ProjectRun => ({
  projectId: "demo",
  platform: "android",
  commit: "a".repeat(40),
  stages,
});
const pass = (stage: StageResult["stage"]): StageResult => ({ stage, status: "pass" });

describe("release check", () => {
  it("reads a refusal at detect as the stage it stopped at", () => {
    const result = compareToExpected(
      run([pass("clone"), { stage: "detect", status: "refused", detail: "x" }]),
      { outcome: "refused", stage: "detect", reason: "platform missing" },
    );
    expect(result.verdict).toBe("as-expected");
    expect(result.actual).toEqual({ outcome: "refused", stage: "detect" });
  });

  it("reports a refusal that became a failure, or stopped earlier, as a regression", () => {
    const expected = { outcome: "refused" as const, stage: "build" as const, reason: "x" };
    expect(
      compareToExpected(
        run([pass("clone"), { stage: "build", status: "fail", error: "e" }]),
        expected,
      ).verdict,
    ).toBe("regressed");
    expect(
      compareToExpected(run([pass("clone"), { stage: "detect", status: "refused" }]), expected)
        .verdict,
    ).toBe("regressed");
  });

  it("reports going further than expected as an improvement, not silence", () => {
    const expected = { outcome: "fails" as const, stage: "detect" as const, reason: "x" };
    expect(
      compareToExpected(
        run([pass("clone"), pass("detect"), { stage: "build", status: "fail" }]),
        expected,
      ).verdict,
    ).toBe("improved");
    expect(
      compareToExpected(
        run(
          ["clone", "detect", "build", "boot", "install", "launch", "first-frame"].map((s) =>
            pass(s as never),
          ),
        ),
        expected,
      ).verdict,
    ).toBe("improved");
  });

  it("counts a run that never reaches the first frame without a stated failure as failing", () => {
    expect(compareToExpected(run([pass("clone"), pass("detect")]), undefined).actual).toEqual({
      outcome: "fails",
      stage: "first-frame",
    });
  });

  it("flags a missing expectation and fails the check only on regressions", () => {
    const none = compareToExpected(
      run([pass("clone"), { stage: "detect", status: "refused" }]),
      undefined,
    );
    expect(none.verdict).toBe("no-expectation");
    expect(checkFailed([none])).toBe(false);
    const regressed = compareToExpected(run([{ stage: "clone", status: "fail" }]), {
      outcome: "passes",
      reason: "x",
    });
    expect(checkFailed([none, regressed])).toBe(true);
    expect(renderCheck([none, regressed])).toContain(
      "| demo | android | passes | fails at clone | regressed |",
    );
  });
});
