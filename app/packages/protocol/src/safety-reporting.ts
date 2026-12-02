import { z } from "zod";

const policyVersion = z.string().regex(/^[A-Za-z0-9._-]{1,80}$/);
const readableText = (maximum: number) =>
  z
    .string()
    .max(maximum)
    .refine((value) =>
      [...value].every((character) => {
        const code = character.charCodeAt(0);
        return code === 9 || code === 10 || (code >= 32 && !(code >= 127 && code <= 159));
      }),
    );

/** The role a report goes to. The receiver names it to apps that ask for a role. */
export const SAFETY_REPORT_RECIPIENT_ROLE = "Amble Safety Reviewer";
/**
 * Request header by which an app asks the receiver to name a role. Apps released before it accept
 * one fixed recipient only and do not send it, so the receiver keeps answering them as before.
 */
export const SAFETY_REPORT_RECIPIENT_HEADER = "x-amble-report-recipient";
export const SAFETY_REPORT_RECIPIENT_HEADER_VALUE = "role";

export const SafetyReportPolicySchema = z
  .object({
    version: policyVersion,
    // Shown to the person before consent. Any single line is accepted, so an app works with a
    // receiver from before the role name as well as one after it.
    recipient: readableText(120).refine(
      (value) => value.trim().length > 0 && !/[\t\n]/.test(value),
    ),
    contact: z.literal("support@lyrestudio.net"),
    retentionDays: z.number().int().min(1).max(36500),
    backupNotice: readableText(1000)
      .min(1)
      .refine((value) => !/[\t\n]/.test(value)),
  })
  .strict();

/** A report contains only the text explicitly selected and reviewed by the user. */
export const SafetyReportRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("policy") }).strict(),
  z
    .object({
      action: z.literal("submit"),
      requestId: z.string().uuid(),
      policyVersion,
      scope: z.enum(["response", "application"]),
      reason: z.enum(["harm", "sexual", "hate", "fraud", "privacy", "other"]),
      excerpt: readableText(8000),
      comment: readableText(2000),
      contact: z.union([z.literal(""), z.string().max(254).email()]),
      consent: z.literal(true),
    })
    .strict()
    .refine((value) => value.excerpt.trim().length > 0 || value.comment.trim().length > 0),
]);

export const SafetyReportResultSchema = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("policy"), policy: SafetyReportPolicySchema }).strict(),
  z
    .object({
      phase: z.literal("received"),
      // Display-only acknowledgment; this identifier grants no retrieval authority.
      receiptId: z.string().uuid(),
      receivedAt: z
        .string()
        .datetime({ offset: true })
        .refine((value) => Number.isFinite(Date.parse(value))),
    })
    .strict(),
]);

export type SafetyReportPolicy = z.infer<typeof SafetyReportPolicySchema>;
export type SafetyReportRequest = z.infer<typeof SafetyReportRequestSchema>;
export type SafetyReportResult = z.infer<typeof SafetyReportResultSchema>;
