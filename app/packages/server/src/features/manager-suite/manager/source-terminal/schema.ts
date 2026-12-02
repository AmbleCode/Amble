import { createHash } from "node:crypto";
import { z } from "zod";
import { ManagerPeerExecutionRefSchema } from "@getpaseo/protocol/manager-peer-execution-ref";
import { ManagerExecutionWitnessSchema } from "../native-evidence/index.js";
import { ManagerDurablePrincipalSchema } from "../principal.js";
import { managerDigest } from "../digest.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const Revision = z.number().int().nonnegative();
const Completed = z
  .object({
    kind: z.literal("completed"),
    resultRevision: Revision,
    reviewDigest: Digest,
    inspectionDigest: Digest,
    outcomeMessageId: Id,
    outcomeWitness: ManagerExecutionWitnessSchema,
  })
  .strict();
const Cancelled = z
  .object({
    kind: z.literal("cancelled"),
    resultRevision: Revision,
    lastReviewDigest: Digest.optional(),
  })
  .strict();
const Receipt = z
  .object({
    version: z.literal(1),
    id: Digest,
    taskId: Id,
    managerId: Id,
    hostId: Id,
    principal: ManagerDurablePrincipalSchema,
    proposalRevision: Revision,
    proposalDigest: Digest,
    execution: ManagerPeerExecutionRefSchema,
    taskRevisionBefore: Revision,
    taskRevisionAfter: Revision,
    recordedAt: z.string().datetime(),
    terminal: z.discriminatedUnion("kind", [Completed, Cancelled]),
  })
  .strict();

export function managerSourceTerminalDigest(receipt: z.infer<typeof Receipt>): string {
  const { id: _id, ...body } = Receipt.parse(receipt);
  return managerDigest(body);
}

/** Native metadata only. Parsing cannot certify a live turn or authorize retirement. */
export const ManagerSourceTerminalSchema = Receipt.superRefine((receipt, context) => {
  if (
    receipt.id !== managerSourceTerminalDigest(receipt) ||
    receipt.taskRevisionAfter !== receipt.taskRevisionBefore + 1
  )
    context.addIssue({ code: "custom", message: "MANAGER_RESULT_STALE" });
  if (receipt.terminal.kind !== "completed") return;
  const witness = receipt.terminal.outcomeWitness;
  if (
    witness.messageId !== receipt.terminal.outcomeMessageId ||
    witness.hostId !== receipt.hostId ||
    witness.turnId !== witness.terminal.turnId ||
    witness.user.epoch !== witness.assistant.epoch ||
    witness.user.sequence >= witness.assistant.sequence ||
    witness.user.itemId !== `${witness.user.epoch}:${witness.user.sequence}` ||
    witness.assistant.itemId !== `${witness.assistant.epoch}:${witness.assistant.sequence}` ||
    witness.promptDigest !== witness.user.textDigest ||
    witness.assistant.textDigest !==
      createHash("sha256").update(witness.assistant.text, "utf8").digest("hex") ||
    Date.parse(witness.completedAt) > Date.parse(receipt.recordedAt)
  )
    context.addIssue({ code: "custom", message: "MANAGER_REVIEW_REQUIRED" });
});
export type ManagerSourceTerminal = z.infer<typeof ManagerSourceTerminalSchema>;

export function sealManagerSourceTerminal(
  input: Omit<ManagerSourceTerminal, "id">,
): ManagerSourceTerminal {
  const receipt = { ...input, id: "0".repeat(64) };
  receipt.id = managerSourceTerminalDigest(receipt);
  return ManagerSourceTerminalSchema.parse(receipt);
}
