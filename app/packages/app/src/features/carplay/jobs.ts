/**
 * What the car's Inbox lists: every agent that waits for the person or is working, then the idle
 * ones that can be called, and the answers that are safe to give from a car. Approvals follow the watch's rules (one request,
 * a one-time allow or a deny, never "always"), and allowing needs the whole command on screen.
 */
import {
  buildQuestionFormAnswers,
  parseQuestionFormQuestions,
} from "@/components/question-form-card-core";
import { prepareCrossHostPermissionResponse } from "@/features/cross-host/cross-host-orchestration";
import {
  pendingRequestsFor,
  watchApprovalFor,
} from "@/features/mobile-viewer/watch-companion/phone-source";
import type { Agent, SessionState } from "@/stores/session-store";

/** The longest command or question the car shows whole. */
export const CARPLAY_PROMPT_MAX = 120;
const CARPLAY_MAX_ANSWERS = 4;

type PendingRequest = Agent["pendingPermissions"][number];
type Answer = Parameters<typeof prepareCrossHostPermissionResponse>[2];

export interface CarPlayChoice {
  id: string;
  label: string;
  destructive: boolean;
}

export interface CarPlayJob {
  id: string;
  serverId: string;
  agentId: string;
  title: string;
  detail: string;
  needsYou: boolean;
  /** Neither waiting nor working: listed last, only to be called. */
  idle: boolean;
  requestId: string | null;
  message: string | null;
  choices: CarPlayChoice[];
}

export type CarPlayJobSessions = Record<
  string,
  Pick<SessionState, "agents" | "pendingPermissions"> | undefined
>;

/** The one question of a request the car can answer with a tap, or null. */
function tapQuestion(request: PendingRequest) {
  if (request.kind !== "question") return null;
  const questions = parseQuestionFormQuestions(request.input);
  const only = questions?.length === 1 ? questions[0]! : null;
  if (!only || only.multiSelect) return null;
  const options = only.options.length;
  if (options === 0 || options > CARPLAY_MAX_ANSWERS) return null;
  return only.question.length <= CARPLAY_PROMPT_MAX ? { questions: questions!, only } : null;
}

export function carPlayPrompt(
  requests: PendingRequest[],
): Pick<CarPlayJob, "requestId" | "message" | "choices"> {
  const request = requests[0];
  if (!request) return { requestId: null, message: null, choices: [] };
  const question = requests.length === 1 ? tapQuestion(request) : null;
  if (question) {
    return {
      requestId: request.id,
      message: question.only.question,
      choices: question.only.options.map((option, index) => ({
        id: `option-${index}`,
        label: option.label,
        destructive: false,
      })),
    };
  }
  const approval = watchApprovalFor({ pendingPermissions: requests });
  if (!approval) return { requestId: request.id, message: null, choices: [] };
  const text = approval.command ?? approval.detail;
  const whole = !approval.commandTruncated && text.length <= CARPLAY_PROMPT_MAX;
  return {
    requestId: approval.requestId,
    message: whole ? text : `${approval.title}. Too long to show here.`,
    choices: [
      ...(whole ? [{ id: "allow", label: "Allow once", destructive: false }] : []),
      { id: "deny", label: "Deny", destructive: true },
    ],
  };
}

/**
 * The response for a tapped choice, read against the requests as they are now. Null when the
 * request is gone or the choice is no longer offered.
 */
export function carPlayAnswer(
  requests: PendingRequest[],
  requestId: string,
  choiceId: string,
): Answer | null {
  const prompt = carPlayPrompt(requests);
  if (prompt.requestId !== requestId) return null;
  if (!prompt.choices.some((choice) => choice.id === choiceId)) return null;
  const request = requests[0]!;
  const question = tapQuestion(request);
  if (question) {
    const index = Number(choiceId.slice("option-".length));
    return {
      behavior: "allow",
      updatedInput: {
        ...request.input,
        answers: buildQuestionFormAnswers(question.questions, { 0: new Set([index]) }, {}),
      },
    } as Answer;
  }
  const approval = watchApprovalFor({ pendingPermissions: requests });
  if (!approval) return null;
  const actionId = choiceId === "allow" ? approval.allowActionId : approval.denyActionId;
  return prepareCrossHostPermissionResponse(requests, requestId, {
    behavior: choiceId === "allow" ? "allow" : "deny",
    ...(actionId ? { selectedActionId: actionId } : {}),
  });
}

/**
 * Who waits for the person, then who is working, then who is idle on a computer that is online;
 * the most recently active first in each.
 */
export function carPlayJobs(
  sessions: CarPlayJobSessions,
  names: { host: (serverId: string) => string; bot: (agentId: string) => string | undefined },
  online: ReadonlySet<string>,
): CarPlayJob[] {
  const rows: (CarPlayJob & { at: number })[] = [];
  for (const [serverId, session] of Object.entries(sessions)) {
    if (!session) continue;
    for (const agent of session.agents.values()) {
      if (agent.archivedAt) continue;
      const requests = pendingRequestsFor(session, agent);
      const needsYou = requests.length > 0;
      const own = !agent.parentAgentId && !agent.background;
      const working = own && agent.status === "running";
      const idle = !needsYou && own && agent.status === "idle" && online.has(serverId);
      if (!needsYou && !working && !idle) continue;
      let state = idle ? "Idle" : "Working";
      if (needsYou) state = "Needs you";
      const who = names.bot(agent.id) ?? names.host(serverId);
      rows.push({
        id: `${serverId}:${agent.id}`,
        serverId,
        agentId: agent.id,
        title: agent.title?.trim() || "Agent",
        detail: `${state} · ${who}`,
        needsYou,
        idle,
        ...carPlayPrompt(requests),
        at: agent.lastActivityAt.getTime(),
      });
    }
  }
  return rows
    .sort(
      (left, right) =>
        Number(right.needsYou) - Number(left.needsYou) ||
        Number(left.idle) - Number(right.idle) ||
        right.at - left.at,
    )
    .slice(0, 12)
    .map(({ at: _at, ...row }) => row);
}
