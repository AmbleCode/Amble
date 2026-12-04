// Needs you: everything waiting on the person, per Bot, from the host's owner approvals and the
// questions loaded agents ask. Reading it answers nothing.
import { listApprovals, listQuestions } from "./approvals";
import type { Approval, Question } from "../../upstream/base/mobile/src/api/generated/model";

export interface BotAttention {
  botId: string;
  approvals: Approval[];
  questions: Question[];
}

/** What waits on the person, grouped by Bot, Bots with the most waiting first. */
export async function loadAttention(): Promise<BotAttention[]> {
  const [{ approvals }, { questions }] = await Promise.all([
    listApprovals("", "me", { limit: 100 }),
    listQuestions("", "me", { limit: 100 }),
  ]);
  const byBot = new Map<string, BotAttention>();
  const entry = (botId: string) => {
    let found = byBot.get(botId);
    if (!found) {
      found = { botId, approvals: [], questions: [] };
      byBot.set(botId, found);
    }
    return found;
  };
  for (const approval of approvals) entry(approval.action.botId).approvals.push(approval);
  for (const question of questions) entry(question.botId).questions.push(question);
  return [...byBot.values()].sort(
    (a, b) => b.approvals.length + b.questions.length - (a.approvals.length + a.questions.length),
  );
}
