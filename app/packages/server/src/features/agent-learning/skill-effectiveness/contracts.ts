import { z } from "zod";
import type { ComparisonReport } from "../../providers/harness-experiments/evaluation/index.js";
import {
  SkillVersionSchema,
  SkillObservationSchema,
  SkillEffectivenessInputSchema,
} from "@getpaseo/protocol/skill-effectiveness";
import type { SkillComparisonPreview } from "@getpaseo/protocol/skill-effectiveness";
export type { SkillComparisonPreview } from "@getpaseo/protocol/skill-effectiveness";
export { SkillVersionSchema, SkillObservationSchema };
export const SkillEffectivenessRequestSchema = SkillEffectivenessInputSchema;

const id = z.string().min(1).max(200);
export type SkillVersion = z.infer<typeof SkillVersionSchema>;
export type SkillObservation = z.infer<typeof SkillObservationSchema>;
export const SkillOutcomeSchema = z.strictObject({
  id,
  projectId: id,
  skill: SkillVersionSchema,
  observation: SkillObservationSchema,
  recordedAt: z.string().datetime(),
});
export type SkillOutcome = z.infer<typeof SkillOutcomeSchema>;
export const SkillEffectivenessStateSchema = z.strictObject({
  version: z.literal(1),
  revision: z.number().int().nonnegative(),
  outcomes: z.array(SkillOutcomeSchema).max(512),
});
export type SkillEffectivenessState = z.infer<typeof SkillEffectivenessStateSchema>;
export interface SkillEffectivenessAccess {
  projectId: string;
  /** Host-owned request lifetime; never accepted from wire input. */
  signal?: AbortSignal;
  /** Host-created authority. Pairing and matching repository remotes are insufficient. */
  authorize(): Promise<boolean>;
}
export interface SkillComparisonEvidence {
  baseline: SkillVersion;
  candidate: SkillVersion;
  /** Frozen evaluator input/environment identity, before held-out tasks are opened. */
  freezeId: string;
  candidateCondition: "fixed" | "adaptive" | "local-selector";
  report: ComparisonReport;
}
export interface SkillComparisonSelection {
  evaluationAgentId: string;
  expectedPreviewId: string;
}
export interface SkillEffectivenessPorts {
  load(projectId: string): Promise<unknown | null>;
  save(projectId: string, state: SkillEffectivenessState, expectedRevision: number): Promise<void>;
  readPublication(
    access: SkillEffectivenessAccess,
    version: SkillVersion,
  ): Promise<(SkillVersion & { withdrawn: boolean }) | null>;
  /** Exact existing owner mutation proof; absent proof cannot qualify a queued publication result. */
  capturePublicationCurrent?(
    access: SkillEffectivenessAccess,
    version: SkillVersion,
    withdrawn: boolean,
  ): Promise<(() => boolean) | null>;
  /** Canonical run owner verifies this exact version's selected/loaded/observed-use evidence. */
  observeRun(
    access: SkillEffectivenessAccess,
    runId: string,
    version: SkillVersion,
  ): Promise<unknown | null>;
  /** Existing evaluator owns consent, safe tasks, held-out split, private grader and budget admission. */
  previewComparison?(
    access: SkillEffectivenessAccess,
    baseline: SkillVersion,
    candidate: SkillVersion,
    evaluationAgentId: string,
  ): Promise<SkillComparisonPreview>;
  assertPreviewCurrent?(
    access: SkillEffectivenessAccess,
    preview: SkillComparisonPreview,
  ): Promise<void>;
  compareVersions?(
    access: SkillEffectivenessAccess,
    baseline: SkillVersion,
    candidate: SkillVersion,
    selection?: SkillComparisonSelection,
  ): Promise<SkillComparisonEvidence>;
  now?(): number;
}
export interface SkillOutcomeView extends SkillOutcome {
  freshness: "current" | "stale" | "unavailable";
  withdrawn: boolean;
}
