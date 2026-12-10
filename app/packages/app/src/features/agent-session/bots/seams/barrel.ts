// What shared screens import from their API module: the refusal, the person and organization
// placeholders, paging, and the loads several screens share. Organizations do not exist in Amble:
// their calls answer for the one person and never reach anything.
import type {
  Approval,
  ApprovalRuleBehaviour,
  Bot,
  Deployment,
  PersonApprovalRule,
  Question,
} from "../upstream/base/mobile/src/api/generated/model";
import { getApprovalSettings, listApprovalRules } from "./api/approval-rules";
import {
  getApprovalPreferences,
  listApprovals,
  listApprovalsInChat,
  listPersonApprovalRules,
  listQuestions,
  listQuestionsInChat,
  listRequestsInChat,
} from "./api/approvals";
import { listBots } from "./api/bots";
import { PERSONAL_DEPLOYMENT } from "./api/organization-settings";
import { ME, ORGANIZATION_ID } from "./principal";

export type {
  Bot,
  BotLifecycle,
  CheckInItem,
  ConversationSummary,
  Memory,
  Routine,
  RoutineRun,
  Task,
  TaskStatus,
} from "../upstream/base/mobile/src/api/generated/model";
export { ApiError } from "./errors";
export { ME, ORGANIZATION_ID };

export const DEPLOYMENT_ORGANIZATION_ID = "default";

interface Paged {
  nextCursor?: string | null;
}

/** Every item of a paged list, page by page; a cursor handed back twice ends it. */
export async function everyPage<P extends Paged, T>(
  read: (page: { limit: number; cursor?: string }) => Promise<P>,
  items: (page: P) => readonly T[] | undefined,
): Promise<T[]> {
  const all: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await read({ limit: 100, ...(cursor ? { cursor } : {}) });
    all.push(...(items(page) ?? []));
    if (cursor) seen.add(cursor);
    cursor = typeof page.nextCursor === "string" ? page.nextCursor : undefined;
  } while (cursor && !seen.has(cursor));
  return all;
}

export function everyBot(): Promise<Bot[]> {
  return everyPage(
    (page) => listBots(ORGANIZATION_ID, page),
    (page) => page.bots,
  );
}

export interface ApprovalInbox {
  /** What shared screens draw and answer. */
  requests: Approval[];
  questions: Question[];
  /** What also waits on the person but is answered in its chat: Amble lists it beside them. */
  inChat: { requests: Approval[]; questions: Question[] };
}

export async function loadApprovalInbox(): Promise<ApprovalInbox> {
  const [requests, questions, chatQuestions, chatRequests] = await Promise.all([
    everyPage(
      (page) => listApprovals(ORGANIZATION_ID, ME, page),
      (page) => page.approvals,
    ),
    everyPage(
      (page) => listQuestions(ORGANIZATION_ID, ME, page),
      (page) => page.questions,
    ),
    listQuestionsInChat(),
    listRequestsInChat(),
  ]);
  return {
    requests,
    questions,
    inChat: { requests: [...listApprovalsInChat(), ...chatRequests], questions: chatQuestions },
  };
}

export type RuleBehaviour = ApprovalRuleBehaviour;
export type ApprovalRule = Pick<
  PersonApprovalRule,
  "id" | "botId" | "toolRef" | "effect" | "scope" | "behaviour"
>;
export const BEHAVIOUR_LABELS: Record<RuleBehaviour, string> = {
  allow: "Take action without asking",
  pre_approved: "Take action if pre-approved",
  ask: "Ask before taking action",
  hand_off: "Hand off to you",
};
export interface ApprovalSettings {
  enabled: boolean;
  rules: ApprovalRule[];
  teamRules: ApprovalRule[];
  preferences?: { enabled: boolean; autoReview: boolean };
  team?: { enforceAutoReview: boolean; customRulesEnabled: boolean };
}

export async function loadApprovalSettings(): Promise<ApprovalSettings> {
  const [preferences, rules, team, teamRules] = await Promise.all([
    getApprovalPreferences(ORGANIZATION_ID, ME),
    everyPage(
      (page) => listPersonApprovalRules(ORGANIZATION_ID, ME, page),
      (page) => page.approvalRules,
    ),
    getApprovalSettings(ORGANIZATION_ID),
    everyPage(
      (page) => listApprovalRules(ORGANIZATION_ID, page),
      (page) => page.approvalRules,
    ),
  ]);
  return {
    enabled: preferences.enabled,
    rules,
    teamRules,
    preferences: { enabled: preferences.enabled, autoReview: preferences.autoReview },
    team: {
      enforceAutoReview: team.enforceAutoReview,
      customRulesEnabled: team.customRulesEnabled,
    },
  };
}

export async function readDeployment(_signedIn: boolean): Promise<Deployment> {
  return PERSONAL_DEPLOYMENT;
}

/** Amble has no organizations: the person is in none, and nothing moves between them. */
export async function rereadOrganizations() {
  return { organizations: [], currentId: null };
}
export const organizationChoices = rereadOrganizations;
export async function organizationsHeld() {
  return [];
}
export function onOrganizationMoved(_listener: (organizationId: string) => void): () => void {
  return () => undefined;
}
export function setSignedInPerson(_person: string | undefined): void {
  /* The person is the Owner of the connected computer. */
}
