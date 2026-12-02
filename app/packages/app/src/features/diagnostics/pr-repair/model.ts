import type { PrPaneData } from "@/git/pull-request-panel";
import type { TestEvidenceRecord } from "@/features/verification/project-tests";
import { evidenceFreshness } from "@/features/verification/project-tests";

export type RepairStatus = "open" | "assigned" | "fixProposed" | "verified" | "failed";
export interface Feedback {
  id: string;
  kind: "comment" | "check";
  label: string;
  body: string;
  url: string | null;
}
export interface RepairScope {
  serverId: string;
  workspaceId: string;
  cwd: string;
  prUrl: string;
}
export interface RepairAgent {
  id: string;
  title: string | null;
  cwd: string;
  workspaceId?: string;
  archivedAt?: Date | null;
  busy: boolean;
  provider?: string;
  model?: string | null;
}
export interface Assignment {
  messageId: string;
  agentId: string;
  assignedAt: string;
  revision: string;
  delivery: "pending" | "confirmed" | "rejected" | "unknown";
  status: Exclude<RepairStatus, "open">;
  proposedAt?: string;
  verification?: {
    runId: string;
    terminalId: string;
    finishedAt: string;
    status: "passed" | "failed";
    revision: string;
  };
}
export interface RepairItem {
  feedback: Feedback;
  status: RepairStatus;
  attempts: Assignment[];
}
export type RepairBlocker =
  | "denied"
  | "offline"
  | "loading"
  | "failedLoad"
  | "branchMismatch"
  | "updateHost";
export interface RepairContext {
  scope: RepairScope;
  active: boolean;
  connected: boolean;
  authorized: boolean;
  sourceDenied?: boolean;
  safeSend: boolean;
  ready: boolean;
  failed: boolean;
  branch: string | null;
  prBranch: string | null;
  revision: string | null;
  /** Existing Git snapshot token, not a new content hash or authorization grant. */
  stateToken: string | null;
  authorityKey: string;
}

export function repairScopeKey(scope: RepairScope): string {
  return JSON.stringify([scope.serverId, scope.workspaceId, scope.cwd, scope.prUrl]);
}

export function repairBlocker(context: RepairContext): RepairBlocker | null {
  if (!context.authorized || context.sourceDenied) return "denied";
  if (!context.connected) return "offline";
  if (context.failed) return "failedLoad";
  if (!context.safeSend) return "updateHost";
  if (!context.active || !context.ready) return "loading";
  if (
    !/^[a-f0-9]{40,64}$/.test(context.revision ?? "") ||
    !context.stateToken ||
    !context.prBranch ||
    context.branch !== context.prBranch
  )
    return "branchMismatch";
  return null;
}

export function repairContextKey(context: RepairContext): string {
  return JSON.stringify([
    repairScopeKey(context.scope),
    context.authorityKey,
    context.branch,
    context.prBranch,
    context.revision,
    context.stateToken,
    repairBlocker(context),
  ]);
}

