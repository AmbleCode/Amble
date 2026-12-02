import { createHash } from "node:crypto";
import { meanKnown, pairedDifference, sumKnown, sumTokens, measuredRate } from "./metrics.js";
import { FIXED_WORKFLOW, UNCHANGED_WORKFLOW } from "./types.js";
import {
  checkpointHash,
  restoreCheckpoint,
  type ComparisonCheckpoint,
  type ComparisonRecovery,
} from "./recovery.js";
export type { ComparisonCheckpoint, ComparisonRecovery } from "./recovery.js";
import type {
  BenchmarkGrade,
  BenchmarkTask,
  DevelopmentFeedback,
  EvaluationAdapter,
  EvaluationCallBudget,
  EvaluationCallReceipt,
  EvaluationIdentity,
  EvaluationLimits,
  EvaluationUsage,
  EvaluationWorkflow,
  RepositoryBenchmark,
  SolverExecution,
} from "./types.js";

export type ComparisonCondition = "baseline" | "fixed" | "adaptive" | "local-selector";
/** Host-private progress data; it grants no operation or inference admission. */
export interface EvaluationTraceBudget extends EvaluationCallBudget {
  recordTrace?(entry: string): void;
}
export interface ComparisonCall extends EvaluationCallReceipt {
  readonly sequence: number;
  readonly phase: "development" | "selection" | "evaluation";
  readonly condition: ComparisonCondition | "proposer";
  readonly taskId: string | null;
  readonly callKind: "solver" | "proposal" | "verification";
  readonly settled: boolean;
  readonly late: boolean;
}
export interface ComparisonCase {
  readonly phase: "development" | "evaluation";
  readonly condition: ComparisonCondition;
  readonly taskId: string;
  readonly repositoryId: string;
  readonly family: string;
  readonly snapshotHash: string;
  readonly repeat: number;
  readonly workflow: EvaluationWorkflow;
  readonly execution: SolverExecution;
  readonly grade: BenchmarkGrade;
}
export interface ComparisonRevision {
  readonly round: number;
  readonly parentHash: string;
  readonly workflow: EvaluationWorkflow | null;
  readonly result: "invalid" | "selected" | "no-improvement" | "failed" | "duplicate";
  readonly score: number | null;
  readonly usage: EvaluationUsage;
}
export interface ComparisonSummary {
  readonly count: number;
  readonly correct: number;
  readonly answerCorrect: number;
  readonly evidenceCorrect: number;
  readonly accuracy: number | null;
  readonly completed: number;
  readonly usage: EvaluationUsage;
  readonly correctPerUsd: number | null;
  readonly correctPerSecond: number | null;
}
export interface ComparisonReport {
  readonly version: 1;
  readonly benchmark: { readonly id: string; readonly revision: string };
  readonly identity: EvaluationIdentity;
  readonly status: "completed" | "failed" | "canceled" | "budget-exceeded";
  readonly diagnostic: string | null;
  /** Includes required durability; known in-memory measurements remain available on failure. */
  readonly accountingComplete: boolean;
  readonly limits: EvaluationLimits;
  readonly selected: EvaluationWorkflow;
  readonly selectionLocked: boolean;
  readonly evaluationOpened: boolean;
  readonly revisions: readonly ComparisonRevision[];
  readonly cases: readonly ComparisonCase[];
  readonly calls: readonly ComparisonCall[];
  readonly totals: EvaluationUsage;
  readonly selectionOverhead: EvaluationUsage;
  readonly summaries: Readonly<Record<ComparisonCondition, ComparisonSummary>>;
  readonly pairedVsBaseline: Readonly<
    Record<Exclude<ComparisonCondition, "baseline">, ReturnType<typeof pairedDifference>>
  >;
  readonly pairedAdaptiveVsFixed: ReturnType<typeof pairedDifference>;
  readonly developmentSplit: {
    readonly feedbackIds: readonly string[];
    readonly selectionIds: readonly string[];
    readonly feedbackRepositories: readonly string[];
    readonly selectionRepositories: readonly string[];
  };
  readonly claims: {
    readonly automaticProductionPromotion: false;
    readonly provenQualityGain: false;
    readonly uncertainty: "paired-repository-cluster-bootstrap-descriptive-only";
    readonly stochasticRepeats: number;
  };
  readonly schedule: {
    readonly developmentLocal: false;
    readonly evaluationOrder: "family-repository-round-robin-v1";
    readonly evaluationTaskIds: readonly string[];
    readonly evaluationTaskHashes?: readonly string[];
  };
  readonly study?: {
    readonly mode: "development-only" | "confirmation";
    readonly strongestFixed: EvaluationWorkflow;
    readonly stopReason:
      | "saturated"
      | "no-improvement"
      | "gate-declined"
      | "development-only"
      | null;
    readonly confirmationApproved: boolean;
    readonly confirmationConditions: readonly ["fixed", "adaptive"];
    readonly stage: "development" | "selection-locked" | "confirmation" | "completed";
  };
}
export interface ComparisonOptions {
  readonly benchmark: RepositoryBenchmark;
  readonly adapter: EvaluationAdapter;
  readonly limits?: Partial<EvaluationLimits>;
  readonly signal?: AbortSignal;
  readonly repeats?: number;
  readonly now?: () => number;
  readonly onCall?: (receipt: ComparisonCall) => void;
  /** Must synchronously persist and fsync before returning. Enables fail-closed durability. */
  readonly onAdmission?: (receipt: ComparisonCall) => void;
  readonly onCheckpoint?: (checkpoint: ComparisonCheckpoint) => void;
  /** Source/policy/grader implementation fingerprint supplied by the composition owner. */
  readonly freezeId?: string;
  readonly recovery?: ComparisonRecovery;
  readonly developmentSplit?: {
    readonly feedbackIds: readonly string[];
    readonly selectionIds: readonly string[];
  };
  readonly study?: {
    readonly mode: "development-only" | "confirmation";
    readonly fixedCandidates?: readonly EvaluationWorkflow[];
  };
  /** Feasibility/power decision receives development only; false never opens held-out. */
  readonly beforeEvaluation?: (report: ComparisonReport) => boolean | Promise<boolean>;
  readonly onSelectionLocked?: (workflow: EvaluationWorkflow) => void | Promise<void>;
  readonly localSolve?: EvaluationAdapter["solve"];
}

