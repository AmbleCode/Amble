import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { createEvaluationJournal, readEvaluationRecovery } from "./journal.js";
import { runHarnessComparison } from "./runner.js";
import { restoreCheckpoint } from "./recovery.js";
import { createManagedEvaluationAdapter } from "./managed-adapter.js";
import type { BenchmarkTask, EvaluationAdapter, RepositoryBenchmark } from "./types.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

test("real runner commits admissions before the port, checkpoints and resumes without replay", async () => {
  const directory = createTempDirSync("amble-journal-integration-", { cleanup: "manual" });
  const freezeId = "d".repeat(64);
  const tasks: BenchmarkTask[] = ["auth/a", "auth/b", "config/a", "config/b"].map((id) => ({
    id,
    repositoryId: id,
    family: id.split("/")[0]!,
    question: "Lifecycle fixture",
    answerSchema: {},
    files: [{ path: "a.ts", content: id }],
    snapshotHash: id,
  }));
  const supplier = vi.fn(() => []);
  const benchmark: RepositoryBenchmark = {
    id: "journal-lifecycle",
    revision: "1",
    development: tasks,
    loadEvaluation: supplier,
    // This integration tests storage/lifecycle only, not the separately qualified grader.
    grade: () => ({ score: 1, answerCorrect: true, evidenceCorrect: true, reasons: [] }),
  };
  let file = join(directory, "first.jsonl");
  let journal = createEvaluationJournal(file, freezeId);
  const solve = vi.fn<EvaluationAdapter["solve"]>(
    async (_task, _workflow, _signal, _limits, budget) => {
      const admitted = budget.admit("solver");
      const rows = readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      expect(rows.at(-1)).toMatchObject({ kind: "admission", payload: { settled: false } });
      admitted.complete({
        outcome: "completed",
        inputTokens: 1,
        outputTokens: 1,
        costUsd: null,
        elapsedMs: 1,
      });
      return {
        answer: "{}",
        trace: [],
        outcome: "completed",
        usage: { modelCalls: 1, inputTokens: 1, outputTokens: 1, costUsd: null, elapsedMs: 1 },
      };
    },
  );
  const adapter: EvaluationAdapter = {
    identity: { provider: "fixture", model: "fixed", measurement: "simulated", pricing: "unknown" },
    solve,
    propose: vi.fn(),
  };
  const options = {
    benchmark,
    adapter,
    freezeId,
    study: { mode: "development-only" as const },
    limits: { maxProposals: 0 },
    onAdmission: (call: Parameters<typeof journal.recordAdmission>[0]) =>
      journal.recordAdmission(call),
    onCall: (call: Parameters<typeof journal.recordSettlement>[0]) =>
      journal.recordSettlement(call),
    onCheckpoint: (checkpoint: Parameters<typeof journal.checkpoint>[0]) =>
      journal.checkpoint(checkpoint),
  };
  try {
    const first = await runHarnessComparison(options);
    expect(first.status).toBe("completed");
    expect(first.evaluationOpened).toBe(false);
    journal.close();
    const recovery = readEvaluationRecovery(file, freezeId);
    expect(restoreCheckpoint(recovery.checkpoint.freezeHash, recovery).report.calls).toEqual(
      first.calls,
    );
    const dispatches = solve.mock.calls.length;
    file = join(directory, "second.jsonl");
    journal = createEvaluationJournal(file, freezeId, { recovery });
    const resumed = await runHarnessComparison({ ...options, recovery });
    expect(resumed.status).toBe("completed");
    expect(solve.mock.calls.length).toBe(dispatches);
    expect(supplier).not.toHaveBeenCalled();
    expect(resumed.totals.modelCalls).toBe(first.totals.modelCalls);
  } finally {
    journal.close();
    removeTempDirSync(directory);
  }
});

test("a real managed session cannot dispatch completion when admission fsync fails", async () => {
  const directory = createTempDirSync("amble-managed-journal-denial-", { cleanup: "manual" });
  let flushes = 0;
  const journal = createEvaluationJournal(join(directory, "calls.jsonl"), "e".repeat(64), {
    sync: () => {
      if (++flushes === 2) throw new Error("disk flush failure");
    },
  });
  const complete = vi.fn();
  const adapter = createManagedEvaluationAdapter({
    identity: { provider: "fixture", model: "fixed", measurement: "simulated", pricing: "unknown" },
    complete,
  });
  const tasks: BenchmarkTask[] = ["a", "b"].map((id) => ({
    id,
    repositoryId: id,
    family: "lifecycle",
    question: "Identify a function",
    answerSchema: {},
    files: [{ path: "a.ts", content: `export const ${id} = 1;` }],
    snapshotHash: id,
  }));
  const benchmark: RepositoryBenchmark = {
    id: "managed-journal-denial",
    revision: "1",
    development: tasks,
    loadEvaluation: vi.fn(() => []),
    grade: () => ({
      score: 0,
      answerCorrect: false,
      evidenceCorrect: false,
      reasons: ["invalid-answer"],
    }),
  };
  try {
    const report = await runHarnessComparison({
      benchmark,
      adapter,
      limits: { maxProposals: 0 },
      onAdmission: (call) => journal.recordAdmission(call),
      onCall: (call) => journal.recordSettlement(call),
    });
    expect(report.status).toBe("failed");
    expect(report.diagnostic).toBe("HARNESS_EVALUATION_ADMISSION_PERSISTENCE_FAILED");
    expect(complete).not.toHaveBeenCalled();
    expect(report.accountingComplete).toBe(false);
  } finally {
    journal.close();
    removeTempDirSync(directory);
  }
});
