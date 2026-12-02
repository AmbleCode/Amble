import { z } from "zod";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { readGoalTurnReport } from "./prompt.js";

/** Host-retained admission provenance, independent of Clear and current goal state. */
export const GoalHistoryProofSchema = z.object({
  nonce: z.string().uuid(),
  instructions: z.string().min(1).max(32000),
  turnId: z.string().optional(),
  clientMessageId: z.string().optional(),
  messageId: z.string().optional(),
  messageIdAliases: z.array(z.string()).max(32).optional(),
});
export type GoalHistoryProof = z.infer<typeof GoalHistoryProofSchema>;

export function sanitizeGoalHistoryItem(
  item: AgentTimelineItem,
  proofs: readonly GoalHistoryProof[],
  turnId?: string,
): AgentTimelineItem {
  if (item.type !== "assistant_message" && item.type !== "user_message") return item;
  for (const proof of proofs) {
    if (turnId && proof.turnId && turnId !== proof.turnId) continue;
    if (item.type === "assistant_message") {
      const report = readGoalTurnReport(item.text, { nonce: proof.nonce, goalId: "", revision: 0 });
      if (report) return { ...item, text: report.text };
    } else {
      const bound = Boolean(
        (turnId && proof.turnId === turnId) ||
        (item.clientMessageId && proof.clientMessageId === item.clientMessageId) ||
        (item.messageId && proof.messageId === item.messageId),
      );
      const alias = Boolean(item.messageId && proof.messageIdAliases?.includes(item.messageId));
      if ((!bound && !alias) || !item.text.endsWith(proof.instructions)) continue;
      const prefix = item.text.slice(0, -proof.instructions.length);
      return { ...item, text: prefix.replace(/\n\n$/u, "") };
    }
  }
  return item;
}