export const DEFAULT_EVALUATION_LIMITS: EvaluationLimits = Object.freeze({
  maxTotalModelCalls: 1500,
  maxModelCallsPerTask: 6,
  maxProposals: 2,
  maxTaskMs: 120_000,
  maxRunMs: 1_800_000,
  maxCostUsd: null,
});

/** The entire profile space is product-interpreted data; unknown keys are denied. */
export function parseEvaluationWorkflow(text: string): EvaluationWorkflow | null {
  if (Buffer.byteLength(text) > 2048) return null;
  try {
    const value = JSON.parse(text) as Record<string, unknown>;
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.keys(value).length !== 5 ||
      value.version !== 1 ||
      typeof value.retrieval !== "string" ||
      !["agent", "search-first"].includes(value.retrieval) ||
      typeof value.evidence !== "string" ||
      !["none", "head", "head-tail"].includes(value.evidence) ||
      ![1024, 2048, 4096].includes(value.bytesPerSource as number) ||
      typeof value.verification !== "string" ||
      !["none", "citations"].includes(value.verification)
    )
      return null;
    return Object.freeze({
      version: 1,
      retrieval: value.retrieval,
      evidence: value.evidence,
      bytesPerSource: value.bytesPerSource,
      verification: value.verification,
    } as EvaluationWorkflow);
  } catch {
    return null;
  }
}

function profileHash(profile: EvaluationWorkflow): string {
  // Preserve the existing lineage format; study deduplication uses canonical data below.
  return createHash("sha256").update(JSON.stringify(profile)).digest("hex");
}

function assertOptions(options: ComparisonOptions): void {
  if (
    (options.onAdmission && !options.onCall) ||
    ((options.onCheckpoint || options.recovery) && (!options.onAdmission || !options.freezeId)) ||
    (options.recovery && !options.onCheckpoint) ||
    (options.freezeId !== undefined &&
      (typeof options.freezeId !== "string" || options.freezeId.length > 4096)) ||
    (options.study && !["development-only", "confirmation"].includes(options.study.mode)) ||
    (options.study?.mode === "confirmation" && !options.beforeEvaluation)
  )
    throw new Error("HARNESS_EVALUATION_INVALID_DURABILITY_OR_STUDY_OPTIONS");
}

function assertFixedCandidates(options: ComparisonOptions): void {
  const candidates = options.study?.fixedCandidates;
  if (
    candidates &&
    (candidates.length > 16 ||
      candidates.some((candidate) => !parseEvaluationWorkflow(JSON.stringify(candidate))))
  )
    throw new Error("HARNESS_EVALUATION_INVALID_FIXED_CANDIDATES");
}

function comparisonFreezeHash(options: ComparisonOptions, limits: EvaluationLimits): string {
  return checkpointHash({
    freezeId: options.freezeId ?? null,
    benchmark: { id: options.benchmark.id, revision: options.benchmark.revision },
    development: options.benchmark.development,
    identity: options.adapter.identity,
    limits,
    repeats: options.repeats ?? 1,
    study: options.study ?? null,
    developmentSplit: options.developmentSplit ?? null,
  });
}

function assertLimits(limits: EvaluationLimits): void {
  const positive = [
    limits.maxTotalModelCalls,
    limits.maxModelCallsPerTask,
    limits.maxTaskMs,
    limits.maxRunMs,
  ];
  if (
    positive.some((value) => !Number.isSafeInteger(value) || value < 1) ||
    limits.maxTotalModelCalls > 100_000 ||
    limits.maxModelCallsPerTask > 40 ||
    !Number.isSafeInteger(limits.maxProposals) ||
    limits.maxProposals < 0 ||
    limits.maxProposals > 8 ||
    limits.maxTaskMs > 1_800_000 ||
    limits.maxRunMs > 7_200_000 ||
    (limits.maxCostUsd !== null && (!Number.isFinite(limits.maxCostUsd) || limits.maxCostUsd < 0))
  ) {
    throw new Error("HARNESS_EVALUATION_INVALID_LIMITS");
  }
}

function freezeTask(task: BenchmarkTask): BenchmarkTask {
  if (
    !task.id ||
    task.id.length > 256 ||
    !task.snapshotHash ||
    task.files.length > 128 ||
    Buffer.byteLength(JSON.stringify(task)) > 1_048_576
  )
    throw new Error("HARNESS_EVALUATION_INVALID_TASK");
  // The private grader can key its oracle by this exact immutable task identity.
  return freeze(task);
}

function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}

function safeGrade(grade: BenchmarkGrade): BenchmarkGrade {
  const reasons = new Set([
    "invalid-answer",
    "wrong-facts",
    "missing-facts",
    "extra-facts",
    "invalid-citation",
    "missing-evidence",
    "unknown-task",
  ]);
  if (
    ![0, 1].includes(grade.score) ||
    typeof grade.answerCorrect !== "boolean" ||
    typeof grade.evidenceCorrect !== "boolean" ||
    grade.reasons.length > 8 ||
    grade.reasons.some((reason) => !reasons.has(reason)) ||
    (grade.score === 1 && (!grade.answerCorrect || !grade.evidenceCorrect))
  ) {
    throw new Error("HARNESS_EVALUATION_INVALID_GRADER");
  }
  return freeze({
    score: grade.score,
    answerCorrect: grade.answerCorrect,
    evidenceCorrect: grade.evidenceCorrect,
    reasons: [...grade.reasons],
  });
}

const failureGrade: BenchmarkGrade = Object.freeze({
  score: 0,
  answerCorrect: false,
  evidenceCorrect: false,
  reasons: ["invalid-answer"] as const,
});

