import { expect, test, vi } from "vitest";
import { createSkillVersionEvaluator, type SkillEvaluationAdmission } from "./evaluation.js";
import {
  FIXED_WORKFLOW,
  UNCHANGED_WORKFLOW,
  type BenchmarkTask,
  type EvaluationWorkflow,
} from "../../providers/harness-experiments/evaluation/index.js";
const baseline = { id: "skill-one", version: "1", digest: "a".repeat(64) };
const candidate = { id: "skill-one", version: "2", digest: "b".repeat(64) };
const task = (id: string, repositoryId: string): BenchmarkTask => ({
  id,
  repositoryId,
  family: "review",
  question: "Which fact is supported?",
  answerSchema: { type: "object" },
  snapshotHash: `${repositoryId}-snapshot`,
  files: [{ path: "fact.txt", content: "A fixed source fact." }],
});
function fixture() {
  const profiles: EvaluationWorkflow[] = [];
  const admissions: unknown[] = [];
  let locked = false;
  const admission: SkillEvaluationAdmission = {
    baseline: { skill: baseline, profile: { ...UNCHANGED_WORKFLOW, bytesPerSource: 1024 } },
    candidate: { skill: candidate, profile: { ...FIXED_WORKFLOW, bytesPerSource: 4096 } },
    environmentRevision: "environment-one",
    options: {
      benchmark: {
        id: "safe-fixtures",
        revision: "private-grader-v1",
        development: ["a", "b", "c", "d"].flatMap((repository) =>
          [0, 1, 2].map((i) => task(`dev-${repository}-${i}`, `dev-${repository}`)),
        ),
        loadEvaluation: () => {
          expect(locked).toBe(true);
          return [task("held-1", "held-one"), task("held-2", "held-two")];
        },
        grade: (_task, answer) => ({
          score: answer === "supported" ? 1 : 0,
          answerCorrect: answer === "supported",
          evidenceCorrect: answer === "supported",
          reasons: [],
        }),
      },
      repeats: 1,
      limits: { maxTotalModelCalls: 100, maxTaskMs: 1000, maxRunMs: 30_000 },
      onAdmission: (receipt) => {
        admissions.push(receipt);
      },
      onCall: () => undefined,
      onCheckpoint: () => undefined,
      onSelectionLocked: async () => {
        locked = true;
      },
    },
    adapter: {
      identity: {
        provider: "injected-source",
        model: "fixed-model",
        measurement: "simulated",
        pricing: "unknown",
      },
      solve: async (_task, profile, _signal, _limits, budget) => {
        profiles.push(profile);
        budget.admit("solver").complete({
          outcome: "completed",
          inputTokens: null,
          outputTokens: null,
          costUsd: null,
          elapsedMs: 1,
        });
        return {
          answer: profile.verification === "citations" ? "supported" : "unsupported",
          trace: [],
          usage: {
            modelCalls: 1,
            inputTokens: null,
            outputTokens: null,
            costUsd: null,
            elapsedMs: 1,
          },
          outcome: "completed",
        };
      },
      // The existing control selects evidence locally, then still admits a simulated completion.
      solveLocal: async (_task, _profile, _signal, _limits, budget) => {
        budget.admit("solver").complete({
          outcome: "completed",
          inputTokens: null,
          outputTokens: null,
          costUsd: null,
          elapsedMs: 1,
        });
        return {
          answer: "supported",
          trace: [],
          usage: {
            modelCalls: 1,
            inputTokens: null,
            outputTokens: null,
            costUsd: null,
            elapsedMs: 1,
          },
          outcome: "completed",
        };
      },
      propose: async () => {
        throw new Error("unexpected proposal");
      },
    },
  };
  return { admission, profiles, admissions };
}
test("exact skill versions use existing held-out grading, frozen profiles and admission accounting", async () => {
  const f = fixture();
  const compare = createSkillVersionEvaluator({
    admit: async () => f.admission,
    assertCurrent: async () => undefined,
  });
  const evidence = await compare(
    { projectId: "project", authorize: async () => true },
    baseline,
    candidate,
  );
  expect(evidence.baseline).toEqual(baseline);
  expect(evidence.candidate).toEqual(candidate);
  expect(evidence.report.selectionLocked).toBe(true);
  expect(evidence.report.status, evidence.report.diagnostic ?? "completed comparison").toBe(
    "completed",
  );
  expect(evidence.report.evaluationOpened).toBe(true);
  expect(
    evidence.report.cases.filter((row) => row.phase === "evaluation" && row.condition === "fixed"),
  ).toHaveLength(2);
  expect(
    evidence.report.cases.filter(
      (row) => row.phase === "evaluation" && row.condition === "local-selector",
    ),
  ).toHaveLength(2);
  const localCalls = evidence.report.calls.filter(
    (row) => row.phase === "evaluation" && row.condition === "local-selector",
  );
  expect(localCalls).toHaveLength(2);
  expect(
    localCalls.every(
      (row) => row.settled && row.outcome === "completed" && row.callKind === "solver",
    ),
  ).toBe(true);
  expect(f.profiles.some((row) => row.bytesPerSource === 1024 && row.verification === "none")).toBe(
    true,
  );
  expect(
    f.profiles.some((row) => row.bytesPerSource === 4096 && row.verification === "citations"),
  ).toBe(true);
  expect(f.admissions.length).toBeGreaterThan(0);
  expect(evidence.report.totals.costUsd).toBeNull();
  expect(evidence.report.claims.automaticProductionPromotion).toBe(false);
  expect(evidence.report.claims.provenQualityGain).toBe(false);
});
test("missing durable admission, changed publication and denied project cannot start evaluation", async () => {
  const f = fixture();
  const admit = vi.fn(async () => f.admission);
  const compare = createSkillVersionEvaluator({ admit, assertCurrent: async () => undefined });
  await expect(
    compare({ projectId: "project", authorize: async () => false }, baseline, candidate),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_DENIED");
  expect(admit).not.toHaveBeenCalled();
  f.admission.options = { ...f.admission.options, onAdmission: undefined };
  await expect(
    compare({ projectId: "project", authorize: async () => true }, baseline, candidate),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_COMPARISON_UNAVAILABLE");
  expect(f.profiles).toHaveLength(0);
});

test("admitted lifecycle is finalized when frozen input validation or current authority fails", async () => {
  const f = fixture();
  const finalize = vi.fn(async () => undefined);
  f.admission.finalize = finalize;
  f.admission.start = vi.fn(async () => undefined);
  const compare = createSkillVersionEvaluator({
    admit: async () => f.admission,
    assertCurrent: async () => {
      throw new Error("SKILL_EFFECTIVENESS_DENIED");
    },
  });
  await expect(
    compare({ projectId: "project", authorize: async () => true }, baseline, candidate),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_DENIED");
  expect(f.admission.start).not.toHaveBeenCalled();
  expect(finalize).toHaveBeenCalledOnce();
  expect(f.admissions).toHaveLength(0);
});
