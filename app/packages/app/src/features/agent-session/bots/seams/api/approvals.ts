// What waits on the person: the host's owner approvals (computer, Space and runtime grants) and the
// questions loaded agents are waiting on. Reading never answers anything. The answers each approval
// offers are kept exactly as the host listed them, for the write side to offer and nothing more.
//
// Answers are sent only from the person's own press on a shared screen: nothing here answers by
// itself, from a rule or from a remembered preference. A decision goes back to the host that asked,
// as one of the choices that host listed for that approval; the host checks it again.
import type {
  SongOwnerApprovalAnswer,
  SongOwnerApprovalRow,
} from "@getpaseo/protocol/song-owner-approvals";
import type {
  Approval,
  ApprovalDecision,
  ApprovalPage,
  ApprovalPreferences,
  DecideApprovalRequest,
  ListApprovalsParams,
  ListPersonApprovalRulesParams,
  ListQuestionsParams,
  PersonApprovalRulePage,
  Question,
  QuestionAnswer,
  QuestionPage,
  RespondToQuestionRequest,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError, declined } from "../errors";
import {
  askHost,
  currentSeamHost,
  requireHost,
  sendToHost,
  type SeamHost,
  type SeamQuestion,
} from "../host";
import { hostFeature } from "../principal";
import { botByAgent, iso, page, readBotsDocument } from "./shared";

/** Owner-approval ids carry this prefix, so a decision goes back to the owner that issued it. */
export const OWNER_APPROVAL = "owner:";

const offered = new Map<string, readonly ApprovalDecision[]>();
const listed = new Map<string, SongOwnerApprovalRow>();
/** The host the approvals were listed from: another host's ids offer nothing. */
let listedOn: SeamHost | null = null;

/**
 * The decisions an approval offers: Allow once and Deny always, and the wider answers only when
 * the host listed them for that row. Unknown approvals offer nothing.
 */
export function offeredDecisions(approvalId: string): readonly ApprovalDecision[] {
  if (!listedOn || currentSeamHost() !== listedOn) return [];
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
  const host = requireHost();
  const { approvals } = await askHost((client) => client.songOwnerApprovals({ action: "list" }));
  offered.clear();
  listed.clear();
  listedOn = host;
  for (const row of approvals) {
    offered.set(`${OWNER_APPROVAL}${row.id}`, decisionsOf(row));
    listed.set(`${OWNER_APPROVAL}${row.id}`, row);
  }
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

const NOT_OFFERED = "APPROVAL_DECISION_NOT_OFFERED";

/** The host's request for a decision the person picked. `handled` is never one. */
function ownerDecision(decision: ApprovalDecision): {
  decision: "approve" | "decline";
  answer?: SongOwnerApprovalAnswer;
} {
  if (decision === "deny") return { decision: "decline" };
  if (decision === "allow_once") return { decision: "approve" };
  if (decision === "allow_conversation") return { decision: "approve", answer: "conversation" };
  if (decision === "allow_always") return { decision: "approve", answer: "always" };
  throw new ApiError("This approval does not offer that answer.", 400, NOT_OFFERED);
}

/**
 * Sends the person's decision on one approval to the host that asked for it. Only a decision the
 * host listed for that approval at the last read is sent (`offeredDecisions`); anything else, an
 * approval that was never listed, or `handled`, is refused without reaching the host. A wider
 * answer is sent as that answer only: it never becomes a rule or a grant of its own.
 */
export async function decideApproval(
  _organizationId: string,
  _personId: string,
  approvalId: string,
  request: DecideApprovalRequest,
): Promise<Approval> {
  const row = offeredDecisions(approvalId).includes(request.decision)
    ? listed.get(approvalId)
    : undefined;
  if (!row) {
    throw new ApiError("This approval does not offer that answer.", 400, NOT_OFFERED);
  }
  const { decision, answer } = ownerDecision(request.decision);
  const result = await sendToHost("SONG_OWNER_APPROVAL_OUTCOME_UNKNOWN", (client) =>
    client.songOwnerApprovals({
      action: "decide",
      approvalId: row.id,
      decision,
      ...(answer ? { answer } : {}),
    }),
  );
  offered.delete(approvalId);
  listed.delete(approvalId);
  const approved = result.outcome === "approved";
  return {
    ...approvalOf(row),
    status: approved ? "approved" : "denied",
    decision: approved ? request.decision : "deny",
    decidedAt: new Date().toISOString(),
  };
}

function waitingQuestion(questionId: string): SeamQuestion {
  const question = (requireHost().questions?.() ?? []).find((row) => row.id === questionId);
  if (!question) {
    throw new ApiError("This question has already been answered.", 404, "QUESTION_NOT_FOUND");
  }
  return question;
}

/**
 * Sends the person's typed answer to a question an agent is waiting on, as the chat's question card
 * does. A question with choices, or several questions at once, is answered in its chat.
 */
export async function respondToQuestion(
  _organizationId: string,
  _personId: string,
  questionId: string,
  request: RespondToQuestionRequest,
): Promise<QuestionAnswer> {
  const question = waitingQuestion(questionId);
  if (!question.answerKey) {
    throw new ApiError("Answer this question in its chat.", 409, "QUESTION_ANSWER_IN_CHAT");
  }
  const answers = { [question.answerKey]: request.response };
  await sendToHost("QUESTION_ANSWER_OUTCOME_UNKNOWN", (client) =>
    client.respondToPermission(
      question.agentId,
      question.id,
      { behavior: "allow", updatedInput: { ...question.input, answers } },
      { answeredBy: "person" },
    ),
  );
  return { id: question.id, continueHere: false };
}

/** Dismisses a question the person will not answer, as the question card's Dismiss does. */
export async function dismissQuestion(
  _organizationId: string,
  _personId: string,
  questionId: string,
): Promise<void> {
  const question = waitingQuestion(questionId);
  await sendToHost("QUESTION_ANSWER_OUTCOME_UNKNOWN", (client) =>
    client.respondToPermission(
      question.agentId,
      question.id,
      { behavior: "deny", message: "Dismissed by user" },
      { answeredBy: "person" },
    ),
  );
}

// Plain-language approval rules and a global approval mode are not offered: Amble asks before
// acting, and standing answers are given one approval at a time.
export const updateApprovalPreferences = declined("Changing how approvals are asked");
export const createPersonApprovalRule = declined("Plain-language approval rules");
export const updatePersonApprovalRule = declined("Plain-language approval rules");
export const deletePersonApprovalRule = declined("Plain-language approval rules");
export const deleteConversationGrant = declined("Removing a chat's standing answers here");
export const runComputerStep = declined("Running a computer step from an approval");