/** Ledger admission precedes every dispatched completion, including proposer and repair calls. */
class CallLedger {
  readonly calls: ComparisonCall[] = [];
  readonly controller = new AbortController();
  readonly signal: AbortSignal;
  durabilityComplete = true;
  private readonly started: number;
  private readonly timeout: ReturnType<typeof setTimeout>;
  constructor(
    readonly identity: EvaluationIdentity,
    readonly limits: EvaluationLimits,
    private readonly now: () => number,
    private readonly onCall: ComparisonOptions["onCall"],
    signal?: AbortSignal,
    private readonly onAdmission?: ComparisonOptions["onAdmission"],
    priorCalls: readonly ComparisonCall[] = [],
    elapsedMs = 0,
  ) {
    this.calls.push(...structuredClone(priorCalls));
    this.started = now() - elapsedMs;
    this.signal = signal
      ? AbortSignal.any([signal, this.controller.signal])
      : this.controller.signal;
    this.timeout = setTimeout(
      () => this.controller.abort(new Error("HARNESS_EVALUATION_RUN_DEADLINE")),
      Math.max(0, limits.maxRunMs - elapsedMs),
    );
  }
  assertCurrent(adapter: EvaluationAdapter): void {
    this.signal.throwIfAborted();
    if (JSON.stringify(adapter.identity) !== JSON.stringify(this.identity))
      throw new Error("HARNESS_EVALUATION_IDENTITY_CHANGED");
    if (this.now() - this.started >= this.limits.maxRunMs)
      throw new Error("HARNESS_EVALUATION_RUN_DEADLINE");
  }
  failPersistence(diagnostic: string): Error {
    this.durabilityComplete = false;
    const failure = new Error(diagnostic);
    this.controller.abort(failure);
    return failure;
  }
  scope(
    phase: ComparisonCall["phase"],
    condition: ComparisonCall["condition"],
    taskId: string | null,
    signal: AbortSignal,
    adapter: EvaluationAdapter,
    ceiling = this.limits.maxModelCallsPerTask,
  ) {
    const indices: number[] = [];
    const trace: string[] = [];
    let closed = false;
    const budget: EvaluationTraceBudget = {
      recordTrace: (entry) => {
        if (closed || typeof entry !== "string" || Buffer.byteLength(entry) > 8192) return;
        trace.push(entry);
        while (trace.length > 16 || Buffer.byteLength(trace.join("\n")) > 24_576) trace.shift();
      },
      admit: (callKind) => {
        this.assertCurrent(adapter);
        signal.throwIfAborted();
        if (closed) throw new Error("HARNESS_EVALUATION_SCOPE_CLOSED");
        if (this.calls.length >= this.limits.maxTotalModelCalls)
          throw new Error("HARNESS_EVALUATION_TOTAL_CALL_BUDGET");
        if (indices.length >= ceiling) throw new Error("HARNESS_EVALUATION_TASK_CALL_BUDGET");
        const cost = sumKnown(this.calls.map((call) => call.costUsd));
        if (this.limits.maxCostUsd !== null && (cost === null || cost > this.limits.maxCostUsd))
          throw new Error("HARNESS_EVALUATION_COST_BUDGET_UNKNOWN_OR_EXCEEDED");
        const index = this.calls.length;
        const row: ComparisonCall = {
          sequence: index + 1,
          phase,
          condition,
          taskId,
          callKind,
          outcome: "failed",
          inputTokens: null,
          outputTokens: null,
          costUsd: null,
          elapsedMs: 0,
          settled: false,
          late: false,
        };
        indices.push(index);
        this.calls.push(row);
        if (this.onAdmission) {
          try {
            invokeSync(this.onAdmission, Object.freeze({ ...row }));
          } catch {
            throw this.failPersistence("HARNESS_EVALUATION_ADMISSION_PERSISTENCE_FAILED");
          }
          this.assertCurrent(adapter);
          signal.throwIfAborted();
        }
        return {
          complete: (receipt) => {
            const previous = this.calls[index]!;
            const normalized = normalizeReceipt(receipt);
            const next = { ...row, ...normalized, settled: true, late: closed || previous.settled };
            if (previous.settled) {
              // Preserve cancellation while accepting a late measured billing receipt.
              next.outcome = previous.outcome;
              next.inputTokens = previous.inputTokens ?? normalized.inputTokens;
              next.outputTokens = previous.outputTokens ?? normalized.outputTokens;
              next.costUsd = previous.costUsd ?? normalized.costUsd;
              next.elapsedMs = Math.max(previous.elapsedMs, normalized.elapsedMs);
            }
            this.calls[index] = next;
            try {
              if (this.onCall) {
                if (this.onAdmission) invokeSync(this.onCall, Object.freeze({ ...next }));
                else this.onCall(Object.freeze({ ...next }));
              }
            } catch {
              if (this.onAdmission)
                this.failPersistence("HARNESS_EVALUATION_SETTLEMENT_PERSISTENCE_FAILED");
            }
          },
        };
      },
    };
    return {
      budget,
      rows: () => indices.map((index) => this.calls[index]!),
      trace: () => [...trace],
      close: () => {
        closed = true;
      },
    };
  }
  dispose(): void {
    clearTimeout(this.timeout);
  }
}

function invokeSync<T>(sink: (value: T) => void, value: T): void {
  const result: unknown = sink(value);
  if (
    result &&
    (typeof result === "object" || typeof result === "function") &&
    typeof (result as { then?: unknown }).then === "function"
  ) {
    // Observe a rejected asynchronous sink, but never accept it as durability.
    void Promise.resolve(result).catch(() => undefined);
    throw new Error("HARNESS_EVALUATION_ASYNC_DURABILITY_SINK");
  }
}

function normalizeReceipt(receipt: EvaluationCallReceipt): EvaluationCallReceipt {
  const token = (value: number | null) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
  return {
    outcome: ["completed", "failed", "canceled"].includes(receipt.outcome)
      ? receipt.outcome
      : "failed",
    inputTokens: token(receipt.inputTokens),
    outputTokens: token(receipt.outputTokens),
    costUsd: sumKnown([receipt.costUsd]),
    elapsedMs: sumKnown([receipt.elapsedMs]) ?? 0,
  };
}

