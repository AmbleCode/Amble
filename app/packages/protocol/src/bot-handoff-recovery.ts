import { z } from "zod";

// COMPAT(botHandoffRecovery): additive Owner-only view of Bot-to-Bot handoffs on this computer,
// with retry, pause/continue and give-to-another-Bot recovery. Hosts advertise
// server_info.features.botHandoffRecovery; older peers never send or receive these messages.
// Requests name only a handoff id and (for a move) a target Bot: the host owns the handoff, the
// limits, permissions and the next delivery. A Bot has no path to this request.

const idText = z.string().min(1).max(200);
const actionId = z.string().min(1).max(160);
const revision = z.number().int().safe().nonnegative();
const progressText = z.string().max(1000);

export const HANDOFF_RECOVERY_TASK_MAX = 4000;
export const HANDOFF_RECOVERY_ITEMS_MAX = 50;

export const BotHandoffRecoveryStatusSchema = z.enum(["waiting", "paused", "failed", "answered"]);
export type BotHandoffRecoveryStatus = z.infer<typeof BotHandoffRecoveryStatusSchema>;

export const BotHandoffRecoveryReasonSchema = z.enum([
  "working",
  "waiting_for_you",
  "no_reply",
  "paused",
  "delivery_failed",
  "run_failed",
  "replied",
]);
export type BotHandoffRecoveryReason = z.infer<typeof BotHandoffRecoveryReasonSchema>;

export const BotHandoffRecoveryPartySchema = z.object({
  agentId: idText,
  botId: idText.nullable(),
  name: z.string().max(160),
});
export type BotHandoffRecoveryParty = z.infer<typeof BotHandoffRecoveryPartySchema>;

export const BotHandoffRecoveryTargetSchema = z.object({
  agentId: idText,
  botId: idText.nullable(),
  name: z.string().max(160),
});
export type BotHandoffRecoveryTarget = z.infer<typeof BotHandoffRecoveryTargetSchema>;

export const BotHandoffRecoveryItemSchema = z.object({
  id: idText,
  revision,
  from: BotHandoffRecoveryPartySchema,
  to: BotHandoffRecoveryPartySchema,
  task: z.string().max(HANDOFF_RECOVERY_TASK_MAX + 1),
  status: BotHandoffRecoveryStatusSchema,
  reason: BotHandoffRecoveryReasonSchema,
  /**
   * The target is working or already ran this handoff. A retry or reassign then needs
   * `acknowledgeRan` so the Owner has seen what already ran before anything is sent again.
   */
  ran: z.boolean(),
  /** What the target already said or failed with, when the host saw a run finish. */
  lastProgress: progressText.nullable(),
  attempts: z.number().int().min(1).max(100),
  createdAt: z.number().int().safe().nonnegative(),
  updatedAt: z.number().int().safe().nonnegative(),
  /** Other Bots the asking Bot may still hand this work to, under the existing limits. */
  targets: z.array(BotHandoffRecoveryTargetSchema).max(64),
});
export type BotHandoffRecoveryItem = z.infer<typeof BotHandoffRecoveryItemSchema>;

const projectIdShape = { projectId: idText.optional() };

const retryObject = z.object({
  action: z.literal("retry"),
  handoffId: idText,
  expectedRevision: revision,
  actionId,
  acknowledgeRan: z.boolean().optional(),
  ...projectIdShape,
});
const pauseObject = z.object({
  action: z.literal("pause"),
  handoffId: idText,
  expectedRevision: revision,
  actionId,
  ...projectIdShape,
});
const resumeObject = z.object({
  action: z.literal("resume"),
  handoffId: idText,
  expectedRevision: revision,
  actionId,
  acknowledgeRan: z.boolean().optional(),
  ...projectIdShape,
});
const reassignObject = z.object({
  action: z.literal("reassign"),
  handoffId: idText,
  expectedRevision: revision,
  actionId,
  targetAgentId: idText,
  acknowledgeRan: z.boolean().optional(),
  ...projectIdShape,
});

export const BotHandoffRecoveryRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list"), ...projectIdShape }),
  retryObject,
  pauseObject,
  resumeObject,
  reassignObject,
]);
export type BotHandoffRecoveryRequest = z.infer<typeof BotHandoffRecoveryRequestSchema>;

export const BotHandoffRecoveryOutcomeSchema = z.enum([
  "retried",
  "paused",
  "resumed",
  "reassigned",
]);
export type BotHandoffRecoveryOutcome = z.infer<typeof BotHandoffRecoveryOutcomeSchema>;

export const BotHandoffRecoveryResultSchema = z.object({
  type: z.literal("handoffs"),
  items: z.array(BotHandoffRecoveryItemSchema).max(HANDOFF_RECOVERY_ITEMS_MAX),
  /** Set only for an action that changed a handoff. */
  outcome: BotHandoffRecoveryOutcomeSchema.nullable(),
  /** The changed handoff's id, when an action changed one. */
  handoffId: idText.nullable(),
});
export type BotHandoffRecoveryResult = z.infer<typeof BotHandoffRecoveryResultSchema>;

export const BotHandoffRecoverySessionRequestSchema = z.object({
  type: z.literal("bot.handoff-recovery.request"),
  requestId: idText,
  request: BotHandoffRecoveryRequestSchema,
});
export const BotHandoffRecoverySessionResponseSchema = z.object({
  type: z.literal("bot.handoff-recovery.response"),
  payload: z.object({
    requestId: idText,
    result: BotHandoffRecoveryResultSchema.nullable(),
    /** A BOT_HANDOFF_RECOVERY_* code. Never carries task or reply text. */
    error: z.string().max(80).nullable(),
  }),
});
