/** Offline repository benchmark contracts. Oracle data is never a model input. */
export type FactValue = string | number | boolean;

export interface BenchmarkSource {
  readonly path: string;
  readonly content: string;
}

export interface BenchmarkCitation {
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly quote: string;
}

export interface BenchmarkClaim {
  readonly key: string;
  readonly value: FactValue;
  readonly citations: readonly BenchmarkCitation[];
}

export interface BenchmarkAnswer {
  readonly claims: readonly BenchmarkClaim[];
}

export interface BenchmarkTask {
  readonly id: string;
  readonly repositoryId: string;
  readonly family: string;
  readonly question: string;
  readonly answerSchema: Readonly<Record<string, unknown>>;
  readonly files: readonly BenchmarkSource[];
  readonly snapshotHash: string;
}

export type GradeReason =
  | "invalid-answer"
  | "wrong-facts"
  | "missing-facts"
  | "extra-facts"
  | "invalid-citation"
  | "missing-evidence"
  | "unknown-task";

export interface BenchmarkGrade {
  readonly score: 0 | 1;
  readonly answerCorrect: boolean;
  readonly evidenceCorrect: boolean;
  /** Fixed categories only, never expected values or private proof anchors. */
  readonly reasons: readonly GradeReason[];
}

export interface RepositoryBenchmark {
  readonly id: string;
  readonly revision: string;
  readonly development: readonly BenchmarkTask[];
  /** Runner calls this only after committing the selected profile. */
  readonly loadEvaluation: () => readonly BenchmarkTask[] | Promise<readonly BenchmarkTask[]>;
  /** Host-private oracle; never forwarded to a completion/proposal port. */
  readonly grade: (task: BenchmarkTask, answer: string) => BenchmarkGrade;
}

/** Reviewed data only; no arbitrary instructions, tools, code or destinations. */
export interface EvaluationWorkflow {
  readonly version: 1;
  readonly retrieval: "agent" | "search-first";
  readonly evidence: "none" | "head" | "head-tail";
  readonly bytesPerSource: 1024 | 2048 | 4096;
  readonly verification: "none" | "citations";
}

export const UNCHANGED_WORKFLOW: EvaluationWorkflow = Object.freeze({
  version: 1,
  retrieval: "agent",
  evidence: "none",
  bytesPerSource: 4096,
  verification: "none",
});

export const FIXED_WORKFLOW: EvaluationWorkflow = Object.freeze({
  version: 1,
  retrieval: "search-first",
  evidence: "head-tail",
  bytesPerSource: 2048,
  verification: "citations",
});

export interface EvaluationIdentity {
  readonly provider: string;
  readonly model: string;
  readonly measurement: "simulated" | "live";
  readonly pricing: "free-only" | "unknown";
}

export interface EvaluationUsage {
  readonly modelCalls: number;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly costUsd: number | null;
  readonly elapsedMs: number;
}

/** Retains available provider measurements even when a completion cannot be used. */
export class EvaluationCompletionFailure extends Error {
  constructor(
    diagnostic: string,
    readonly usage: Pick<EvaluationUsage, "inputTokens" | "outputTokens" | "costUsd">,
    cause?: unknown,
  ) {
    super(diagnostic, { cause });
    this.name = "EvaluationCompletionFailure";
  }
}

export interface EvaluationLimits {
  readonly maxTotalModelCalls: number;
  readonly maxModelCallsPerTask: number;
  readonly maxProposals: number;
  readonly maxTaskMs: number;
  readonly maxRunMs: number;
  readonly maxCostUsd: number | null;
}

export interface SolverExecution {
  readonly answer: string;
  /** Bounded public execution observations; hidden reasoning is excluded. */
  readonly trace: readonly string[];
  readonly usage: EvaluationUsage;
  readonly outcome: "completed" | "failed" | "canceled" | "budget-exceeded";
  readonly diagnostic?: string;
}

export interface DevelopmentFeedback {
  readonly task: BenchmarkTask;
  readonly execution: SolverExecution;
  readonly grade: BenchmarkGrade;
}

export interface RevisionRequest {
  readonly current: EvaluationWorkflow;
  readonly feedback: readonly DevelopmentFeedback[];
  readonly round: number;
}

export interface RevisionExecution {
  readonly text: string;
  readonly usage: EvaluationUsage;
}

export interface EvaluationCallReceipt {
  readonly outcome: "completed" | "failed" | "canceled";
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly costUsd: number | null;
  readonly elapsedMs: number;
}

/** Runner-owned pre-dispatch accounting, including failed and late completions. */
export interface EvaluationCallBudget {
  admit(phase: "solver" | "proposal" | "verification"): {
    /** Idempotent receipt settlement; an absent measurement remains unknown. */
    complete(receipt: EvaluationCallReceipt): void;
  };
}

export interface EvaluationAdapter {
  readonly identity: EvaluationIdentity;
  solve(
    task: BenchmarkTask,
    workflow: EvaluationWorkflow,
    signal: AbortSignal,
    limits: EvaluationLimits,
    budget: EvaluationCallBudget,
  ): Promise<SolverExecution>;
  propose(
    request: RevisionRequest,
    signal: AbortSignal,
    budget: EvaluationCallBudget,
  ): Promise<RevisionExecution>;
}