function aggregate(calls: readonly EvaluationCallReceipt[], elapsedMs: number): EvaluationUsage {
  return {
    modelCalls: calls.length,
    inputTokens: sumTokens(calls.map((call) => call.inputTokens)),
    outputTokens: sumTokens(calls.map((call) => call.outputTokens)),
    costUsd: sumKnown(calls.map((call) => call.costUsd)),
    elapsedMs,
  };
}

async function bounded<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const abort = () =>
      reject(signal.reason ?? new DOMException("HARNESS_EVALUATION_CANCELED", "AbortError"));
    pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

class ComparisonRun {
  readonly cases: ComparisonCase[] = [];
  readonly revisions: ComparisonRevision[] = [];
  readonly ledger: CallLedger;
  readonly now: () => number;
  readonly started: number;
  readonly identity: EvaluationIdentity;
  readonly limits: EvaluationLimits;
  selected = UNCHANGED_WORKFLOW;
  locked = false;
  evaluationOpened = false;
  selectionStarted = 0;
  selectionElapsed = 0;
  status: ComparisonReport["status"] = "completed";
  diagnostic: string | null = null;
  private consecutiveFailures = 0;
  accountingComplete = true;
  evaluationTaskIds: string[] = [];
  evaluationTaskHashes: string[] = [];
  stage: NonNullable<ComparisonReport["study"]>["stage"] = "development";
  strongestFixed = FIXED_WORKFLOW;
  stopReason: NonNullable<ComparisonReport["study"]>["stopReason"] = null;
  confirmationApproved = false;
  readonly freezeHash: string;
  readonly restored: ComparisonCheckpoint | undefined;
  split: ComparisonReport["developmentSplit"] = {
    feedbackIds: [],
    selectionIds: [],
    feedbackRepositories: [],
    selectionRepositories: [],
  };
  constructor(readonly options: ComparisonOptions) {
    this.options = {
      ...options,
      study: options.study ? freeze(structuredClone(options.study)) : undefined,
      developmentSplit: options.developmentSplit
        ? freeze(structuredClone(options.developmentSplit))
        : undefined,
    };
    this.now = options.now ?? Date.now;
    this.started = this.now();
    this.identity = freeze({ ...options.adapter.identity });
    this.limits = freeze({ ...DEFAULT_EVALUATION_LIMITS, ...options.limits });
    assertLimits(this.limits);
    assertOptions(options);
    assertFixedCandidates(options);
    this.freezeHash = comparisonFreezeHash(options, this.limits);
    this.restored = options.recovery
      ? restoreCheckpoint(this.freezeHash, options.recovery)
      : undefined;
    if (this.restored) this.restore(this.restored.report);
    this.started = this.now() - (this.restored?.elapsedMs ?? 0);
    if (
      !Number.isSafeInteger(options.repeats ?? 1) ||
      (options.repeats ?? 1) < 1 ||
      (options.repeats ?? 1) > 10
    )
      throw new Error("HARNESS_EVALUATION_INVALID_REPEATS");
    this.ledger = new CallLedger(
      this.identity,
      this.limits,
      this.now,
      options.onCall,
      options.signal,
      options.onAdmission,
      this.restored?.report.calls,
      this.restored?.elapsedMs,
    );
  }
  private restore(report: ComparisonReport): void {
    this.cases.push(...report.cases);
    this.revisions.push(...report.revisions);
    this.selected = freeze({ ...report.selected });
    this.locked = report.selectionLocked;
    this.evaluationOpened = report.evaluationOpened;
    this.evaluationTaskIds = [...report.schedule.evaluationTaskIds];
    this.evaluationTaskHashes = [...(report.schedule.evaluationTaskHashes ?? [])];
    this.split = report.developmentSplit;
    this.selectionElapsed = report.selectionOverhead.elapsedMs;
    this.strongestFixed = report.study?.strongestFixed ?? FIXED_WORKFLOW;
    this.stopReason = report.study?.stopReason ?? null;
    this.confirmationApproved = report.study?.confirmationApproved ?? false;
    this.stage = report.study?.stage ?? "selection-locked";
  }
  async case(
    task: BenchmarkTask,
    workflow: EvaluationWorkflow,
    condition: ComparisonCondition,
    phase: ComparisonCase["phase"],
    repeat = 0,
    local = false,
  ): Promise<DevelopmentFeedback> {
    this.ledger.assertCurrent(this.options.adapter);
    const started = this.now();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, this.ledger.signal]);
    const timer = setTimeout(
      () => controller.abort(new Error("HARNESS_EVALUATION_TASK_DEADLINE")),
      this.limits.maxTaskMs,
    );
    const scope = this.ledger.scope(phase, condition, task.id, signal, this.options.adapter);
    let execution: SolverExecution;
    try {
      const localAdapter = this.options.adapter as EvaluationAdapter & {
        solveLocal?: EvaluationAdapter["solve"];
      };
      const solver = local ? (this.options.localSolve ?? localAdapter.solveLocal) : undefined;
      if (local && !solver) throw new Error("HARNESS_EVALUATION_LOCAL_CONTROL_UNAVAILABLE");
      const result = await bounded(
        solver
          ? solver.call(this.options.adapter, task, workflow, signal, this.limits, scope.budget)
          : this.options.adapter.solve(task, workflow, signal, this.limits, scope.budget),
        signal,
      );
      this.ledger.assertCurrent(this.options.adapter);
      assertAccounted(scope.rows(), result.usage.modelCalls);
      execution = {
        ...result,
        answer: result.answer.slice(0, 32_768),
        trace: scope.trace().length
          ? scope.trace()
          : result.trace.slice(-16).map((entry) => entry.slice(0, 8192)),
        usage: aggregate(scope.rows(), Math.max(0, this.now() - started)),
      };
    } catch (error) {
      const diagnostic = diagnosticOf(error);
      if (!scope.rows().length || diagnostic === "HARNESS_EVALUATION_ACCOUNTING_MISMATCH")
        this.accountingComplete = false;
      execution = {
        answer: "",
        trace: scope.trace(),
        usage: aggregate(scope.rows(), Math.max(0, this.now() - started)),
        outcome: failureOutcome(signal.aborted, diagnostic),
        diagnostic,
      };
      if (!this.accountingComplete)
        execution = {
          ...execution,
          usage: { ...execution.usage, inputTokens: null, outputTokens: null, costUsd: null },
        };
    } finally {
      clearTimeout(timer);
      scope.close();
    }
    const grade =
      execution.outcome === "completed"
        ? safeGrade(this.options.benchmark.grade(task, execution.answer))
        : failureGrade;
    this.cases.push(
      freeze({
        phase,
        condition,
        taskId: task.id,
        repositoryId: task.repositoryId,
        family: task.family,
        snapshotHash: task.snapshotHash,
        repeat,
        workflow: { ...workflow },
        execution,
        grade,
      }),
    );
    this.consecutiveFailures = execution.outcome === "failed" ? this.consecutiveFailures + 1 : 0;
    if (this.ledger.signal.aborted) this.ledger.signal.throwIfAborted();
    if (
      execution.diagnostic &&
      /ACCOUNTING_MISMATCH|IDENTITY_CHANGED|PROVIDER_BLOCKED|TOTAL_CALL_BUDGET|COST_BUDGET|RUN_DEADLINE|LOCAL_CONTROL_UNAVAILABLE/.test(
        execution.diagnostic,
      )
    )
      throw new Error(execution.diagnostic);
    if (this.consecutiveFailures >= 2)
      throw new Error("HARNESS_EVALUATION_REPEATED_SOLVER_FAILURE");
    return { task, execution, grade };
  }
  async admitEvaluation(): Promise<boolean> {
    if (this.options.study?.mode === "development-only") {
      this.stopReason ??= "development-only";
      this.stage = "completed";
      this.checkpoint("completed");
      return false;
    }
    if (this.confirmationApproved) return true;
    const gate = this.options.beforeEvaluation;
    const approved = gate
      ? await bounded(
          Promise.resolve(gate(freeze(structuredClone(this.report())))),
          this.ledger.signal,
        )
      : true;
    this.ledger.assertCurrent(this.options.adapter);
    if (
      !approved ||
      (this.options.study && checkpointHash(this.selected) === checkpointHash(this.strongestFixed))
    ) {
      if (!approved) this.stopReason = "gate-declined";
      this.stage = "completed";
      this.checkpoint("completed");
      return false;
    }
    this.confirmationApproved = true;
    this.checkpoint("selection-locked");
    return true;
  }
  async development(
    tasks: readonly BenchmarkTask[],
    workflow: EvaluationWorkflow,
    condition: ComparisonCondition,
  ) {
    const feedback: DevelopmentFeedback[] = [];
    for (const task of tasks)
      feedback.push(await this.case(task, workflow, condition, "development"));
    return feedback;
  }
  async select(tasks: readonly BenchmarkTask[]) {
    this.selectionStarted = this.now();
    const split = partitionDevelopment(tasks, this.options.developmentSplit);
    this.split = freeze({
      feedbackIds: split.feedback.map((task) => task.id),
      selectionIds: split.selection.map((task) => task.id),
      feedbackRepositories: [...new Set(split.feedback.map((task) => task.repositoryId))],
      selectionRepositories: [...new Set(split.selection.map((task) => task.repositoryId))],
    });
    const baselineFeedback = await this.development(split.feedback, UNCHANGED_WORKFLOW, "baseline");
    const baselineSelection = await this.development(
      split.selection,
      UNCHANGED_WORKFLOW,
      "baseline",
    );
    let best = baselineSelection;
    let feedback: readonly DevelopmentFeedback[] = baselineFeedback;
    const fixedCandidates = this.options.study
      ? (this.options.study.fixedCandidates ?? [FIXED_WORKFLOW])
      : [FIXED_WORKFLOW];
    const seen = new Set([checkpointHash(UNCHANGED_WORKFLOW)]);
    for (const workflow of fixedCandidates) {
      const hash = checkpointHash(workflow);
      if (this.options.study && seen.has(hash)) continue;
      seen.add(hash);
      const fixedFeedback = await this.development(split.feedback, workflow, "fixed");
      const fixedSelection = await this.development(split.selection, workflow, "fixed");
      if (improvedQuality(fixedSelection, best)) {
        this.selected = workflow;
        best = fixedSelection;
        feedback = fixedFeedback;
      }
    }
    if (this.options.study) this.strongestFixed = this.selected;
    let current = this.selected;
    for (let round = 1; round <= this.limits.maxProposals; round++) {
      if (this.options.study && score(best) === split.selection.length) {
        this.stopReason = "saturated";
        break;
      }
      const proposal = await this.proposal(current, feedback, round);
      if (!proposal.workflow) {
        feedback = withRejection(feedback);
        continue;
      }
      const hash = checkpointHash(proposal.workflow);
      if (this.options.study && seen.has(hash)) {
        this.revisions.push({ ...proposal, result: "duplicate" });
        feedback = withRejection(feedback, "prior-proposal-rejected:duplicate-reviewed-workflow");
        continue;
      }
      seen.add(hash);
      const candidateFeedback = await this.development(
        split.feedback,
        proposal.workflow,
        "adaptive",
      );
      const candidateSelection = await this.development(
        split.selection,
        proposal.workflow,
        "adaptive",
      );
      const selected = improvedQuality(candidateSelection, best);
      this.revisions.push({
        ...proposal,
        result: selected ? "selected" : "no-improvement",
        score: score(candidateSelection),
      });
      if (selected) {
        this.selected = proposal.workflow;
        best = candidateSelection;
      }
      if (!this.options.study || selected) {
        current = proposal.workflow;
        feedback = candidateFeedback;
      }
    }
    await this.lockSelection();
  }
  private async lockSelection() {
    if (
      this.options.study &&
      !this.stopReason &&
      checkpointHash(this.selected) === checkpointHash(this.strongestFixed)
    )
      this.stopReason = "no-improvement";
    this.selected = freeze(structuredClone(this.selected));
    this.locked = true;
    this.stage = "selection-locked";
    try {
      this.ledger.assertCurrent(this.options.adapter);
      await bounded(
        Promise.resolve(this.options.onSelectionLocked?.(this.selected)),
        this.ledger.signal,
      );
    } finally {
      this.selectionElapsed = Math.max(0, this.now() - this.selectionStarted);
    }
  }
  checkpoint(phase: ComparisonCheckpoint["phase"]): void {
    if (!this.options.onCheckpoint) return;
    if (this.ledger.calls.some((call) => !call.settled))
      throw this.ledger.failPersistence("HARNESS_EVALUATION_UNSETTLED_ADMISSIONS");
    const report = structuredClone(this.report());
    const elapsedMs = report.totals.elapsedMs;
    const checkpoint: ComparisonCheckpoint = {
      version: 1,
      freezeHash: this.freezeHash,
      phase,
      elapsedMs,
      report,
      stateHash: checkpointHash({ phase, elapsedMs, report }),
    };
    if (Buffer.byteLength(JSON.stringify(checkpoint)) > 64 * 1024 * 1024)
      throw this.ledger.failPersistence("HARNESS_EVALUATION_CHECKPOINT_SIZE_LIMIT");
    try {
      invokeSync(this.options.onCheckpoint, freeze(checkpoint));
    } catch {
      throw this.ledger.failPersistence("HARNESS_EVALUATION_CHECKPOINT_PERSISTENCE_FAILED");
    }
    this.ledger.assertCurrent(this.options.adapter);
  }
  async proposal(
    current: EvaluationWorkflow,
    feedback: readonly DevelopmentFeedback[],
    round: number,
  ) {
    this.ledger.assertCurrent(this.options.adapter);
    const started = this.now();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, this.ledger.signal]);
    const timer = setTimeout(
      () => controller.abort(new Error("HARNESS_EVALUATION_PROPOSAL_DEADLINE")),
      this.limits.maxTaskMs,
    );
    const scope = this.ledger.scope("selection", "proposer", null, signal, this.options.adapter, 1);
    try {
      const result = await bounded(
        this.options.adapter.propose(
          freeze({ current: { ...current }, feedback: [...feedback], round }),
          signal,
          scope.budget,
        ),
        signal,
      );
      this.ledger.assertCurrent(this.options.adapter);
      if (scope.rows().length !== 1 || result.usage.modelCalls !== 1 || !scope.rows()[0]!.settled)
        throw new Error("HARNESS_EVALUATION_ACCOUNTING_MISMATCH");
      const workflow = parseEvaluationWorkflow(result.text);
      const revision: ComparisonRevision = {
        round,
        parentHash: profileHash(current),
        workflow,
        result: workflow ? "no-improvement" : "invalid",
        score: null,
        usage: aggregate(scope.rows(), Math.max(0, this.now() - started)),
      };
      if (!workflow) this.revisions.push(revision);
      return revision;
    } catch (error) {
      if (!scope.rows().length || diagnosticOf(error) === "HARNESS_EVALUATION_ACCOUNTING_MISMATCH")
        this.accountingComplete = false;
      this.revisions.push({
        round,
        parentHash: profileHash(current),
        workflow: null,
        result: "failed",
        score: null,
        usage: aggregate(scope.rows(), Math.max(0, this.now() - started)),
      });
      throw error;
    } finally {
      clearTimeout(timer);
      scope.close();
    }
  }
  async evaluate(tasks: readonly BenchmarkTask[], development: readonly BenchmarkTask[]) {
    const previous = new Set(development.map((task) => task.id));
    const previousRepositories = new Set(development.map((task) => task.repositoryId));
    const previousSources = new Set(development.map((task) => task.snapshotHash));
    const evaluationIds = new Set<string>();
    for (const task of tasks) {
      if (
        previous.has(task.id) ||
        evaluationIds.has(task.id) ||
        previousRepositories.has(task.repositoryId) ||
        previousSources.has(task.snapshotHash)
      )
        throw new Error("HARNESS_EVALUATION_SPLIT_OVERLAP");
      evaluationIds.add(task.id);
    }
    const ordered = roundRobinEvaluation(tasks);
    if (
      this.restored?.report.evaluationOpened &&
      (checkpointHash(ordered.map((task) => task.id)) !== checkpointHash(this.evaluationTaskIds) ||
        checkpointHash(ordered.map((task) => checkpointHash(task))) !==
          checkpointHash(this.evaluationTaskHashes))
    )
      throw new Error("HARNESS_EVALUATION_UNSAFE_RECOVERY");
    this.evaluationTaskIds = ordered.map((task) => task.id);
    this.evaluationTaskHashes = ordered.map((task) => checkpointHash(task));
    this.stage = "confirmation";
    this.checkpoint("evaluation");
    for (let repeat = 0; repeat < (this.options.repeats ?? 1); repeat++) {
      for (const [index, task] of ordered.entries()) {
        // Each condition occupies every position; each pair has both orders.
        const orders: readonly (readonly ComparisonCondition[])[] = [
          ["baseline", "fixed", "local-selector", "adaptive"],
          ["fixed", "adaptive", "baseline", "local-selector"],
          ["adaptive", "local-selector", "fixed", "baseline"],
          ["local-selector", "baseline", "adaptive", "fixed"],
        ];
        const studyOrder: readonly ComparisonCondition[] =
          (index + repeat) % 2 ? ["adaptive", "fixed"] : ["fixed", "adaptive"];
        const order = this.options.study ? studyOrder : orders[(index + repeat) % orders.length]!;
        for (const condition of order) {
          const workflows = {
            baseline: UNCHANGED_WORKFLOW,
            fixed: this.options.study ? this.strongestFixed : FIXED_WORKFLOW,
            adaptive: this.selected,
            "local-selector": UNCHANGED_WORKFLOW,
          };
          const workflow = workflows[condition];
          if (this.completedCell(task, workflow, condition, repeat)) continue;
          await this.case(
            task,
            workflow,
            condition,
            "evaluation",
            repeat,
            condition === "local-selector",
          );
          this.checkpoint("evaluation");
        }
      }
    }
  }
  private completedCell(
    task: BenchmarkTask,
    workflow: EvaluationWorkflow,
    condition: ComparisonCondition,
    repeat: number,
  ): boolean {
    const completed = this.cases.find(
      (row) =>
        row.phase === "evaluation" &&
        row.taskId === task.id &&
        row.repeat === repeat &&
        row.condition === condition,
    );
    if (!completed) return false;
    if (
      completed.snapshotHash !== task.snapshotHash ||
      completed.repositoryId !== task.repositoryId ||
      completed.family !== task.family ||
      checkpointHash(completed.workflow) !== checkpointHash(workflow)
    )
      throw new Error("HARNESS_EVALUATION_UNSAFE_RECOVERY");
    return true;
  }
  report(): ComparisonReport {
    const conditions = ["baseline", "fixed", "adaptive", "local-selector"] as const;
    const summaries = Object.fromEntries(
      conditions.map((condition) => [condition, summarize(this.cases, condition)]),
    ) as Record<ComparisonCondition, ComparisonSummary>;
    const paired = Object.fromEntries(
      conditions
        .filter((condition) => condition !== "baseline")
        .map((condition) => {
          const pairs = pairedCases(this.cases, condition);
          return [condition, comparisonMetric(pairs)];
        }),
    ) as unknown as ComparisonReport["pairedVsBaseline"];
    const totals = this.accountedUsage(
      aggregate(this.ledger.calls, Math.max(0, this.now() - this.started)),
    );
    return {
      version: 1,
      benchmark: { id: this.options.benchmark.id, revision: this.options.benchmark.revision },
      identity: this.identity,
      status: this.status,
      diagnostic: this.diagnostic,
      limits: this.limits,
      accountingComplete: this.accountingComplete && this.ledger.durabilityComplete,
      selected: this.selected,
      selectionLocked: this.locked,
      evaluationOpened: this.evaluationOpened,
      revisions: this.revisions,
      cases: this.cases,
      calls: this.ledger.calls,
      totals,
      selectionOverhead: this.accountedUsage(
        aggregate(
          this.ledger.calls.filter((call) => call.phase !== "evaluation"),
          this.locked ? this.selectionElapsed : Math.max(0, this.now() - this.started),
        ),
      ),
      summaries,
      pairedVsBaseline: paired,
      pairedAdaptiveVsFixed: comparisonMetric(pairedCases(this.cases, "adaptive", "fixed")),
      developmentSplit: this.split,
      schedule: {
        developmentLocal: false,
        evaluationOrder: "family-repository-round-robin-v1",
        evaluationTaskIds: this.evaluationTaskIds,
        ...(this.options.onCheckpoint ? { evaluationTaskHashes: this.evaluationTaskHashes } : {}),
      },
      ...(this.options.study
        ? {
            study: {
              mode: this.options.study.mode,
              strongestFixed: this.strongestFixed,
              stopReason: this.stopReason,
              confirmationApproved: this.confirmationApproved,
              confirmationConditions: ["fixed", "adaptive"] as const,
              stage: this.stage,
            },
          }
        : {}),
      claims: {
        automaticProductionPromotion: false,
        provenQualityGain: false,
        uncertainty: "paired-repository-cluster-bootstrap-descriptive-only",
        stochasticRepeats: this.options.repeats ?? 1,
      },
    };
  }
  private accountedUsage(usage: EvaluationUsage): EvaluationUsage {
    return this.accountingComplete
      ? usage
      : { ...usage, inputTokens: null, outputTokens: null, costUsd: null };
  }
}

