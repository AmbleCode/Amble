import { expect, test, vi } from "vitest";
import { createRepositoryBenchmark } from "./fixtures.js";
import { benchmarkAnswerSchema } from "./grading.js";
import { runEvaluationCli } from "./cli.js";
import { checkpointHash } from "./recovery.js";
import {
  DEFAULT_EVALUATION_LIMITS,
  parseEvaluationWorkflow,
  runHarnessComparison,
} from "./runner.js";
import { FIXED_WORKFLOW, UNCHANGED_WORKFLOW } from "./types.js";
import type {
  BenchmarkTask,
  EvaluationAdapter,
  EvaluationCallBudget,
  EvaluationWorkflow,
  RepositoryBenchmark,
  RevisionRequest,
  SolverExecution,
} from "./types.js";
import type {
  ComparisonCall,
  ComparisonCheckpoint,
  ComparisonOptions,
  ComparisonReport,
  EvaluationTraceBudget,
} from "./runner.js";

const identity = Object.freeze({
  provider: "codex",
  model: "gpt-6.1-sol",
  measurement: "simulated",
  pricing: "unknown",
} as const);
const usage = { modelCalls: 1, inputTokens: 10, outputTokens: 3, costUsd: null, elapsedMs: 1 };
function task(id: string, repositoryId: string, family: string): BenchmarkTask {
  return {
    id,
    repositoryId,
    family,
    question: "What is the result?",
    snapshotHash: repositoryId,
    answerSchema: benchmarkAnswerSchema(["result"]),
    files: [{ path: "source.ts", content: "return true;\n" }],
  };
}
function benchmark(): RepositoryBenchmark {
  const development = ["auth", "config"].flatMap((family) =>
    ["a", "b"].flatMap((repo) =>
      [0, 1, 2].map((index) => task(`${family}/${repo}/${index}`, `${family}/${repo}`, family)),
    ),
  );
  return {
    id: "synthetic",
    revision: "1",
    development,
    loadEvaluation: () => [
      task("held/1", "held/repo1", "unseen"),
      task("held/2", "held/repo2", "unseen"),
    ],
    grade: (_task, answer) => ({
      score: answer === "good" ? 1 : 0,
      answerCorrect: answer === "good",
      evidenceCorrect: answer === "good",
      reasons: answer === "good" ? [] : ["wrong-facts"],
    }),
  };
}
function record(budget: EvaluationCallBudget, phase: "solver" | "proposal" = "solver") {
  budget.admit(phase).complete({
    outcome: "completed",
    inputTokens: 10,
    outputTokens: 3,
    costUsd: null,
    elapsedMs: 1,
  });
}
function adapter(
  answer: (task: BenchmarkTask, workflow: EvaluationWorkflow) => string = () => "bad",
  proposal: (request: RevisionRequest) => string = () => "invalid",
): EvaluationAdapter & { solveLocal: EvaluationAdapter["solve"] } {
  const solve: EvaluationAdapter["solve"] = async (input, workflow, _signal, _limits, budget) => {
    record(budget);
    return { answer: answer(input, workflow), trace: [], usage, outcome: "completed" };
  };
  return {
    identity,
    solve,
    solveLocal: solve,
    propose: async (request, _signal, budget) => {
      record(budget, "proposal");
      return { text: proposal(request), usage };
    },
  };
}

test("authorized two-hour run limit is accepted while above-bound duration is denied", async () => {
  const controller = new AbortController();
  controller.abort();
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: adapter(),
    signal: controller.signal,
    limits: { maxRunMs: 7_200_000 },
  });
  expect(report.status).toBe("canceled");
  expect(report.calls).toHaveLength(0);
  expect(DEFAULT_EVALUATION_LIMITS.maxRunMs).toBe(1_800_000);
  await expect(
    runHarnessComparison({
      benchmark: benchmark(),
      adapter: adapter(),
      limits: { maxRunMs: 7_200_001 },
    }),
  ).rejects.toThrow("HARNESS_EVALUATION_INVALID_LIMITS");
});

test("strict finite workflow parser accepts exactly the five reviewed fields", () => {
  expect(parseEvaluationWorkflow(JSON.stringify(FIXED_WORKFLOW))).toEqual(FIXED_WORKFLOW);
  for (const value of [
    null,
    [],
    { ...FIXED_WORKFLOW, code: "process.exit()" },
    { ...FIXED_WORKFLOW, bytesPerSource: 8192 },
    { ...FIXED_WORKFLOW, retrieval: "shell" },
    { ...FIXED_WORKFLOW, retrieval: ["agent"] },
    { ...FIXED_WORKFLOW, evidence: ["head"] },
    { ...FIXED_WORKFLOW, version: 2 },
    { ...FIXED_WORKFLOW, verification: "oracle" },
  ])
    expect(parseEvaluationWorkflow(JSON.stringify(value))).toBeNull();
  expect(parseEvaluationWorkflow("x".repeat(2049))).toBeNull();
  expect(parseEvaluationWorkflow("```json\n{}\n``` bad")).toBeNull();
});

