import { z } from "zod";

const policyVersion = z.string().regex(/^[A-Za-z0-9._-]{1,80}$/);
const dayCount = z.number().int().min(0).max(36500);
export const AccountDeletionPolicySchema = z
  .object({
    version: policyVersion,
    stripeDisposition: z.enum(["cancel-now", "cancel-renewal"]),
    replayDenial: z.literal("permanent-source-digest"),
    billingDays: dayCount,
    replayDays: dayCount,
    receiptDays: dayCount.min(1),
    backupNotice: z
      .string()
      .min(1)
      .max(1000)
      .refine((value) => [...value].every((character) => character.charCodeAt(0) >= 32)),
  })
  .strict();

/** Renderer requests cannot carry an account identity or a receipt capability. */
export const AccountDeletionRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare") }).strict(),
  z.object({ action: z.literal("request"), confirm: z.literal(true), policyVersion }).strict(),
  z.object({ action: z.literal("status") }).strict(),
]);

export const AccountDeletionResultSchema = z.discriminatedUnion("phase", [
  z
    .object({
      phase: z.literal("review"),
      policy: AccountDeletionPolicySchema,
      hostCount: z.number().int().min(0).max(1_000_000),
      stripeSubscriptions: z.number().int().min(0).max(10_000),
      externalStores: z
        .array(z.enum(["apple", "google"]))
        .max(2)
        .refine((value) => new Set(value).size === value.length),
      billingWaitUntil: z
        .string()
        .datetime({ offset: true })
        .refine((value) => Number.isFinite(Date.parse(value)))
        .nullable(),
    })
    .strict(),
  z
    .object({
      phase: z.enum(["none", "requested", "processing", "completed"]),
      code: z
        .enum(["ACCOUNT_DELETION_BILLING_PENDING", "ACCOUNT_DELETION_RETRY_REQUIRED"])
        .optional(),
    })
    .strict(),
]);

export type AccountDeletionPolicy = z.infer<typeof AccountDeletionPolicySchema>;
export type AccountDeletionRequest = z.infer<typeof AccountDeletionRequestSchema>;
export type AccountDeletionResult = z.infer<typeof AccountDeletionResultSchema>;
