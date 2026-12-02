import { z } from "zod";
import { RemoteModelFailureSchema } from "./remote-models.js";

const id = z.string().min(1).max(500);

export const ModelLendingGrantEntrySchema = z
  .object({ provider: id, model: id.optional() })
  .strict();
export const ModelLendingGrantSchema = z.array(ModelLendingGrantEntrySchema).max(64);
export const ModelLendingLimitsSchema = z
  .object({
    concurrent: z.number().int().min(1).max(8).optional(),
    perDay: z.number().int().min(1).max(100000).optional(),
  })
  .strict();
export const ModelLendingSettingsSchema = z
  .object({
    grant: ModelLendingGrantSchema,
    defaultLimits: ModelLendingLimitsSchema.optional(),
    limits: z.record(id, ModelLendingLimitsSchema),
  })
  .strict();
export type ModelLendingSettings = z.infer<typeof ModelLendingSettingsSchema>;

/** Host lending restrictions; no provider credentials or endpoint details. */
export const ModelLendingEligibilitySchema = z
  .object({
    provider: id,
    allowed: z.boolean(),
    reason: z.string().min(1).max(500),
  })
  .strict();
export type ModelLendingEligibility = z.infer<typeof ModelLendingEligibilitySchema>;

export const ModelLendingGetRequestSchema = z.object({
  type: z.literal("remote.models.lending.get.request"),
  requestId: id,
});
export const ModelLendingSetRequestSchema = ModelLendingSettingsSchema.extend({
  type: z.literal("remote.models.lending.set.request"),
  requestId: id,
});
const state = {
  grant: ModelLendingGrantSchema,
  defaultLimits: ModelLendingLimitsSchema.optional(),
  limits: z.record(id, ModelLendingLimitsSchema),
};
export const ModelLendingGetResponseSchema = z.object({
  type: z.literal("remote.models.lending.get.response"),
  payload: z.object({
    requestId: id,
    ...state,
    developers: z.array(z.object({ principalId: id, label: z.string() })),
    migratedGrant: z.boolean().optional(),
    // COMPAT(model-lending-eligibility): retain absence handling through 2027-04-04.
    eligibility: z.array(ModelLendingEligibilitySchema).max(256).optional(),
    // Saved key/provider names by provider ID. Kept out of the strict eligibility entries so a
    // released client that validates them strictly (v0.1.8) still accepts the reply.
    eligibilityLabels: z.record(id, z.string().min(1).max(500)).optional(),
  }),
});
export const ModelLendingSetResponseSchema = z.object({
  type: z.literal("remote.models.lending.set.response"),
  payload: z.object({ requestId: id, ...state }),
});

export const ModelLendingActiveEntrySchema = z.object({
  requestId: id,
  principalId: id,
  principalLabel: z.string(),
  provider: id,
  // Saved key/provider name resolved on the host; older peers may omit it.
  providerLabel: z.string().min(1).max(500).optional(),
  model: id,
  startedAt: z.string().datetime(),
});
export const ModelLendingHistoryEntrySchema = ModelLendingActiveEntrySchema.extend({
  endedAt: z.string().datetime(),
  outcome: z.union([z.literal("completed"), RemoteModelFailureSchema]),
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
});
export type ModelLendingActiveEntry = z.infer<typeof ModelLendingActiveEntrySchema>;
export type ModelLendingHistoryEntry = z.infer<typeof ModelLendingHistoryEntrySchema>;

export const ModelLendingActivityRequestSchema = z.object({
  type: z.literal("remote.models.lending.activity.request"),
  requestId: id,
  historyCursor: z.string().min(1).max(500).optional(),
  historyLimit: z.number().int().min(1).max(200).optional(),
});
export const ModelLendingActivityResponseSchema = z.object({
  type: z.literal("remote.models.lending.activity.response"),
  payload: z.object({
    requestId: id,
    active: z.array(ModelLendingActiveEntrySchema),
    history: z.array(ModelLendingHistoryEntrySchema),
    nextCursor: z.string().optional(),
  }),
});
export const ModelLendingStopRequestSchema = z.object({
  type: z.literal("remote.models.lending.stop.request"),
  requestId: id,
  principalId: id,
});
export const ModelLendingStopResponseSchema = z.object({
  type: z.literal("remote.models.lending.stop.response"),
  payload: z.object({ requestId: id, stopped: z.number().int().nonnegative() }),
});