function assertAccounted(rows: readonly ComparisonCall[], reportedCalls: number): void {
  if (!rows.length || reportedCalls !== rows.length || rows.some((row) => !row.settled))
    throw new Error("HARNESS_EVALUATION_ACCOUNTING_MISMATCH");
}

function score(feedback: readonly DevelopmentFeedback[]): number {
  return feedback.reduce((total, item) => total + item.grade.score, 0);
}

function improvedQuality(
  candidate: readonly DevelopmentFeedback[],
  baseline: readonly DevelopmentFeedback[],
): boolean {
  return (
    candidate.length === baseline.length &&
    candidate.every((item) => item.execution.outcome === "completed") &&
    score(candidate) > score(baseline) &&
    candidate.filter((item) => item.grade.evidenceCorrect).length >=
      baseline.filter((item) => item.grade.evidenceCorrect).length
  );
}

function withRejection(
  feedback: readonly DevelopmentFeedback[],
  diagnostic = "prior-proposal-rejected:invalid-reviewed-workflow",
): readonly DevelopmentFeedback[] {
  return feedback.map((item) => ({
    ...item,
    execution: {
      ...item.execution,
      trace: [diagnostic, ...item.execution.trace].slice(0, 16),
    },
  }));
}

function diagnosticOf(error: unknown): string {
  if (error instanceof Error && /^HARNESS_EVALUATION_[A-Z_]+$/.test(error.message))
    return error.message;
  return "HARNESS_EVALUATION_FAILED";
}

