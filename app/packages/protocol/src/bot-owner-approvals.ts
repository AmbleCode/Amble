import { z } from "zod";

// COMPAT(botOwnerApprovals): additive wire shapes for Chords owner approvals (ADR-0108).
// Hosts advertise server_info.features.botOwnerApprovals; older peers never send or receive these.
const Id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:-]+$/);

export const BotOwnerApprovalKindSchema = z.enum([
  "resume_runtime",
  "grant_computer",
  "grant_space",
]);
/** A card answer. `deny` stays a decision, not a stored answer. */
export const BotOwnerApprovalAnswerSchema = z.enum(["once", "conversation", "always"]);
export type BotOwnerApprovalAnswer = z.infer<typeof BotOwnerApprovalAnswerSchema>;
/**
 * COMPAT(botApprovalAnswers, ADR-0160): the business kind and the answers a held action may be
 * given. Both are optional: a host that does not classify (or an older host) sends neither, and a
 * client that does not know them ignores them. A client that advertises `bot_approval_answers`
 * sees them; the host accepts `answer` only from such a client.
 */
export const BotOwnerApprovalActionKindSchema = z.enum([
  "pay",
  "delete",
  "send",
  "share",
  "post",
  "credential_change",
  "other",
]);
export const BotOwnerApprovalTargetSchema = z.strictObject({
  /** Host only; never a path, query, argument or page text. */
  host: z.string().max(300).nullable(),
  /** A short host-written line: the verb, or the tool and server. */
  detail: z.string().max(300),
});
export const BotOwnerApprovalRowSchema = z.strictObject({
  id: Id,
  kind: BotOwnerApprovalKindSchema,
  targetBotId: Id.nullable(),
  summary: z.string().max(300),
  createdAt: z.number().int().safe().nonnegative(),
  expiresAt: z.number().int().safe().nonnegative(),
  /** COMPAT(botApprovalAnswers, ADR-0160): optional. */
  actionKind: BotOwnerApprovalActionKindSchema.optional(),
  /** COMPAT(botApprovalAnswers, ADR-0160): optional; absent means Approve/Decline only. */
  answers: z.array(BotOwnerApprovalAnswerSchema).max(3).optional(),
  /** COMPAT(botApprovalAnswers, ADR-0160): optional. */
  target: BotOwnerApprovalTargetSchema.optional(),
  /**
   * COMPAT(botSpaceGrantHold): added in 0.2.5. Which Bot and Spaces a `grant_space` request asks
   * for, so Bot settings can show it as waiting. Sent only to a client that advertised
   * `bot_space_grant_hold_v1`.
   */
  spaceGrant: z
    .object({
      botId: z.string().min(1).max(120),
      spaceIds: z.array(z.string().min(1).max(120)).max(65),
      /** Asked for in Bot settings rather than prepared by an agent. */
      fromSettings: z.boolean(),
    })
    .optional(),
});
export type BotOwnerApprovalRow = z.infer<typeof BotOwnerApprovalRowSchema>;

export const BotOwnerApprovalsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("decide"),
    approvalId: Id,
    decision: z.enum(["approve", "decline"]),
    /** COMPAT(botApprovalAnswers, ADR-0160): optional; `approve` only. */
    answer: BotOwnerApprovalAnswerSchema.optional(),
  }),
]);
export type BotOwnerApprovalsRequest = z.infer<typeof BotOwnerApprovalsRequestSchema>;

export const BotOwnerApprovalsResultSchema = z.strictObject({
  approvals: z.array(BotOwnerApprovalRowSchema).max(64),
  /** Set only for a decide request. */
  outcome: z.enum(["approved", "declined"]).nullable(),
});
export type BotOwnerApprovalsResult = z.infer<typeof BotOwnerApprovalsResultSchema>;

export const BotOwnerApprovalsCallRequestSchema = z.strictObject({
  type: z.literal("bot.owner-approvals.request"),
  requestId: Id,
  request: BotOwnerApprovalsRequestSchema,
});
export const BotOwnerApprovalsCallResponseSchema = z.strictObject({
  type: z.literal("bot.owner-approvals.response"),
  payload: z.strictObject({
    requestId: Id,
    result: BotOwnerApprovalsResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
