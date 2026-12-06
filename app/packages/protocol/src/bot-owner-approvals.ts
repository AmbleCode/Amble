import { z } from "zod";

// COMPAT(songOwnerApprovals): additive wire shapes for Chords owner approvals (ADR-0108).
// Hosts advertise server_info.features.songOwnerApprovals; older peers never send or receive these.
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
 * COMPAT(songApprovalAnswers, ADR-0160): the business kind and the answers a held action may be
 * given. Both are optional: a host that does not classify (or an older host) sends neither, and a
 * client that does not know them ignores them. A client that advertises `song_approval_answers`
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
  /** COMPAT(songApprovalAnswers, ADR-0160): optional. */
  actionKind: BotOwnerApprovalActionKindSchema.optional(),
  /** COMPAT(songApprovalAnswers, ADR-0160): optional; absent means Approve/Decline only. */
  answers: z.array(BotOwnerApprovalAnswerSchema).max(3).optional(),
  /** COMPAT(songApprovalAnswers, ADR-0160): optional. */
  target: BotOwnerApprovalTargetSchema.optional(),
});
export type BotOwnerApprovalRow = z.infer<typeof BotOwnerApprovalRowSchema>;

export const BotOwnerApprovalsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("decide"),
    approvalId: Id,
    decision: z.enum(["approve", "decline"]),
    /** COMPAT(songApprovalAnswers, ADR-0160): optional; `approve` only. */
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
  type: z.literal("song.owner-approvals.request"),
  requestId: Id,
  request: BotOwnerApprovalsRequestSchema,
});
export const BotOwnerApprovalsCallResponseSchema = z.strictObject({
  type: z.literal("song.owner-approvals.response"),
  payload: z.strictObject({
    requestId: Id,
    result: BotOwnerApprovalsResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