test.each(["throw", "async"])(
  "durable admission %s fails closed before completion dispatch",
  async (kind) => {
    let dispatched = 0;
    const fake = adapter();
    fake.solve = async (_task, _workflow, _signal, _limits, budget) => {
      record(budget);
      dispatched++;
      return { answer: "good", trace: [], usage, outcome: "completed" };
    };
    const report = await runHarnessComparison({
      benchmark: benchmark(),
      adapter: fake,
      onAdmission:
        kind === "throw"
          ? () => {
              throw new Error("disk-full");
            }
          : async () => undefined,
      onCall: () => undefined,
    });
    expect(dispatched).toBe(0);
    expect(report.diagnostic).toBe("HARNESS_EVALUATION_ADMISSION_PERSISTENCE_FAILED");
    expect(report.status).toBe("failed");
    expect(report.evaluationOpened).toBe(false);
    expect(report.calls[0]?.settled).toBe(false);
    expect(report.accountingComplete).toBe(false);
    expect(report.totals.inputTokens).toBeNull();
  },
);

test.each(["throw", "async"])(
  "durable settlement %s stops the run with known spend retained",
  async (kind) => {
    const fake = adapter();
    const solve = vi.spyOn(fake, "solve");
    const admitted: ComparisonCall[] = [];
    const report = await runHarnessComparison({
      benchmark: benchmark(),
      adapter: fake,
      onAdmission: (row) => {
        admitted.push(row);
      },
      onCall:
        kind === "throw"
          ? () => {
              throw new Error("fsync");
            }
          : async () => undefined,
    });
    expect(admitted).toHaveLength(1);
    expect(admitted[0]?.settled).toBe(false);
    expect(solve).toHaveBeenCalledTimes(1);
    expect(report.diagnostic).toBe("HARNESS_EVALUATION_SETTLEMENT_PERSISTENCE_FAILED");
    expect(report.calls[0]).toMatchObject({ settled: true, inputTokens: 10, outputTokens: 3 });
    expect(report.accountingComplete).toBe(false);
    expect(report.totals).toMatchObject({ inputTokens: 10, outputTokens: 3, costUsd: null });
    expect(report.evaluationOpened).toBe(false);
  },
);

test("legacy diagnostic callbacks remain non-fatal without durable opt-in", async () => {
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: adapter(),
    limits: { maxProposals: 0 },
    onCall: () => {
      throw new Error("legacy-observer");
    },
  });
  expect(report.status).toBe("completed");
  expect(report.accountingComplete).toBe(true);
});

test("durable admission precedes dispatch and late cancellation measurements remain journaled", async () => {
  const controller = new AbortController();
  const journal: ComparisonCall[] = [];
  let dispatched = 0;
  let settle: ReturnType<EvaluationCallBudget["admit"]> | undefined;
  const fake = adapter();
  fake.solve = async (_task, _workflow, _signal, _limits, budget) => {
    settle = budget.admit("solver");
    expect(journal[0]).toMatchObject({ settled: false, inputTokens: null });
    dispatched++;
    controller.abort();
    settle.complete({
      outcome: "canceled",
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      elapsedMs: 1,
    });
    return { answer: "", trace: [], usage, outcome: "canceled" };
  };
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: fake,
    signal: controller.signal,
    onAdmission: (row) => {
      journal.push(row);
    },
    onCall: (row) => {
      journal.push(row);
    },
  });
  expect(report.status).toBe("canceled");
  settle!.complete({
    outcome: "completed",
    inputTokens: 17,
    outputTokens: 4,
    costUsd: null,
    elapsedMs: 20,
  });
  expect(dispatched).toBe(1);
  expect(journal).toHaveLength(3);
  expect(journal[2]).toMatchObject({
    settled: true,
    late: true,
    outcome: "canceled",
    inputTokens: 17,
    outputTokens: 4,
  });
});

test("identical fallback prevents confirmation even if feasibility gate returns true", async () => {
  const source = benchmark();
  const loadEvaluation = vi.fn(source.loadEvaluation);
  const gate = vi.fn(() => true);
  const report = await runHarnessComparison({
    benchmark: { ...source, loadEvaluation },
    adapter: adapter(() => "good"),
    study: { mode: "confirmation" },
    beforeEvaluation: gate,
  });
  expect(report.study?.stopReason).toBe("saturated");
  expect(report.study?.confirmationApproved).toBe(false);
  expect(gate).toHaveBeenCalledTimes(1);
  expect(loadEvaluation).not.toHaveBeenCalled();
});

test("cancel bounds an unresponsive confirmation gate and leaves evaluation sealed", async () => {
  const source = benchmark();
  const loadEvaluation = vi.fn(source.loadEvaluation);
  const controller = new AbortController();
  const gate = vi.fn(() => new Promise<boolean>(() => undefined));
  const pending = runHarnessComparison({
    benchmark: { ...source, loadEvaluation },
    adapter: adapter(),
    study: { mode: "confirmation" },
    beforeEvaluation: gate,
    signal: controller.signal,
  });
  await vi.waitFor(() => expect(gate).toHaveBeenCalledTimes(1));
  controller.abort();
  const report = await pending;
  expect(report.status).toBe("canceled");
  expect(loadEvaluation).not.toHaveBeenCalled();
});

