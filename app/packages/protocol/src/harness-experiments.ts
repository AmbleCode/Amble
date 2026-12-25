import { z } from "zod";
import { MANAGED_AI_PROVIDER_IDS } from "./amble-wire-names.js";

export const HARNESS_EXPERIMENT_VERSION = 1 as const;
export const HARNESS_EXPERIMENT_SELECTION_VERSION = 2 as const;
export const HarnessExperimentKindSchema = z.enum(["adaptive", "harness2"]);
export type HarnessExperimentKind = z.infer<typeof HarnessExperimentKindSchema>;
export const HarnessExperimentProjectIdSchema = z.string().min(1).max(256);
export const HarnessExperimentReportSchema = z
  .object({
    outcome: z.enum(["baseline", "candidate", "rejected", "canceled", "interrupted", "failed"]),
    proposals: z.number().int().min(0).max(8),
    evaluations: z.number().int().min(0).max(32),
    evidenceItems: z.number().int().min(0).max(128),
    elapsedMs: z.number().int().min(0).max(3_600_000),
  })
  .strict();
export type HarnessExperimentReport = z.infer<typeof HarnessExperimentReportSchema>;
export const HarnessExperimentSnapshotSchema = z
  .object({
    projectId: HarnessExperimentProjectIdSchema,
    enabled: z.boolean(),
    version: z.literal(HARNESS_EXPERIMENT_VERSION),
    supportedRuntimes: z.array(z.enum([...MANAGED_AI_PROVIDER_IDS, "remote-model"])).max(2),
    lastReport: HarnessExperimentReportSchema.nullable(),
  })
  .strict();
export type HarnessExperimentSnapshot = z.infer<typeof HarnessExperimentSnapshotSchema>;
/** Sent only in response to an explicit selectionVersion: 2 request. */
export const HarnessExperimentSelectionSnapshotSchema = HarnessExperimentSnapshotSchema.extend({
  version: z.literal(HARNESS_EXPERIMENT_SELECTION_VERSION),
  harness: HarnessExperimentKindSchema,
  projectHarness: HarnessExperimentKindSchema.nullable(),
  projectOccupied: z.boolean(),
}).strict();
export type HarnessExperimentSelectionSnapshot = z.infer<
  typeof HarnessExperimentSelectionSnapshotSchema
>;
export const HarnessExperimentResponseSnapshotSchema = z.union([
  HarnessExperimentSnapshotSchema,
  HarnessExperimentSelectionSnapshotSchema,
]);
export const HarnessExperimentSetInputSchema = z.object({ enabled: z.boolean() }).strict();
export type HarnessExperimentSetInput = z.infer<typeof HarnessExperimentSetInputSchema>;
export const HarnessExperimentSelectionSetInputSchema = z
  .object({ enabled: z.boolean(), harness: HarnessExperimentKindSchema })
  .strict();
export type HarnessExperimentSelectionSetInput = z.infer<
  typeof HarnessExperimentSelectionSetInputSchema
>;
export const HarnessExperimentGetRequestSchema = z
  .object({
    type: z.literal("harness_experiment_get_request"),
    requestId: z.string().min(1).max(128),
    projectId: HarnessExperimentProjectIdSchema,
    selectionVersion: z.literal(HARNESS_EXPERIMENT_SELECTION_VERSION).optional(),
  })
  .strict();
export const HarnessExperimentSetRequestSchema = z
  .object({
    type: z.literal("harness_experiment_set_request"),
    requestId: z.string().min(1).max(128),
    projectId: HarnessExperimentProjectIdSchema,
    enabled: z.boolean(),
    selectionVersion: z.literal(HARNESS_EXPERIMENT_SELECTION_VERSION).optional(),
    harness: HarnessExperimentKindSchema.optional(),
  })
  .strict()
  .refine((request) => !request.harness || request.selectionVersion === 2, {
    message: "Harness selection requires explicit protocol support",
  });
export const HarnessExperimentGetResponseSchema = z.object({
  type: z.literal("harness_experiment_get_response"),
  payload: z
    .object({ requestId: z.string(), snapshot: HarnessExperimentResponseSnapshotSchema })
    .strict(),
});
export const HarnessExperimentSetResponseSchema = z.object({
  type: z.literal("harness_experiment_set_response"),
  payload: z
    .object({ requestId: z.string(), snapshot: HarnessExperimentResponseSnapshotSchema })
    .strict(),
});
