/**
 * Stage matrix for the native preview validation harness.
 *
 * Every project passes through the same ordered stages. A stage is exactly one of pass, fail,
 * refused (Amble declined with a reason it worded for the user), not-reached (an earlier stage
 * did not pass) or not-applicable (the stage does not exist for that project). Nothing is skipped
 * silently: a stage that was not reached names the stage that blocked it.
 */
export const VALIDATION_STAGES = [
  "clone",
  "install-deps",
  "detect",
  "select",
  "build",
  "boot",
  "install",
  "launch",
  "first-frame",
  "continuous-video",
  "remote-render",
] as const;

export type ValidationStage = (typeof VALIDATION_STAGES)[number];
export type StageStatus = "pass" | "fail" | "refused" | "not-reached" | "not-applicable";

export interface StageResult {
  stage: ValidationStage;
  status: StageStatus;
  /** Wall-clock milliseconds the stage took, when it ran. */
  ms?: number;
  /** For refused/not-applicable/not-reached: the reason. For pass: a short fact. */
  detail?: string;
  /** For fail: the exact error text. */
  error?: string;
  data?: Record<string, unknown>;
}

export interface ProjectRun {
  projectId: string;
  platform: "android" | "ios";
  commit: string;
  selection?: { targetId?: string; variant?: string; scheme?: string };
  stages: StageResult[];
}

export interface MatrixRun {
  startedAt: string;
  finishedAt?: string;
  host: { platform: string; arch: string; node: string };
  harnessCommit?: string;
  runs: ProjectRun[];
}

/** A run always lists every stage in order; stages after the first blocker become not-reached. */
export function completeStages(recorded: StageResult[]): StageResult[] {
  const byStage = new Map(recorded.map((result) => [result.stage, result] as const));
  const out: StageResult[] = [];
  let blocker: ValidationStage | undefined;
  for (const stage of VALIDATION_STAGES) {
    const existing = byStage.get(stage);
    if (existing) {
      out.push(existing);
      if (!blocker && (existing.status === "fail" || existing.status === "refused")) {
        blocker = stage;
      }
      continue;
    }
    out.push(
      blocker
        ? { stage, status: "not-reached", detail: `blocked by ${blocker}` }
        : { stage, status: "not-reached", detail: "the harness did not run this stage" },
    );
  }
  return out;
}

const SYMBOL: Record<StageStatus, string> = {
  pass: "PASS",
  fail: "FAIL",
  refused: "REFUSED",
  "not-reached": "not reached",
  "not-applicable": "n/a",
};

function cell(result: StageResult): string {
  const time = result.ms === undefined ? "" : ` ${(result.ms / 1000).toFixed(1)}s`;
  return `${SYMBOL[result.status]}${time}`;
}

function escapeCell(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function renderMatrix(run: MatrixRun): string {
  const lines: string[] = [];
  lines.push("# Native preview validation matrix", "");
  lines.push(`Started: ${run.startedAt}${run.finishedAt ? `, finished: ${run.finishedAt}` : ""}`);
  lines.push(`Host: ${run.host.platform}/${run.host.arch}, node ${run.host.node}`);
  if (run.harnessCommit) lines.push(`Harness commit: ${run.harnessCommit}`);
  lines.push("");
  lines.push(
    `| Project | Platform | ${VALIDATION_STAGES.join(" | ")} |`,
    `| --- | --- | ${VALIDATION_STAGES.map(() => "---").join(" | ")} |`,
  );
  for (const project of run.runs) {
    const stages = completeStages(project.stages);
    lines.push(
      `| ${project.projectId} | ${project.platform} | ${stages.map((stage) => cell(stage)).join(" | ")} |`,
    );
  }
  lines.push("", "## Details", "");
  for (const project of run.runs) {
    lines.push(`### ${project.projectId} (${project.platform})`, "");
    lines.push(`Commit: \`${project.commit}\``);
    if (project.selection) lines.push(`Selection: \`${JSON.stringify(project.selection)}\``);
    lines.push("");
    lines.push("| Stage | Result | Time | Detail / exact error |", "| --- | --- | --- | --- |");
    for (const stage of completeStages(project.stages)) {
      const text = stage.error ?? stage.detail ?? "";
      lines.push(
        `| ${stage.stage} | ${SYMBOL[stage.status]} | ${stage.ms === undefined ? "" : `${(stage.ms / 1000).toFixed(1)}s`} | ${escapeCell(text)} |`,
      );
    }
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

export function countByStatus(run: MatrixRun): Record<StageStatus, number> {
  const counts: Record<StageStatus, number> = {
    pass: 0,
    fail: 0,
    refused: 0,
    "not-reached": 0,
    "not-applicable": 0,
  };
  for (const project of run.runs) {
    for (const stage of completeStages(project.stages)) counts[stage.status] += 1;
  }
  return counts;
}
