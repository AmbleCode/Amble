import { z } from "zod";

const id = z.string().min(1).max(200);
const number = z.number().finite().nonnegative();
export const SkillVersionSchema = z.strictObject({
  id,
  version: id,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
});
export const SkillObservationSchema = z
  .strictObject({
    runId: id,
    runRevision: id,
    sourceRevision: id,
    taskCategory: id,
    provider: id,
    model: id,
    selected: z.boolean(),
    loaded: z.boolean(),
    observedUse: z.boolean(),
    verification: z
      .array(
        z.strictObject({
          receiptId: id,
          status: z.enum(["passed", "failed", "unavailable", "stale"]),
          sourceRevision: id,
        }),
      )
      .max(40),
    corrections: z.number().int().min(0).max(10000).nullable(),
    usage: z.strictObject({
      inputTokens: number.nullable(),
      outputTokens: number.nullable(),
      costUsd: number.nullable(),
      elapsedMs: number.nullable(),
      coverage: z.enum(["complete", "partial", "unavailable"]),
    }),
  })
  .refine((value) => (!value.observedUse || value.loaded) && (!value.loaded || value.selected));
const outcome = z.strictObject({
  id,
  projectId: id,
  skill: SkillVersionSchema,
  observation: SkillObservationSchema,
  recordedAt: z.string().datetime(),
});
export const SkillEvaluationProfileSchema = z.strictObject({
  version: z.literal(1),
  retrieval: z.enum(["agent", "search-first"]),
  evidence: z.enum(["none", "head", "head-tail"]),
  bytesPerSource: z.union([z.literal(1024), z.literal(2048), z.literal(4096)]),
  verification: z.enum(["none", "citations"]),
});
export const SkillComparisonPreviewSchema = z.strictObject({
  type: z.literal("comparison-preview"),
  previewId: z.string().regex(/^[a-f0-9]{64}$/),
  baseline: SkillVersionSchema,
  candidate: SkillVersionSchema,
  profiles: z.strictObject({
    baseline: SkillEvaluationProfileSchema,
    candidate: SkillEvaluationProfileSchema,
    baselineDigest: z.string().regex(/^[a-f0-9]{64}$/),
    candidateDigest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  source: z.strictObject({
    agentId: id,
    provider: id,
    model: z.string().min(1).max(512),
    thinkingOptionId: id.nullable(),
    revision: id,
  }),
  benchmark: z.strictObject({ id, revision: id }),
  limits: z.strictObject({
    maxTotalModelCalls: number,
    maxModelCallsPerTask: number,
    maxProposals: z.literal(0),
    maxTaskMs: number,
    maxRunMs: number,
    maxCostUsd: number.nullable(),
  }),
  experimentConsent: z.literal(true),
  staticPreview: z.literal(true),
  executionStarted: z.literal(false),
});
export type SkillComparisonPreview = z.infer<typeof SkillComparisonPreviewSchema>;
export const SkillEffectivenessInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("record"), runId: id, skill: SkillVersionSchema }),
  z.strictObject({
    action: z.literal("previewComparison"),
    baseline: SkillVersionSchema,
    candidate: SkillVersionSchema,
    evaluationAgentId: id,
  }),
  z.strictObject({
    action: z.literal("compare"),
    baseline: SkillVersionSchema,
    candidate: SkillVersionSchema,
    evaluationAgentId: id,
    expectedPreviewId: z.string().regex(/^[a-f0-9]{64}$/),
  }),
]);
/** Projection intentionally omits private task cases, prompts and grader details. */
const comparison = z.object({
  type: z.literal("comparison"),
  baseline: SkillVersionSchema,
  candidate: SkillVersionSchema,
  freezeId: id,
  reviewedPreview: SkillComparisonPreviewSchema,
  benchmark: z.object({ id, revision: id }),
  identity: z.object({
    provider: id,
    model: z.string().min(1).max(512),
    measurement: z.enum(["simulated", "live"]),
    pricing: z.enum(["free-only", "unknown"]),
  }),
  status: z.enum(["completed", "failed", "canceled", "budget-exceeded"]),
  accountingComplete: z.boolean(),
  selectionLocked: z.boolean(),
  evaluationOpened: z.boolean(),
  pairedHeldOutCases: z.number().int().nonnegative(),
  baselineSummary: z.object({
    count: z.number().int().nonnegative(),
    correct: z.number().int().nonnegative(),
  }),
  candidateSummary: z.object({
    count: z.number().int().nonnegative(),
    correct: z.number().int().nonnegative(),
  }),
  failures: z.number().int().nonnegative(),
  totalUsage: z.object({
    modelCalls: number,
    inputTokens: number.nullable(),
    outputTokens: number.nullable(),
    costUsd: number.nullable(),
    elapsedMs: number,
  }),
  automaticPublication: z.literal(false),
  provenQualityGain: z.literal(false),
  limits: z.object({
    maxTotalModelCalls: number,
    maxModelCallsPerTask: number,
    maxProposals: number,
    maxTaskMs: number,
    maxRunMs: number,
    maxCostUsd: number.nullable(),
  }),
});
export const SkillEffectivenessResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("outcomes"),
    outcomes: z
      .array(
        outcome.extend({
          freshness: z.enum(["current", "stale", "unavailable"]),
          withdrawn: z.boolean(),
        }),
      )
      .max(512),
  }),
  z.strictObject({ type: z.literal("recorded"), outcome }),
  SkillComparisonPreviewSchema,
  comparison,
]);
export type SkillEffectivenessInput = z.infer<typeof SkillEffectivenessInputSchema>;
export type SkillEffectivenessResult = z.infer<typeof SkillEffectivenessResultSchema>;
export const ProjectSkillEffectivenessRequestSchema = z.strictObject({
  type: z.literal("project.skill_effectiveness.request"),
  requestId: id,
  projectId: id,
  request: SkillEffectivenessInputSchema,
});
export type ProjectSkillEffectivenessRequest = z.infer<
  typeof ProjectSkillEffectivenessRequestSchema
>;
export const ProjectSkillEffectivenessResponseSchema = z.strictObject({
  type: z.literal("project.skill_effectiveness.response"),
  payload: z.strictObject({ requestId: id, projectId: id, result: SkillEffectivenessResultSchema }),
});
export type ProjectSkillEffectivenessResponse = z.infer<
  typeof ProjectSkillEffectivenessResponseSchema
>;
