// What waits on the person: the host's owner approvals (computer, Space and runtime grants) and the
// questions loaded agents are waiting on. Reading never answers anything. The answers each approval
// offers are kept exactly as the host listed them, for the write side to offer and nothing more.
import type { SongOwnerApprovalRow } from "@getpaseo/protocol/song-owner-approvals";
import type {
  Approval,
  ApprovalDecision,
  ApprovalPage,
  ApprovalPreferences,
  ListApprovalsParams,
  ListPersonApprovalRulesParams,
  ListQuestionsParams,
  PersonApprovalRulePage,
  Question,
  QuestionPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { askHost, currentSeamHost } from "../host";
import { hostFeature } from "../principal";
import { botByAgent, iso, page, readBotsDocument } from "./shared";

/** Owner-approval ids carry this prefix, so a decision goes back to the owner that issued it. */
export const OWNER_APPROVAL = "owner:";

const offered = new Map<string, readonly ApprovalDecision[]>();

/**
 * The decisions an approval offers: Allow once and Deny always, and the wider answers only when
 * the host listed them for that row. Unknown approvals offer nothing.
 */
export function offeredDecisions(approvalId: string): readonly ApprovalDecision[] {
  return offered.get(approvalId) ?? [];
}

function decisionsOf(row: SongOwnerApprovalRow): ApprovalDecision[] {
  const decisions: ApprovalDecision[] = ["allow_once", "deny"];
  if (row.answers?.includes("conversation")) decisions.push("allow_conversation");
  if (row.answers?.includes("always")) decisions.push("allow_always");
  return decisions;
}

function approvalOf(row: SongOwnerApprovalRow): Approval {
  return {
    id: `${OWNER_APPROVAL}${row.id}`,
    status: "pending",
    decision: null,
    result: null,
    createdAt: iso(row.createdAt) ?? new Date(0).toISOString(),
    decidedAt: null,
    consumedAt: null,
    completedAt: null,
    action: {
      botId: row.targetBotId ?? "",
      toolRef: row.kind,
      effect: row.actionKind ?? "other",
      scope: row.target?.host ?? "",
      threadId: "",
      target: {
        summary: row.summary,
        detail: row.target?.detail ?? null,
        expiresAt: iso(row.expiresAt),
      },
    },
  };
}

/** The approvals waiting on the person. A host without owner approvals has none. */
export async function listApprovals(
  _organizationId: string,
  _personId: string,
  params?: ListApprovalsParams,
): Promise<ApprovalPage> {
  if (!hostFeature("songOwnerApprovals")) return { approvals: [], nextCursor: null };
  const { approvals } = await askHost((client) => client.songOwnerApprovals({ action: "list" }));
  offered.clear();
  for (const row of approvals) offered.set(`${OWNER_APPROVAL}${row.id}`, decisionsOf(row));
  const { items, nextCursor } = page(approvals.map(approvalOf), params);
  return { approvals: items, nextCursor };
}

/** Questions loaded agents are waiting on, each with the Bot whose chat asked it. */
export async function listQuestions(
  _organizationId: string,
  _personId: string,
  params?: ListQuestionsParams,
): Promise<QuestionPage> {
  const questions = currentSeamHost()?.questions?.() ?? [];
  if (questions.length === 0) return { questions: [], nextCursor: null };
  const bots = botByAgent((await readBotsDocument()).document);
  const rows: Question[] = questions.flatMap((question) => {
    const botId = bots.get(question.agentId);
    if (!botId) return [];
    return [
      {
        id: question.id,
        botId,
        conversationBotId: botId,
        threadId: question.agentId,
        channelId: question.agentId,
        question: question.question,
        createdAt: iso(question.createdAt) ?? new Date(0).toISOString(),
      },
    ];
  });
  const { items, nextCursor } = page(rows, params);
  return { questions: items, nextCursor };
}

/** Amble asks before acting unless a standing answer says otherwise; there is no global switch. */
export async function getApprovalPreferences(
  _organizationId: string,
  _personId: string,
): Promise<ApprovalPreferences> {
  return { enabled: true, autoReview: false, hostCommands: "ask", effectiveHostCommands: "ask" };
}

/** Plain-language approval rules are not offered; standing answers live with each Bot. */
export async function listPersonApprovalRules(
  _organizationId: string,
  _personId: string,
  _params?: ListPersonApprovalRulesParams,
): Promise<PersonApprovalRulePage> {
  return { approvalRules: [], nextCursor: null };
}