test("development-only study selects strongest fixed with stable ties and never opens held-out", async () => {
  const source = benchmark();
  const loadEvaluation = vi.fn(source.loadEvaluation);
  const fake = adapter(() => "good");
  const propose = vi.spyOn(fake, "propose");
  const report = await runHarnessComparison({
    benchmark: { ...source, loadEvaluation },
    adapter: fake,
    study: { mode: "development-only" },
  });
  expect(report.study).toMatchObject({
    strongestFixed: UNCHANGED_WORKFLOW,
    stopReason: "saturated",
    stage: "completed",
  });
  expect(report.selected).toEqual(UNCHANGED_WORKFLOW);
  expect(report.status).toBe("completed");
  expect(propose).not.toHaveBeenCalled();
  expect(loadEvaluation).not.toHaveBeenCalled();
  expect(report.cases).toHaveLength(24);
});

test("predeclared fixed candidates are independently scored and first equal winner is retained", async () => {
  const head: EvaluationWorkflow = { ...UNCHANGED_WORKFLOW, evidence: "head" };
  const tail: EvaluationWorkflow = { ...head, evidence: "head-tail" };
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    limits: { maxProposals: 0 },
    adapter: adapter((input, workflow) =>
      workflow.evidence !== "none" && input.id.endsWith("/0") ? "good" : "bad",
    ),
    study: { mode: "development-only", fixedCandidates: [head, tail, head] },
  });
  expect(report.study?.strongestFixed).toEqual(head);
  expect(report.selected).toEqual(head);
  expect(report.cases).toHaveLength(36);
  expect(report.revisions).toHaveLength(0);
});

test("study skips canonical duplicate profiles while retaining their proposal cost", async () => {
  const fake = adapter(
    () => "bad",
    () =>
      JSON.stringify({
        verification: "citations",
        bytesPerSource: 2048,
        evidence: "head-tail",
        retrieval: "search-first",
        version: 1,
      }),
  );
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: fake,
    study: { mode: "development-only" },
  });
  expect(report.revisions.map((row) => row.result)).toEqual(["duplicate", "duplicate"]);
  expect(report.calls.filter((row) => row.callKind === "proposal")).toHaveLength(2);
  expect(report.cases).toHaveLength(24);
  expect(report.totals.modelCalls).toBe(26);
  expect(report.selected).toEqual(UNCHANGED_WORKFLOW);
});

test("feasibility gate sees complete development and can decline before supplier", async () => {
  const source = benchmark();
  const loadEvaluation = vi.fn(source.loadEvaluation);
  const candidate: EvaluationWorkflow = { ...UNCHANGED_WORKFLOW, evidence: "head" };
  const fake = adapter(
    (_task, workflow) => (workflow.evidence === "head" ? "good" : "bad"),
    () => JSON.stringify(candidate),
  );
  const beforeEvaluation = vi.fn((report: ComparisonReport) => {
    expect(report.selectionLocked).toBe(true);
    expect(report.evaluationOpened).toBe(false);
    expect(report.study).toMatchObject({
      strongestFixed: UNCHANGED_WORKFLOW,
      confirmationConditions: ["fixed", "adaptive"],
    });
    expect(report.cases).toHaveLength(36);
    return false;
  });
  const report = await runHarnessComparison({
    benchmark: { ...source, loadEvaluation },
    adapter: fake,
    study: { mode: "confirmation" },
    beforeEvaluation,
  });
  expect(report.study?.stopReason).toBe("gate-declined");
  expect(report.status).toBe("completed");
  expect(beforeEvaluation).toHaveBeenCalledTimes(1);
  expect(loadEvaluation).not.toHaveBeenCalled();
});

async function pauseAfterCommittedCell(extraLimits: ComparisonOptions["limits"] = {}) {
  const journal = new Map<number, ComparisonCall>();
  const controller = new AbortController();
  let committed: ComparisonCheckpoint | undefined;
  const options: ComparisonOptions = {
    benchmark: benchmark(),
    adapter: adapter(),
    limits: { maxProposals: 0, ...extraLimits },
    freezeId: "source-policy-corpus-v1",
    signal: controller.signal,
    onAdmission: (row) => {
      journal.set(row.sequence, row);
    },
    onCall: (row) => {
      journal.set(row.sequence, row);
    },
    onCheckpoint: (checkpoint) => {
      if (
        checkpoint.phase === "evaluation" &&
        checkpoint.report.cases.filter((row) => row.phase === "evaluation").length === 1
      ) {
        committed = structuredClone(checkpoint);
        controller.abort();
      }
    },
  };
  const partial = await runHarnessComparison(options);
  expect(partial.status).toBe("canceled");
  expect(committed).toBeDefined();
  return { options, checkpoint: committed!, calls: [...journal.values()] };
}

