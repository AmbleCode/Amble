import { VALIDATION_STAGES, type ProjectRun, type ValidationStage } from "./matrix.js";

/**
 * Release check: each pinned project records the outcome Amble is expected to give on a platform.
 * A run is compared with that expectation; nothing is waived, and a better result is reported so
 * the expectation can be moved up on purpose.
 */
export interface ExpectedOutcome {
  outcome: "passes" | "refused" | "fails";
  /** The stage the run stops at for refused and fails. */
  stage?: ValidationStage;
  reason: string;
}

export interface ActualOutcome {
  outcome: "passes" | "refused" | "fails";
  stage?: ValidationStage;
}

export type CheckVerdict = "as-expected" | "improved" | "regressed" | "no-expectation";

export interface CheckResult {
  projectId: string;
  platform: "android" | "ios";
  verdict: CheckVerdict;
  expected?: ExpectedOutcome;
  actual: ActualOutcome;
}

/** The last stage a run must clear to count as passing the release check. */
const PASSING_STAGE: ValidationStage = "first-frame";

export function actualOutcome(run: ProjectRun): ActualOutcome {
  for (const stage of run.stages) {
    if (stage.status === "fail") return { outcome: "fails", stage: stage.stage };
    if (stage.status === "refused") return { outcome: "refused", stage: stage.stage };
  }
  const reached = run.stages.find((stage) => stage.stage === PASSING_STAGE);
  return reached?.status === "pass"
    ? { outcome: "passes" }
    : { outcome: "fails", stage: reached?.stage ?? PASSING_STAGE };
}

const RANK = { fails: 0, refused: 1, passes: 2 } as const;
const stageIndex = (stage: ValidationStage | undefined) =>
  stage ? VALIDATION_STAGES.indexOf(stage) : VALIDATION_STAGES.length;

export function compareToExpected(
  run: ProjectRun,
  expected: ExpectedOutcome | undefined,
): CheckResult {
  const actual = actualOutcome(run);
  const base = { projectId: run.projectId, platform: run.platform, actual };
  if (!expected) return { ...base, verdict: "no-expectation" };
  const rank = RANK[actual.outcome] - RANK[expected.outcome];
  const depth = stageIndex(actual.stage) - stageIndex(expected.stage);
  const verdict: CheckVerdict =
    rank !== 0
      ? rank > 0
        ? "improved"
        : "regressed"
      : depth === 0
        ? "as-expected"
        : depth > 0
          ? "improved"
          : "regressed";
  return { ...base, expected, verdict };
}

export function checkFailed(results: readonly CheckResult[]): boolean {
  return results.some((result) => result.verdict === "regressed");
}

export function renderCheck(results: readonly CheckResult[]): string {
  const describe = (value: { outcome: string; stage?: string } | undefined) =>
    value ? `${value.outcome}${value.stage ? ` at ${value.stage}` : ""}` : "none recorded";
  return [
    "| Project | Platform | Expected | Actual | Verdict |",
    "| --- | --- | --- | --- | --- |",
    ...results.map(
      (result) =>
        `| ${result.projectId} | ${result.platform} | ${describe(result.expected)} | ${describe(result.actual)} | ${result.verdict} |`,
    ),
  ].join("\n");
}
