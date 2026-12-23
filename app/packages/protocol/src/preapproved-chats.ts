import { z } from "zod";

/**
 * A chat that runs only what is already authorized (ADR-0452). While it is on, every approval the
 * host would ask for is refused at once and listed here, and a looser permission mode cannot be
 * switched back on. Based on Hermes Agent `approval/preapproved.py` (MIT, Nous Research).
 */
export const PreapprovedSkippedSchema = z
  .object({
    /** What was skipped: `command`, `tool call`, `plan` or `mode change`. */
    kind: z.string().max(40),
    /** The target, credential-masked and cut. */
    target: z.string().max(200),
    at: z.number().int().nonnegative(),
  })
  .strict();

export const PreapprovedReportSchema = z
  .object({
    agentId: z.string().min(1).max(256),
    enabled: z.boolean(),
    /** The latest items, at most 50. */
    items: z.array(PreapprovedSkippedSchema).max(50),
    /** Every skipped item, including those the list no longer keeps. */
    total: z.number().int().nonnegative(),
  })
  .strict();

export const PreapprovedOperationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("get"), agentId: z.string().min(1).max(256) }).strict(),
  z
    .object({
      op: z.literal("set"),
      agentId: z.string().min(1).max(256),
      enabled: z.boolean(),
    })
    .strict(),
]);

export const PreapprovedChatRequestSchema = z
  .object({
    type: z.literal("approval.preapproved.request"),
    requestId: z.string().min(1).max(256),
    operation: PreapprovedOperationSchema,
  })
  .strict();

export const PreapprovedChatResponseSchema = z
  .object({
    type: z.literal("approval.preapproved.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(256),
        report: PreapprovedReportSchema,
        /** `set` only: why it could not turn on (the chat's mode already acts without asking). */
        refused: z.enum(["mode_too_open", "unknown_chat"]).optional(),
      })
      .strict(),
  })
  .strict();

export type PreapprovedSkipped = z.infer<typeof PreapprovedSkippedSchema>;
export type PreapprovedReport = z.infer<typeof PreapprovedReportSchema>;
export type PreapprovedOperation = z.infer<typeof PreapprovedOperationSchema>;
export type PreapprovedChatRequest = z.infer<typeof PreapprovedChatRequestSchema>;
export type PreapprovedChatResponse = z.infer<typeof PreapprovedChatResponseSchema>;