test("recovery resumes committed cells without replaying development or settled inference", async () => {
  const paused = await pauseAfterCommittedCell();
  const fake = adapter();
  const solve = vi.spyOn(fake, "solve");
  const solveLocal = vi.spyOn(fake, "solveLocal");
  const report = await runHarnessComparison({
    ...paused.options,
    adapter: fake,
    signal: undefined,
    onCheckpoint: () => undefined,
    recovery: { checkpoint: paused.checkpoint, calls: paused.calls },
  });
  expect(report.status).toBe("completed");
  // One held-out cell is already committed; the other seven alone are dispatched.
  expect(solve).toHaveBeenCalledTimes(5);
  expect(solveLocal).toHaveBeenCalledTimes(2);
  expect(report.calls).toHaveLength(32);
  expect(report.cases.filter((row) => row.phase === "development")).toHaveLength(24);
  expect(report.cases.filter((row) => row.phase === "evaluation")).toHaveLength(8);
  expect(report.calls.map((row) => row.sequence)).toEqual(
    Array.from({ length: 32 }, (_, index) => index + 1),
  );
  expect(report.totals.inputTokens).toBe(320);
  expect(report.totals.costUsd).toBeNull();
});

test.each(["extra-admission", "unsettled", "freeze", "model", "limits", "benchmark"])(
  "uncertain or incompatible recovery is denied before dispatch: %s",
  async (kind) => {
    const paused = await pauseAfterCommittedCell();
    const fake = adapter();
    const solve = vi.spyOn(fake, "solve");
    let options: ComparisonOptions = {
      ...paused.options,
      adapter: fake,
      signal: undefined,
      onCheckpoint: () => undefined,
      recovery: { checkpoint: paused.checkpoint, calls: paused.calls },
    };
    if (kind === "extra-admission")
      options = {
        ...options,
        recovery: {
          checkpoint: paused.checkpoint,
          calls: [
            ...paused.calls,
            { ...paused.calls[0]!, sequence: paused.calls.length + 1, settled: false },
          ],
        },
      };
    if (kind === "unsettled")
      options = {
        ...options,
        recovery: {
          checkpoint: paused.checkpoint,
          calls: paused.calls.map((row, index) =>
            index ? row : Object.assign({}, row, { settled: false }),
          ),
        },
      };
    if (kind === "freeze") options = { ...options, freezeId: "changed-source" };
    if (kind === "model")
      Object.defineProperty(fake, "identity", { value: { ...identity, model: "other" } });
    if (kind === "limits")
      options = { ...options, limits: { maxProposals: 0, maxTotalModelCalls: 1499 } };
    if (kind === "benchmark")
      options = { ...options, benchmark: { ...options.benchmark, revision: "changed" } };
    await expect(runHarnessComparison(options)).rejects.toThrow(
      "HARNESS_EVALUATION_UNSAFE_RECOVERY",
    );
    expect(solve).not.toHaveBeenCalled();
  },
);

test("recovery preserves cumulative time and call caps", async () => {
  const paused = await pauseAfterCommittedCell();
  const reportAtDeadline = {
    ...paused.checkpoint.report,
    totals: { ...paused.checkpoint.report.totals, elapsedMs: 1_800_000 },
  };
  const checkpoint = {
    ...paused.checkpoint,
    elapsedMs: 1_800_000,
    report: reportAtDeadline,
    stateHash: checkpointHash({
      phase: paused.checkpoint.phase,
      elapsedMs: 1_800_000,
      report: reportAtDeadline,
    }),
  };
  const fake = adapter();
  const solve = vi.spyOn(fake, "solve");
  const report = await runHarnessComparison({
    ...paused.options,
    adapter: fake,
    signal: undefined,
    onCheckpoint: () => undefined,
    recovery: { checkpoint, calls: paused.calls },
  });
  expect(report.diagnostic).toBe("HARNESS_EVALUATION_RUN_DEADLINE");
  expect(report.calls).toHaveLength(paused.calls.length);
  expect(solve).not.toHaveBeenCalled();
  const capped = await pauseAfterCommittedCell({ maxTotalModelCalls: 26 });
  const capReport = await runHarnessComparison({
    ...capped.options,
    signal: undefined,
    onCheckpoint: () => undefined,
    recovery: { checkpoint: capped.checkpoint, calls: capped.calls },
  });
  expect(capReport.diagnostic).toBe("HARNESS_EVALUATION_TOTAL_CALL_BUDGET");
  expect(capReport.calls).toHaveLength(26);
});

test.each(["throw", "async"])(
  "checkpoint sink %s fails with incomplete accounting before held-out",
  async (kind) => {
    const source = benchmark();
    const loadEvaluation = vi.fn(source.loadEvaluation);
    const report = await runHarnessComparison({
      benchmark: { ...source, loadEvaluation },
      adapter: adapter(),
      limits: { maxProposals: 0 },
      freezeId: "frozen",
      onAdmission: () => undefined,
      onCall: () => undefined,
      onCheckpoint:
        kind === "throw"
          ? () => {
              throw new Error("fsync");
            }
          : async () => undefined,
    });
    expect(report.diagnostic).toBe("HARNESS_EVALUATION_CHECKPOINT_PERSISTENCE_FAILED");
    expect(report.accountingComplete).toBe(false);
    expect(report.calls.every((call) => call.settled)).toBe(true);
    expect(report.totals).toMatchObject({ inputTokens: 240, outputTokens: 72, costUsd: null });
    expect(loadEvaluation).not.toHaveBeenCalled();
  },
);