function failureOutcome(
  canceled: boolean,
  diagnostic: string,
): "canceled" | "budget-exceeded" | "failed" {
  if (/BUDGET|DEADLINE/.test(diagnostic)) return "budget-exceeded";
  if (canceled) return "canceled";
  return "failed";
}

function summarize(
  cases: readonly ComparisonCase[],
  condition: ComparisonCondition,
): ComparisonSummary {
  const rows = cases.filter((row) => row.phase === "evaluation" && row.condition === condition);
  const elapsedMs = sumKnown(rows.map((row) => row.execution.usage.elapsedMs)) ?? 0;
  const usage: EvaluationUsage = {
    modelCalls: rows.reduce((total, row) => total + row.execution.usage.modelCalls, 0),
    inputTokens: sumTokens(rows.map((row) => row.execution.usage.inputTokens)),
    outputTokens: sumTokens(rows.map((row) => row.execution.usage.outputTokens)),
    costUsd: sumKnown(rows.map((row) => row.execution.usage.costUsd)),
    elapsedMs,
  };
  const correct = rows.filter((row) => row.grade.score === 1).length;
  return {
    count: rows.length,
    correct,
    answerCorrect: rows.filter((row) => row.grade.answerCorrect).length,
    evidenceCorrect: rows.filter((row) => row.grade.evidenceCorrect).length,
    accuracy: meanKnown(rows.map((row) => row.grade.score)),
    completed: rows.filter((row) => row.execution.outcome === "completed").length,
    usage,
    correctPerUsd: measuredRate(correct, usage.costUsd),
    correctPerSecond: measuredRate(correct, usage.elapsedMs / 1000),
  };
}

