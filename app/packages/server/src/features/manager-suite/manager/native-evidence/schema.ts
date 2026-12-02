import { z } from "zod";
const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const TimelineStampSchema = z
  .object({
    epoch: Id,
    sequence: z.number().int().nonnegative(),
    itemId: Id,
    textDigest: Digest,
  })
  .strict();
export const ManagerExecutionWitnessSchema = z
  .object({
    parentId: Id,
    requestId: Id,
    queueTaskId: Id,
    agentId: Id,
    hostId: Id,
    messageId: Id,
    conversation: z.object({ provider: Id, nativeId: Id }).strict(),
    turnId: Id,
    terminal: z.object({ turnId: Id, status: z.literal("completed") }).strict(),
    user: TimelineStampSchema,
    assistant: TimelineStampSchema.extend({ text: z.string().max(16_000) }),
    objectiveDigest: Digest,
    promptDigest: Digest,
    completedAt: z.string().datetime(),
  })
  .strict();
export type ManagerExecutionWitness = z.infer<typeof ManagerExecutionWitnessSchema>;

/** A correlated native failure is separate from successful completion and contains no provider error text. */
export const ManagerExecutionFailureReceiptSchema = z
  .object({
    parentId: Id,
    requestId: Id,
    queueTaskId: Id,
    agentId: Id,
    hostId: Id,
    messageId: Id,
    conversation: z.object({ provider: Id, nativeId: Id }).strict(),
    turnId: Id,
    terminal: z
      .object({
        turnId: Id,
        status: z.literal("failed"),
        category: z.literal("native_turn_failed"),
      })
      .strict(),
    user: TimelineStampSchema,
    objectiveDigest: Digest,
    promptDigest: Digest,
    failedAt: z.string().datetime(),
  })
  .strict()
  .refine(
    (receipt) =>
      receipt.turnId === receipt.terminal.turnId &&
      receipt.promptDigest === receipt.user.textDigest &&
      receipt.user.itemId === `${receipt.user.epoch}:${receipt.user.sequence}`,
  );
export type ManagerExecutionFailureReceipt = z.infer<typeof ManagerExecutionFailureReceiptSchema>;
