// Which tool calls have a card under their row. A grouped row, a lone row drawn by the group
// component and a folded turn draw none of those cards, so they have to ask here first.
import type { AgentToolCallData } from "@/types/stream";
import { parseCheckInOffer } from "@/features/agent-session/bots/check-ins/model";
import {
  botsCredentialHandoff,
  isBotsComputerTool,
} from "@/features/agent-session/bots/computer/tool-results";
import { parseGenerativeCard } from "@/features/agent-session/bots/generative-results/model";
import {
  deriveOwnerApprovalIntent,
  parseOwnerApprovalRequest,
} from "@/features/agent-session/bots/owner-approvals/approval-card-model";
import { parseHeldConnectionAction } from "@/features/agent-session/bots/owner-approvals/connection-action-card-model";
import {
  botsLearningProposal,
  botsSavedPageResult,
  botsToolLeaf,
} from "@/features/agent-session/bots/timeline/model";
import { parseScheduleTrigger } from "@/features/events-and-schedules/schedules-ux/trigger-card-model";
import { hasNativeCodexMcpOrigin } from "@/features/mcp/conversation-mcp-apps/resolve";

// Grouping asks again on every update, and reading a result can mean parsing a large one.
const standingCards = new WeakMap<AgentToolCallData, boolean>();

/**
 * A card the person has to see or answer: a drawing or question, an approval, a held action, a
 * hand-off, an offer, a proposal, a changed page or schedule. It stays out of tool-call groups and
 * stays in the chat when its turn folds. Showing it grants nothing: each card still checks who may
 * see and act on it.
 */
export function hasStandingCard(data: AgentToolCallData): boolean {
  let standing = standingCards.get(data);
  if (standing === undefined) {
    standing = readStandingCard(data);
    standingCards.set(data, standing);
  }
  return standing;
}

function readStandingCard({ name, status, detail }: AgentToolCallData): boolean {
  return Boolean(
    parseGenerativeCard(name, status, detail) ||
    parseOwnerApprovalRequest(status, detail) ||
    deriveOwnerApprovalIntent(name, status, detail) ||
    parseHeldConnectionAction(name, status, detail) ||
    botsCredentialHandoff(name, status, detail) ||
    parseCheckInOffer(name, status, detail) ||
    botsLearningProposal(name, status, detail) ||
    // Reading a page draws its card too, but nothing about it is waiting for the person.
    (status === "completed" &&
      botsToolLeaf(name) !== "read_space_page" &&
      botsSavedPageResult(name, detail)) ||
    parseScheduleTrigger(name, status, detail),
  );
}

/**
 * Whether a call on a row of its own needs the card-drawing renderer. These cards are only detail,
 * so their calls still group.
 */
export function drawsCardWhenAlone(data: AgentToolCallData): boolean {
  return (
    isBotsComputerTool(data.name) ||
    botsToolLeaf(data.name) === "read_space_page" ||
    hasNativeCodexMcpOrigin(data)
  );
}