test("completed checkpoint is inspectable without repeating selection, gate or held-out access", async () => {
  const source = benchmark();
  const loadEvaluation = vi.fn(source.loadEvaluation);
  const journal = new Map<number, ComparisonCall>();
  let completed: ComparisonCheckpoint | undefined;
  const options: ComparisonOptions = {
    benchmark: { ...source, loadEvaluation },
    adapter: adapter(),
    limits: { maxProposals: 0 },
    freezeId: "frozen",
    onAdmission: (row) => {
      journal.set(row.sequence, row);
    },
    onCall: (row) => {
      journal.set(row.sequence, row);
    },
    onCheckpoint: (checkpoint) => {
      if (checkpoint.phase === "completed") completed = structuredClone(checkpoint);
    },
  };
  const original = await runHarnessComparison(options);
  expect(original.status).toBe("completed");
  loadEvaluation.mockClear();
  const fake = adapter();
  const solve = vi.spyOn(fake, "solve");
  const report = await runHarnessComparison({
    ...options,
    adapter: fake,
    recovery: { checkpoint: completed!, calls: [...journal.values()] },
  });
  expect(report.calls).toHaveLength(original.calls.length);
  expect(solve).not.toHaveBeenCalled();
  expect(loadEvaluation).not.toHaveBeenCalled();
});

test("study confirmation runs only adaptive versus development-selected strongest fixed", async () => {
  const candidate: EvaluationWorkflow = { ...FIXED_WORKFLOW, evidence: "head" };
  const fake = adapter(
    (input, workflow) =>
      workflow.evidence === "head" ||
      (workflow.retrieval === "search-first" && input.id.endsWith("/0"))
        ? "good"
        : "bad",
    () => JSON.stringify(candidate),
  );
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: fake,
    study: { mode: "confirmation" },
    beforeEvaluation: () => true,
  });
  expect(report.study?.strongestFixed).toEqual(FIXED_WORKFLOW);
  expect(report.selected).toEqual(candidate);
  expect(
    report.cases.filter((row) => row.phase === "evaluation").map((row) => row.condition),
  ).toEqual(["fixed", "adaptive", "adaptive", "fixed"]);
  expect(report.summaries.baseline.count).toBe(0);
  expect(report.summaries["local-selector"].count).toBe(0);
  expect(report.pairedAdaptiveVsFixed.count).toBe(2);
});

test("explicit unequal development split keeps authentic ancestry feedback-only and denies overlap", async () => {
  const source = benchmark();
  const feedbackIds = source.development
    .filter((row) => row.repositoryId !== "config/b")
    .map((row) => row.id);
  const selectionIds = source.development
    .filter((row) => row.repositoryId === "config/b")
    .map((row) => row.id);
  const report = await runHarnessComparison({
    benchmark: source,
    adapter: adapter(),
    limits: { maxProposals: 0 },
    study: { mode: "development-only" },
    developmentSplit: { feedbackIds, selectionIds },
  });
  expect(report.developmentSplit.feedbackIds).toHaveLength(9);
  expect(report.developmentSplit.selectionIds).toHaveLength(3);
  const invalid = await runHarnessComparison({
    benchmark: source,
    adapter: adapter(),
    developmentSplit: {
      feedbackIds: [source.development[0]!.id],
      selectionIds: source.development.slice(1).map((row) => row.id),
    },
  });
  expect(invalid.diagnostic).toBe("HARNESS_EVALUATION_INVALID_DEVELOPMENT_SPLIT");
  expect(invalid.calls).toHaveLength(0);
});

test("proposals see feedback repositories only; selection scores choose and lock before held-out opens", async () => {
  const source = benchmark();
  const requests: RevisionRequest[] = [];
  const first: EvaluationWorkflow = {
    ...UNCHANGED_WORKFLOW,
    evidence: "head",
    bytesPerSource: 1024,
  };
  const second: EvaluationWorkflow = { ...first, evidence: "head-tail" };
  const fake = adapter(
    (input, workflow) => {
      if (workflow.evidence === "head-tail" && workflow.retrieval === "agent") return "good";
      return workflow.evidence === "head" && input.repositoryId.endsWith("/a") ? "good" : "bad";
    },
    (request) => {
      requests.push(request);
      return JSON.stringify(request.round === 1 ? first : second);
    },
  );
  let locked = false;
  const report = await runHarnessComparison({
    benchmark: {
      ...source,
      loadEvaluation: () => {
        expect(locked).toBe(true);
        expect(requests).toHaveLength(2);
        return source.loadEvaluation();
      },
    },
    adapter: fake,
    onSelectionLocked: (profile) => {
      locked = true;
      expect(Object.isFrozen(profile)).toBe(true);
    },
  });
  expect(report.status).toBe("completed");
  expect(report.developmentSplit.feedbackIds).toHaveLength(6);
  expect(report.developmentSplit.selectionIds).toHaveLength(6);
  expect(report.developmentSplit.feedbackRepositories).toEqual(["auth/a", "config/a"]);
  for (const request of requests) {
    expect(request.feedback.map((row) => row.task.id)).toEqual(report.developmentSplit.feedbackIds);
    expect(request.feedback.every((row) => row.task.repositoryId.endsWith("/a"))).toBe(true);
  }
  expect(requests[1]!.current).toEqual(first);
  expect(requests[1]!.feedback.every((row) => row.grade.score === 1)).toBe(true);
  expect(report.revisions.map((row) => row.result)).toEqual(["no-improvement", "selected"]);
  expect(report.selected).toEqual(second);
  expect(report.pairedAdaptiveVsFixed).toMatchObject({ count: 2, clusterCount: 2, wins: 2 });
  expect(report.summaries.adaptive.correct).toBe(2);
  expect(report.totals.modelCalls).toBe(report.calls.length);
  expect(report.totals.costUsd).toBeNull();
  expect(report.selectionOverhead.modelCalls).toBeGreaterThan(0);
  expect(report.claims.automaticProductionPromotion).toBe(false);
  expect(report.identity).toEqual(identity);
});

