import { z } from "zod";

/** Earned provider credits, distinct from automatic quota renewal or paid top-ups. */
export const UsageResetAvailabilitySchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    availableCount: z.number().int().nonnegative(),
    expiresAt: z.string().datetime().nullable(),
  }),
  z.object({
    status: z.literal("unavailable"),
    reason: z.enum([
      "unsupported",
      "account_changed",
      "account_unverified",
      "token_only",
      "provider_unavailable",
    ]),
  }),
]);
export type UsageResetAvailability = z.infer<typeof UsageResetAvailabilitySchema>;
export const UsageResetOutcomeSchema = z.enum([
  "reset",
  "alreadyRedeemed",
  "nothingToReset",
  "noCredit",
]);
export type UsageResetOutcome = z.infer<typeof UsageResetOutcomeSchema>;

export const UsageResetReadRequestSchema = z.object({
  type: z.literal("usage.reset.read.request"),
  requestId: z.string(),
  reportId: z.string().min(1).max(256),
});
export const UsageResetConsumeRequestSchema = z.object({
  type: z.literal("usage.reset.consume.request"),
  requestId: z.string(),
  reportId: z.string().min(1).max(256),
  idempotencyKey: z.string().uuid(),
});
export const UsageResetReadResponseSchema = z.object({
  type: z.literal("usage.reset.read.response"),
  payload: z.object({ requestId: z.string(), availability: UsageResetAvailabilitySchema }),
});
export const UsageResetConsumeResponseSchema = z.object({
  type: z.literal("usage.reset.consume.response"),
  payload: z.object({ requestId: z.string(), outcome: UsageResetOutcomeSchema }),
});
