import { describe, expect, it } from "vitest";
import {
  completeStages,
  countByStatus,
  renderMatrix,
  VALIDATION_STAGES,
  type MatrixRun,
} from "./matrix.js";

describe("validation matrix", () => {
  it("marks every stage after the first failure as blocked by that stage", () => {
    const stages = completeStages([
      { stage: "clone", status: "pass", ms: 1200 },
      { stage: "detect", status: "pass", ms: 40 },
      { stage: "select", status: "pass", ms: 1 },
      { stage: "build", status: "fail", ms: 5000, error: "Gradle failed" },
    ]);
    expect(stages.map((stage) => stage.stage)).toEqual([...VALIDATION_STAGES]);
    expect(stages.find((stage) => stage.stage === "boot")).toEqual({
      stage: "boot",
      status: "not-reached",
      detail: "blocked by build",
    });
    expect(stages.find((stage) => stage.stage === "remote-render")?.detail).toBe(
      "blocked by build",
    );
  });

  it("treats a refusal as a blocker and keeps its reason", () => {
    const stages = completeStages([
      { stage: "clone", status: "pass" },
      { stage: "detect", status: "refused", detail: "Install Xcode to preview iOS apps." },
    ]);
    expect(stages.find((stage) => stage.stage === "detect")?.detail).toBe(
      "Install Xcode to preview iOS apps.",
    );
    expect(stages.find((stage) => stage.stage === "select")?.detail).toBe("blocked by detect");
  });

  it("does not claim a stage the harness never ran was blocked", () => {
    const stages = completeStages([{ stage: "clone", status: "pass" }]);
    expect(stages.find((stage) => stage.stage === "detect")).toEqual({
      stage: "detect",
      status: "not-reached",
      detail: "the harness did not run this stage",
    });
  });

  it("renders a table with timings and the exact error text, escaping pipes", () => {
    const run: MatrixRun = {
      startedAt: "2026-12-06T10:00:00.000Z",
      host: { platform: "win32", arch: "x64", node: "v24.19.0" },
      runs: [
        {
          projectId: "demo",
          platform: "android",
          commit: "a".repeat(40),
          selection: { variant: "demoDebug" },
          stages: [
            { stage: "clone", status: "pass", ms: 2500 },
            { stage: "build", status: "fail", ms: 61000, error: "a | b\nsecond line" },
          ],
        },
      ],
    };
    const text = renderMatrix(run);
    expect(text).toContain("| demo | android | PASS 2.5s |");
    expect(text).toContain("| build | FAIL | 61.0s | a \\| b second line |");
    expect(text).toContain('Selection: `{"variant":"demoDebug"}`');
    expect(countByStatus(run)).toEqual({
      pass: 1,
      fail: 1,
      refused: 0,
      "not-reached": 9,
      "not-applicable": 0,
    });
  });
});