test.each(["invalid", JSON.stringify(FIXED_WORKFLOW)])(
  "invalid/no-improvement proposal retains baseline: %s",
  async (text) => {
    const report = await runHarnessComparison({
      benchmark: benchmark(),
      adapter: adapter(
        () => "bad",
        () => text,
      ),
      limits: { maxProposals: 1 },
    });
    expect(report.status).toBe("completed");
    expect(report.selected).toEqual(UNCHANGED_WORKFLOW);
    expect(report.revisions[0]!.result).toBe(text === "invalid" ? "invalid" : "no-improvement");
  },
);

test("fixed profile can win selection without changing the pinned fixed comparison condition", async () => {
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: adapter((_input, workflow) =>
      workflow.retrieval === "search-first" ? "good" : "bad",
    ),
    limits: { maxProposals: 0 },
  });
  expect(report.selected).toEqual(FIXED_WORKFLOW);
  expect(report.summaries.fixed.correct).toBe(2);
  expect(report.calls.filter((row) => row.callKind === "proposal")).toHaveLength(0);
});

test("pre-dispatch global cap stops work and preserves partial unknown usage", async () => {
  const fake = adapter();
  const solve = vi.spyOn(fake, "solve");
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: fake,
    limits: { maxTotalModelCalls: 1 },
  });
  expect(report.status).toBe("budget-exceeded");
  expect(report.calls).toHaveLength(1);
  expect(report.totals.costUsd).toBeNull();
  expect(solve).toHaveBeenCalledTimes(2); // second attempt denied before its completion admission
  expect(report.evaluationOpened).toBe(false);
});

test("per-task cap denies the extra dispatch before its effect", async () => {
  let dispatched = 0;
  let first = true;
  const fake = adapter();
  const ordinary = fake.solve;
  fake.solve = async (input, workflow, requestSignal, limits, budget) => {
    if (first) {
      first = false;
      for (let index = 0; index < 7; index++) {
        record(budget);
        dispatched++;
      }
    }
    return ordinary(input, workflow, requestSignal, limits, budget);
  };
  const report = await runHarnessComparison({ benchmark: benchmark(), adapter: fake });
  expect(dispatched).toBe(6);
  expect(report.calls.length).toBeGreaterThan(6);
  expect(report.cases[0]!.execution.outcome).toBe("budget-exceeded");
  expect(report.cases[0]!.grade.score).toBe(0);
  expect(report.status).toBe("completed");
  expect(report.cases.filter((row) => row.phase === "evaluation")).toHaveLength(8);
});

test("cancel bounds an unresponsive selection commit without opening held-out or dispatching later work", async () => {
  const controller = new AbortController();
  const source = benchmark();
  const loadEvaluation = vi.fn(source.loadEvaluation);
  const onSelectionLocked = vi.fn(() => new Promise<void>(() => undefined));
  const pending = runHarnessComparison({
    benchmark: { ...source, loadEvaluation },
    adapter: adapter(),
    signal: controller.signal,
    limits: { maxProposals: 0 },
    onSelectionLocked,
  });
  await vi.waitFor(() => expect(onSelectionLocked).toHaveBeenCalledTimes(1));
  controller.abort();
  const report = await pending;
  expect(report.status).toBe("canceled");
  expect(report.evaluationOpened).toBe(false);
  expect(loadEvaluation).not.toHaveBeenCalled();
  expect(report.calls).toHaveLength(24);
  expect(report.selectionOverhead.elapsedMs).toBeGreaterThan(0);
});

test("one task deadline is recorded as a budget failure while other paired conditions continue", async () => {
  const fake = adapter();
  const ordinary = fake.solve;
  let first = true;
  fake.solve = async (input, workflow, requestSignal, limits, budget) => {
    if (first) {
      first = false;
      budget.admit("solver");
      return new Promise<SolverExecution>(() => undefined);
    }
    return ordinary(input, workflow, requestSignal, limits, budget);
  };
  const report = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: fake,
    limits: { maxTaskMs: 5, maxRunMs: 1000, maxProposals: 0 },
  });
  expect(report.status).toBe("completed");
  expect(report.cases[0]!.execution.outcome).toBe("budget-exceeded");
  expect(report.cases[0]!.execution.diagnostic).toBe("HARNESS_EVALUATION_TASK_DEADLINE");
  expect(report.cases.filter((row) => row.phase === "evaluation")).toHaveLength(8);
});

