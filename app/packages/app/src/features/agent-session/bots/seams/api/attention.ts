// Needs you: everything waiting on the person, per Bot, from the host's owner approvals and the
// questions loaded agents ask. Reading it answers nothing.
import { listApprovals, listQuestions } from "./approvals";
import type { Approval, Question } from "../../upstream/base/mobile/src/api/generated/model";

export interface BotAttention {
  botId: string;
  approvals: Approval[];
  questions: Question[];
}

/**
 * What waits on the person, grouped by the Bot that asked: approvals still pending and questions.
 * Bots with the most waiting come first; ties keep the order the host listed them in. The one rule
 * behind the Bots' tiles and Home's Needs you, so the two never count differently.
 */
export function waitingByBot(
  approvals: readonly Approval[],
  questions: readonly Question[],
): BotAttention[] {
  const byBot = new Map<string, BotAttention>();
  const entry = (botId: string) => {
    let found = byBot.get(botId);
    if (!found) {
      found = { botId, approvals: [], questions: [] };
      byBot.set(botId, found);
    }
    return found;
  };
  for (const approval of approvals) {
    if (approval.status === "pending") entry(approval.action.botId).approvals.push(approval);
  }
  for (const question of questions) entry(question.botId).questions.push(question);
  return [...byBot.values()].sort(
    (a, b) => b.approvals.length + b.questions.length - (a.approvals.length + a.questions.length),
  );
}

/** What waits on the person, grouped by Bot, Bots with the most waiting first. */
export async function loadAttention(): Promise<BotAttention[]> {
  const [{ approvals }, { questions }] = await Promise.all([
    listApprovals("", "me", { limit: 100 }),
    listQuestions("", "me", { limit: 100 }),
  ]);
  return waitingByBot(approvals, questions);
}
