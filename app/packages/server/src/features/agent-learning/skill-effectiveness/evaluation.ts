import { createHash } from "node:crypto";
import {
  runHarnessComparison,
  DEFAULT_EVALUATION_LIMITS,
  UNCHANGED_WORKFLOW,
  FIXED_WORKFLOW,
  type ComparisonOptions,
  type EvaluationAdapter,
  type EvaluationWorkflow,
} from "../../providers/harness-experiments/evaluation/index.js";
import type {
  SkillComparisonEvidence,
  SkillComparisonSelection,
  SkillEffectivenessAccess,
  SkillVersion,
} from "./contracts.js";

export interface SkillEvaluationAdmission {
  /** Exact reviewed, non-executable data profiles resolved from these immutable publications. */
  baseline: { skill: SkillVersion; profile: EvaluationWorkflow };
  candidate: { skill: SkillVersion; profile: EvaluationWorkflow };
  /** Existing evaluator owns source transport, safe fixtures, private oracle and admission sinks. */
  options: Omit<ComparisonOptions, "adapter" | "localSolve" | "recovery" | "freezeId">;
  adapter: EvaluationAdapter & { solveLocal?: EvaluationAdapter["solve"] };
  environmentRevision: string;
  start?(freezeId: string): void | Promise<void>;
  finalize?(): void | Promise<void>;
}
export interface SkillEvaluationPorts {
  /** Explicit existing evaluation consent/budget owner; unavailable profiles must be rejected. */
  admit(
    access: SkillEffectivenessAccess,
    baseline: SkillVersion,
    candidate: SkillVersion,
    selection?: SkillComparisonSelection,
  ): Promise<SkillEvaluationAdmission>;
  assertCurrent(
    access: SkillEffectivenessAccess,
    admission: SkillEvaluationAdmission,
  ): Promise<void>;
}
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const validProfile = (profile: EvaluationWorkflow) =>
  profile &&
  Object.keys(profile).sort().join(",") ===
    "bytesPerSource,evidence,retrieval,verification,version" &&
  profile.version === 1 &&
  [1024, 2048, 4096].includes(profile.bytesPerSource) &&
  ["agent", "search-first"].includes(profile.retrieval) &&
  ["none", "head", "head-tail"].includes(profile.evidence) &&
  ["none", "citations"].includes(profile.verification);

/** Two frozen reviewed data profiles through the existing held-out evaluator; never skill code. */
export function createSkillVersionEvaluator(ports: SkillEvaluationPorts) {
  return async (
    access: SkillEffectivenessAccess,
    baseline: SkillVersion,
    candidate: SkillVersion,
    selection?: SkillComparisonSelection,
  ): Promise<SkillComparisonEvidence> => {
    if (!(await access.authorize())) throw new Error("SKILL_EFFECTIVENESS_DENIED");
    const admission = await ports.admit(access, baseline, candidate, selection);
    try {
      if (
        !equal(admission.baseline.skill, baseline) ||
        !equal(admission.candidate.skill, candidate) ||
        !validProfile(admission.baseline.profile) ||
        !validProfile(admission.candidate.profile) ||
        !admission.environmentRevision ||
        !admission.options.onAdmission ||
        !admission.options.onCall ||
        !admission.options.onCheckpoint
      )
        throw new Error("SKILL_EFFECTIVENESS_COMPARISON_UNAVAILABLE");
      const limits = { ...DEFAULT_EVALUATION_LIMITS, ...admission.options.limits, maxProposals: 0 };
      const freezeId = createHash("sha256")
        .update(
          JSON.stringify([
            access.projectId,
            admission.baseline,
            admission.candidate,
            admission.environmentRevision,
            admission.adapter.identity,
            admission.options.benchmark.id,
            admission.options.benchmark.revision,
            limits,
          ]),
        )
        .digest("hex");
      const baselineProfile = Object.freeze(structuredClone(admission.baseline.profile));
      const candidateProfile = Object.freeze(structuredClone(admission.candidate.profile));
      const current = async () => {
        if (!(await access.authorize())) throw new Error("SKILL_EFFECTIVENESS_DENIED");
        await ports.assertCurrent(access, admission);
      };
      const adapter: EvaluationAdapter & { solveLocal?: EvaluationAdapter["solve"] } = {
        identity: admission.adapter.identity,
        solve: async (task, condition, signal, taskLimits, budget) => {
          await current();
          // The runner's condition labels stay unchanged; this frozen bridge chooses their exact publication profiles.
          const profile = equal(condition, FIXED_WORKFLOW) ? candidateProfile : baselineProfile;
          const result = await admission.adapter.solve(task, profile, signal, taskLimits, budget);
          await current();
          return result;
        },
        propose: async () => {
          throw new Error("SKILL_EFFECTIVENESS_FROZEN_COMPARISON");
        },
        ...(admission.adapter.solveLocal
          ? {
              solveLocal: async (...args: Parameters<EvaluationAdapter["solve"]>) => {
                await current();
                const result = await admission.adapter.solveLocal!(...args);
                await current();
                return result;
              },
            }
          : {}),
      };
      await current();
      await admission.start?.(freezeId);
      const report = await runHarnessComparison({
        ...admission.options,
        adapter,
        freezeId,
        limits,
        onSelectionLocked: async (profile) => {
          if (!equal(profile, UNCHANGED_WORKFLOW) && !equal(profile, FIXED_WORKFLOW))
            throw new Error("SKILL_EFFECTIVENESS_COMPARISON_CHANGED");
          await current();
          await admission.options.onSelectionLocked?.(profile);
        },
      });
      await current();
      return { baseline, candidate, freezeId, candidateCondition: "fixed", report };
    } finally {
      await admission.finalize?.();
    }
  };
}