/** Source can contain pasted secrets. Credential objects and raw errors never enter this module. */
export function redactFeedback(value: string, limit = 4000): string {
  return value
    .replace(/\b(?:github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9_]+)\b/g, "[redacted]")
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9+/_.=-]+/gi, "[redacted]")
    .replace(
      /\b(?:access_token|token|api[_-]?key|password|authorization)\s*[:=]\s*["']?[^\s"'<>]+/gi,
      "[redacted]",
    )
    .replace(/https?:\/\/[^\s<>"']+/gi, (url) => feedbackUrl(url) ?? "[redacted URL]")
    .slice(0, limit);
}

export function feedbackUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    url.search = "";
    // GitHub comment anchors carry identity; opaque query parameters never do.
    if (!/^#(?:discussion_r\d+|issuecomment-\d+|pullrequestreview-\d+)$/.test(url.hash))
      url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function actionableFeedback(data: PrPaneData): Feedback[] {
  const comments = data.activity
    .filter(
      (item) =>
        item.body.trim() &&
        item.location?.isResolved !== true &&
        item.threadIsResolved !== true &&
        item.location?.isOutdated !== true &&
        (item.kind === "comment" || item.reviewState === "changes_requested"),
    )
    .map(
      (item): Feedback => ({
        id: `comment:${item.id}`,
        kind: "comment",
        label: redactFeedback(
          `${item.author}${item.location ? ` · ${item.location.path}` : ""}`,
          240,
        ),
        body: redactFeedback(item.body),
        url: feedbackUrl(item.url),
      }),
    );
  const checks = data.checks
    .filter((check) => check.status === "failure")
    .map(
      (check): Feedback => ({
        // The logical check identity remains stable across CI reruns.
        id: `check:${JSON.stringify([check.workflow ?? "", check.name])}`,
        kind: "check",
        label: redactFeedback(check.name, 240),
        body: redactFeedback(
          JSON.stringify({
            name: check.name,
            workflow: check.workflow,
            status: check.status,
            checkRunId: check.detailRef?.checkRunId,
            workflowRunId: check.detailRef?.workflowRunId,
          }),
        ),
        url: feedbackUrl(check.url),
      }),
    );
  return [...new Map([...comments, ...checks].map((item) => [item.id, item])).values()].slice(
    0,
    100,
  );
}

export function eligibleRepairAgent(agent: RepairAgent, scope: RepairScope): boolean {
  return (
    !agent.archivedAt &&
    !agent.busy &&
    agent.workspaceId === scope.workspaceId &&
    agent.cwd === scope.cwd
  );
}

export function selectFeedback(
  items: readonly Feedback[],
  records: Record<string, RepairItem>,
  selected: readonly string[],
): Feedback[] {
  const ids = new Set(selected);
  return items
    .filter(
      (item) => ids.has(item.id) && (!records[item.id] || records[item.id]?.status === "open"),
    )
    .slice(0, 20);
}

export function proposeFix(item: RepairItem, at: string): RepairItem {
  const last = item.attempts.at(-1);
  if (item.status !== "assigned" || last?.delivery !== "confirmed") return item;
  return {
    ...item,
    status: "fixProposed",
    attempts: [...item.attempts.slice(0, -1), { ...last, status: "fixProposed", proposedAt: at }],
  };
}

function verificationTimingValid(
  startedAt: string,
  finishedAt: string,
  checkedAt: TestEvidenceRecord["checkedAt"],
  assignedAt: string,
): boolean {
  return (
    Number.isFinite(Date.parse(startedAt)) &&
    !(Date.parse(startedAt) < Date.parse(assignedAt)) &&
    !!checkedAt &&
    !(Date.parse(checkedAt) < Date.parse(finishedAt))
  );
}

/** A later, current test receipt qualifies only its recorded test scope. */
export function linkVerification(
  item: RepairItem,
  record: TestEvidenceRecord | undefined,
  revision: string,
): RepairItem {
  const last = item.attempts.at(-1),
    result = record?.result;
  if (
    !last?.proposedAt ||
    item.status !== "fixProposed" ||
    !record ||
    !result ||
    record.run.runId !== result.runId ||
    !result.finishedAt ||
    !["passed", "failed"].includes(result.status) ||
    !verificationTimingValid(
      result.startedAt,
      result.finishedAt,
      record.checkedAt,
      last.assignedAt,
    ) ||
    record.changed ||
    record.observationUnavailable ||
    evidenceFreshness(result, record.current) !== "current" ||
    result.after?.revision !== revision
  )
    return item;
  const status = result.status === "passed" ? "verified" : "failed";
  return {
    ...item,
    status,
    attempts: [
      ...item.attempts.slice(0, -1),
      {
        ...last,
        status,
        verification: {
          runId: record.run.runId,
          terminalId: record.run.terminalId,
          finishedAt: result.finishedAt,
          status: result.status === "passed" ? "passed" : "failed",
          revision,
        },
      },
    ],
  };
}

export function reopenFeedback(item: RepairItem): RepairItem {
  return item.status === "failed" ? { ...item, status: "open" } : item;
}