function pairedCases(
  cases: readonly ComparisonCase[],
  condition: ComparisonCondition,
  reference: ComparisonCondition = "baseline",
): Array<readonly [number, number, string]> {
  const rows = cases.filter((row) => row.phase === "evaluation");
  return rows
    .filter((row) => row.condition === reference)
    .flatMap((baseline) => {
      const candidate = rows.find(
        (row) =>
          row.condition === condition &&
          row.taskId === baseline.taskId &&
          row.snapshotHash === baseline.snapshotHash &&
          row.repeat === baseline.repeat,
      );
      return candidate
        ? [[baseline.grade.score, candidate.grade.score, baseline.repositoryId] as const]
        : [];
    });
}

function comparisonMetric(pairs: readonly (readonly [number, number, string])[]) {
  return pairedDifference(
    pairs.map((pair) => pair[0]),
    pairs.map((pair) => pair[1]),
    pairs.map((pair) => pair[2]),
  );
}

/** Deterministic repository-disjoint feedback and selection, stratified by family. */
function partitionDevelopment(
  tasks: readonly BenchmarkTask[],
  explicit?: ComparisonOptions["developmentSplit"],
) {
  if (explicit) {
    const ids = [...explicit.feedbackIds, ...explicit.selectionIds];
    const byId = new Map(tasks.map((task) => [task.id, task]));
    if (
      !explicit.feedbackIds.length ||
      !explicit.selectionIds.length ||
      ids.length !== tasks.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !byId.has(id))
    )
      throw new Error("HARNESS_EVALUATION_INVALID_DEVELOPMENT_SPLIT");
    const feedback = explicit.feedbackIds.map((id) => byId.get(id)!);
    const selection = explicit.selectionIds.map((id) => byId.get(id)!);
    const repositories = new Set(feedback.map((task) => task.repositoryId));
    const snapshots = new Set(feedback.map((task) => task.snapshotHash));
    if (
      selection.some(
        (task) => repositories.has(task.repositoryId) || snapshots.has(task.snapshotHash),
      )
    )
      throw new Error("HARNESS_EVALUATION_INVALID_DEVELOPMENT_SPLIT");
    return { feedback, selection };
  }
  const families = [...new Set(tasks.map((task) => task.family))].sort();
  const feedback: BenchmarkTask[] = [];
  const selection: BenchmarkTask[] = [];
  for (const family of families) {
    const group = tasks.filter((task) => task.family === family);
    const repositories = [...new Set(group.map((task) => task.repositoryId))].sort();
    if (repositories.length < 2 || repositories.length % 2)
      throw new Error("HARNESS_EVALUATION_INVALID_DEVELOPMENT_SPLIT");
    for (const [index, repository] of repositories.entries()) {
      const destination = index % 2 === 0 ? feedback : selection;
      destination.push(
        ...group
          .filter((task) => task.repositoryId === repository)
          .sort((a, b) => a.id.localeCompare(b.id)),
      );
    }
  }
  const snapshots = new Set(feedback.map((task) => task.snapshotHash));
  if (
    !feedback.length ||
    feedback.length !== selection.length ||
    selection.some((task) => snapshots.has(task.snapshotHash))
  )
    throw new Error("HARNESS_EVALUATION_INVALID_DEVELOPMENT_SPLIT");
  return { feedback, selection };
}