test("provider-wide rejection stops after its first failed call and leaves held-out unopened", async () => {
  const fake = adapter();
  fake.solve = async (_task, _workflow, _signal, _limits, budget) => {
    budget.admit("solver").complete({
      outcome: "failed",
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      elapsedMs: 3,
    });
    throw new Error("HARNESS_EVALUATION_PROVIDER_BLOCKED");
  };
  const report = await runHarnessComparison({ benchmark: benchmark(), adapter: fake });
  expect(report.diagnostic).toBe("HARNESS_EVALUATION_PROVIDER_BLOCKED");
  expect(report.calls).toHaveLength(1);
  expect(report.cases).toHaveLength(1);
  expect(report.evaluationOpened).toBe(false);
  expect(report.totals.inputTokens).toBeNull();
});

test("missing accounting cannot be mistaken for free execution", async () => {
  const fake = adapter();
  fake.solve = async () => ({ answer: "good", trace: [], usage, outcome: "completed" });
  const report = await runHarnessComparison({ benchmark: benchmark(), adapter: fake });
  expect(report.diagnostic).toBe("HARNESS_EVALUATION_ACCOUNTING_MISMATCH");
  expect(report.accountingComplete).toBe(false);
  expect(report.totals.costUsd).toBeNull();
  expect(report.totals.inputTokens).toBeNull();
  expect(report.selectionLocked).toBe(false);
});

test("cancel and deadline prevent later cases even when an adapter never resolves", async () => {
  const fake = adapter();
  fake.solve = async (_task, _workflow, _signal, _limits, budget) => {
    budget.admit("solver");
    return new Promise<SolverExecution>(() => undefined);
  };
  const controller = new AbortController();
  const pending = runHarnessComparison({
    benchmark: benchmark(),
    adapter: fake,
    signal: controller.signal,
  });
  controller.abort();
  const canceled = await pending;
  expect(canceled.status).toBe("canceled");
  expect(canceled.calls).toHaveLength(1);
  const deadline = await runHarnessComparison({
    benchmark: benchmark(),
    adapter: fake,
    limits: { maxTaskMs: 5, maxRunMs: 10 },
  });
  expect(deadline.status).toBe("budget-exceeded");
  expect(deadline.evaluationOpened).toBe(false);
});

test("identity change cannot dispatch a comparison using another provider or model", async () => {
  const fake = adapter();
  fake.solve = async (_task, _workflow, _signal, _limits, budget) => {
    record(budget);
    Object.defineProperty(fake, "identity", { value: { ...identity, model: "other" } });
    return { answer: "good", trace: [], usage, outcome: "completed" };
  };
  const report = await runHarnessComparison({ benchmark: benchmark(), adapter: fake });
  expect(report.diagnostic).toBe("HARNESS_EVALUATION_IDENTITY_CHANGED");
  expect(report.calls).toHaveLength(1);
});

test("repository overlap is denied before evaluation calls", async () => {
  const source = benchmark();
  const report = await runHarnessComparison({
    benchmark: { ...source, loadEvaluation: () => [source.development[0]!] },
    adapter: adapter(),
    limits: { maxProposals: 0 },
  });
  expect(report.diagnostic).toBe("HARNESS_EVALUATION_SPLIT_OVERLAP");
  expect(report.calls.every((row) => row.phase !== "evaluation")).toBe(true);
});

test("four-task order balances fixed/adaptive precedence and every condition position", async () => {
  const source = benchmark();
  const held = Array.from({ length: 4 }, (_, index) =>
    task(`held/${index}`, `held/repo${index}`, "unseen"),
  );
  const report = await runHarnessComparison({
    benchmark: { ...source, loadEvaluation: () => held },
    adapter: adapter(),
    limits: { maxProposals: 0 },
  });
  const orders = held.map((input) =>
    report.cases
      .filter((row) => row.phase === "evaluation" && row.taskId === input.id)
      .map((row) => row.condition),
  );
  expect(orders.filter((order) => order.indexOf("fixed") < order.indexOf("adaptive"))).toHaveLength(
    2,
  );
  for (const condition of ["baseline", "fixed", "adaptive", "local-selector"] as const)
    expect(new Set(orders.map((order) => order.indexOf(condition))).size).toBe(4);
});

function referenceAuth(input: BenchmarkTask): string {
  if (input.family !== "authorization-revocation") return "{}";
  const file = (path: string) => input.files.find((entry) => entry.path === path)!.content;
  const cite = (path: string, startLine: number, count: number) => ({
    path,
    startLine,
    endLine: startLine + count - 1,
    quote: file(path)
      .split("\n")
      .slice(startLine - 1, startLine + count - 1)
      .join("\n"),
  });
  const name = /(?:trace|follow) ([a-z0-9_]+)\(\)/i.exec(input.question)?.[1];
  const start = file("src/scenarios.ts")
    .split("\n")
    .findIndex((line) => line.includes(`function ${name}()`));
  const wrongScope = input.id.endsWith("scope-before-load");
  const code = (
    wrongScope
      ? /if \(grant.scope[^\n]+new Error\("([^"]+)"\)/
      : /if \(!grant.active[^\n]+new Error\("([^"]+)"\)/
  ).exec(file("src/authority.ts"))?.[1];
  const values = { result_code: code, writes: 0, loader_calls: wrongScope ? 0 : 1 };
  const citations = [
    cite("src/scenarios.ts", start + 1, 4),
    cite("src/authority.ts", 1, 5),
    cite("src/publish.ts", 1, 10),
    cite("src/scenarios.ts", 3, 7),
  ];
  return JSON.stringify({
    claims: Object.entries(values).map(([key, value]) => ({ key, value, citations })),
  });
}

