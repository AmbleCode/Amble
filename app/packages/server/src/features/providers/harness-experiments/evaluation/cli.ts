import { runHarnessComparison, type ComparisonOptions, type ComparisonReport } from "./runner.js";
import type { EvaluationAdapter, EvaluationLimits, RepositoryBenchmark } from "./types.js";

export interface EvaluationCliPorts {
  readonly benchmark: RepositoryBenchmark;
  /** Caller constructs a pinned configured transport; this CLI discovers none. */
  readonly adapter: EvaluationAdapter;
  /** Receives partial reports on cancellation, budget stops and provider failures too. */
  readonly writeReport: (report: ComparisonReport) => void | Promise<void>;
  readonly writeLine?: (text: string) => void;
  readonly signal?: AbortSignal;
  readonly onCall?: ComparisonOptions["onCall"];
  readonly onAdmission?: ComparisonOptions["onAdmission"];
  readonly onCheckpoint?: ComparisonOptions["onCheckpoint"];
  readonly freezeId?: ComparisonOptions["freezeId"];
  readonly recovery?: ComparisonOptions["recovery"];
  readonly study?: ComparisonOptions["study"];
  readonly beforeEvaluation?: ComparisonOptions["beforeEvaluation"];
  readonly developmentSplit?: ComparisonOptions["developmentSplit"];
  readonly onSelectionLocked?: ComparisonOptions["onSelectionLocked"];
  readonly localSolve?: ComparisonOptions["localSolve"];
}

/** Composition-only CLI: no import-time execution, credential lookup or provider fallback. */
export async function runEvaluationCli(
  args: readonly string[],
  ports: EvaluationCliPorts,
): Promise<number> {
  const parsed = parseArguments(args);
  const report = await runHarnessComparison({
    benchmark: ports.benchmark,
    adapter: ports.adapter,
    ...parsed,
    signal: ports.signal,
    onCall: ports.onCall,
    onAdmission: ports.onAdmission,
    onCheckpoint: ports.onCheckpoint,
    freezeId: ports.freezeId,
    recovery: ports.recovery,
    study: ports.study,
    beforeEvaluation: ports.beforeEvaluation,
    developmentSplit: ports.developmentSplit,
    onSelectionLocked: ports.onSelectionLocked,
    localSolve: ports.localSolve,
  });
  await ports.writeReport(report);
  ports.writeLine?.(
    JSON.stringify({
      status: report.status,
      measurement: report.identity.measurement,
      provider: report.identity.provider,
      model: report.identity.model,
      calls: report.totals.modelCalls,
      costUsd: report.totals.costUsd,
      selected: report.selected,
      automaticProductionPromotion: false,
    }),
  );
  return report.status === "completed" ? 0 : 1;
}

function parseArguments(args: readonly string[]) {
  const names: Readonly<Record<string, keyof EvaluationLimits>> = {
    "--max-total-calls": "maxTotalModelCalls",
    "--max-task-calls": "maxModelCallsPerTask",
    "--max-proposals": "maxProposals",
    "--max-task-ms": "maxTaskMs",
    "--max-run-ms": "maxRunMs",
    "--max-cost-usd": "maxCostUsd",
  };
  const limits: Partial<Record<keyof EvaluationLimits, number>> = {};
  const seen = new Set<string>();
  let repeats = 1;
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index]!;
    const raw = args[index + 1];
    if (
      seen.has(name) ||
      (!names[name] && name !== "--repeats") ||
      raw === undefined ||
      !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)
    )
      throw new Error("HARNESS_EVALUATION_INVALID_ARGUMENTS");
    seen.add(name);
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error("HARNESS_EVALUATION_INVALID_ARGUMENTS");
    if (name === "--repeats") repeats = value;
    else limits[names[name]!] = value;
  }
  return { limits, repeats };
}