/** Public identity only: each family and repository appears before its next question. */
function roundRobinEvaluation(tasks: readonly BenchmarkTask[]): BenchmarkTask[] {
  const families = [...new Set(tasks.map((task) => task.family))].sort();
  const groups = families.map((family) => {
    const rows = tasks.filter((task) => task.family === family);
    return [...new Set(rows.map((task) => task.repositoryId))]
      .sort()
      .map((repository) =>
        rows
          .filter((task) => task.repositoryId === repository)
          .sort((a, b) => a.id.localeCompare(b.id)),
      );
  });
  const result: BenchmarkTask[] = [];
  const maxRepositories = Math.max(...groups.map((group) => group.length));
  const maxQuestions = Math.max(
    ...groups.flatMap((group) => group.map((repository) => repository.length)),
  );
  for (let question = 0; question < maxQuestions; question++) {
    for (let repository = 0; repository < maxRepositories; repository++) {
      for (const family of groups) {
        const task = family[repository]?.[question];
        if (task) result.push(task);
      }
    }
  }
  return result;
}

export async function runHarnessComparison(options: ComparisonOptions): Promise<ComparisonReport> {
  const run = new ComparisonRun(options);
  try {
    const development = options.benchmark.development.map(freezeTask);
    if (
      !development.length ||
      development.length > 128 ||
      new Set(development.map((task) => task.id)).size !== development.length
    )
      throw new Error("HARNESS_EVALUATION_INVALID_DEVELOPMENT");
    if (run.restored?.phase === "completed") return run.report();
    if (!run.restored) {
      await run.select(development);
      run.checkpoint("selection-locked");
    }
    run.ledger.assertCurrent(options.adapter);
    if (!(await run.admitEvaluation())) return run.report();
    // No proposer is reachable after this boundary. The selected profile is frozen.
    run.evaluationOpened = true;
    const tasks = (
      await bounded(Promise.resolve(options.benchmark.loadEvaluation()), run.ledger.signal)
    ).map(freezeTask);
    if (!tasks.length || tasks.length > 128) throw new Error("HARNESS_EVALUATION_INVALID_HELD_OUT");
    await run.evaluate(tasks, development);
    run.stage = "completed";
    run.checkpoint("completed");
  } catch (error) {
    const diagnostic = diagnosticOf(error);
    run.diagnostic = diagnostic;
    run.status = failureOutcome(options.signal?.aborted ?? false, diagnostic);
  } finally {
    run.ledger.dispose();
  }
  return run.report();
}