test("real repository benchmark oracle grades original task identities inside the runner", async () => {
  const source = createRepositoryBenchmark();
  const report = await runHarnessComparison({
    benchmark: source,
    adapter: adapter(referenceAuth),
    limits: { maxProposals: 0 },
  });
  expect(report.status).toBe("completed");
  expect(report.cases.some((row) => row.grade.score === 1)).toBe(true);
  expect(report.cases.some((row) => row.grade.reasons.includes("unknown-task"))).toBe(false);
  expect(report.developmentSplit.feedbackIds).toHaveLength(6);
  expect(report.developmentSplit.selectionIds).toHaveLength(6);
});

test("CLI uses only injected ports, persists partial reports, and rejects unknown arguments", async () => {
  const writeReport = vi.fn();
  const exit = await runEvaluationCli(["--max-total-calls", "1"], {
    benchmark: benchmark(),
    adapter: adapter(),
    writeReport,
  });
  expect(exit).toBe(1);
  expect(writeReport).toHaveBeenCalledTimes(1);
  await expect(
    runEvaluationCli(["--provider", "paid-fallback"], {
      benchmark: benchmark(),
      adapter: adapter(),
      writeReport,
    }),
  ).rejects.toThrow("HARNESS_EVALUATION_INVALID_ARGUMENTS");
});

test("CLI routes local control to its explicit own-evidence solver and awaits durable selection", async () => {
  const fake = adapter();
  const localSolve = vi.fn(fake.solveLocal);
  let committed = false;
  const source = benchmark();
  const loadEvaluation = () => {
    expect(committed).toBe(true);
    return source.loadEvaluation();
  };
  const exit = await runEvaluationCli(["--max-proposals", "0"], {
    benchmark: { ...source, loadEvaluation },
    adapter: fake,
    localSolve,
    writeReport: () => undefined,
    onSelectionLocked: async () => {
      await Promise.resolve();
      committed = true;
    },
  });
  expect(exit).toBe(0);
  expect(localSolve).toHaveBeenCalledTimes(2);
});

test("successor omits unused local development but retains all family/repository-interleaved held-out controls", async () => {
  const source = benchmark();
  const held: BenchmarkTask[] = [];
  for (const family of ["auth", "config", "queue"]) {
    for (let repository = 0; repository < 5; repository++) {
      for (let question = 0; question < 4; question++)
        held.push(
          task(`held/${family}/${repository}/${question}`, `held/${family}/${repository}`, family),
        );
    }
  }
  const fake = adapter();
  const localSolve = vi.fn(fake.solveLocal);
  const report = await runHarnessComparison({
    benchmark: { ...source, loadEvaluation: () => held },
    adapter: fake,
    localSolve,
    limits: { maxProposals: 0 },
  });
  expect(report.diagnostic).toBeNull();
  const evaluation = report.cases.filter((row) => row.phase === "evaluation");
  expect(
    report.cases.filter((row) => row.phase === "development" && row.condition === "local-selector"),
  ).toHaveLength(0);
  expect(evaluation).toHaveLength(240);
  expect(localSolve).toHaveBeenCalledTimes(60);
  const uniqueOrder = evaluation.filter((_, index) => index % 4 === 0);
  expect(uniqueOrder.slice(0, 3).map((row) => row.family)).toEqual(["auth", "config", "queue"]);
  expect(new Set(uniqueOrder.slice(0, 15).map((row) => row.repositoryId)).size).toBe(15);
  expect(new Set(report.schedule.evaluationTaskIds)).toEqual(
    new Set(held.map((input) => input.id)),
  );
  expect(report.schedule).toMatchObject({
    developmentLocal: false,
    evaluationOrder: "family-repository-round-robin-v1",
  });
});

test("bounded independent progress survives an adapter exception and denied paths never enter it", async () => {
  const fake = adapter();
  fake.solve = async (_input, _workflow, _signal, _limits, budget) => {
    const progress = budget as EvaluationTraceBudget;
    for (let index = 0; index < 30; index++)
      progress.recordTrace?.(JSON.stringify({ kind: "tool", outcome: "failed", index }));
    record(budget);
    throw new Error("HARNESS_EVALUATION_PROVIDER_BLOCKED");
  };
  const report = await runHarnessComparison({ benchmark: benchmark(), adapter: fake });
  const trace = report.cases[0]!.execution.trace;
  expect(trace).toHaveLength(16);
  expect(trace.at(-1)).toContain('"index":29');
  expect(report.calls).toHaveLength(1);
  expect(Buffer.byteLength(trace.join("\n"))).toBeLessThanOrEqual(24_576);
});
