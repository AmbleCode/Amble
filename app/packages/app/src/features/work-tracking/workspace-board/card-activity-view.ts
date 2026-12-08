import type {
  WorkspaceBoardCardActivity,
  WorkspaceBoardCheckRollup,
  WorkspaceBoardPullRequestState,
  WorkspaceBoardSnapshot,
} from "@getpaseo/protocol/workspace-board";

/** Live activity by workspace id. Absent means the host did not send any. */
export function activityByWorkspace(
  snapshot: WorkspaceBoardSnapshot | null,
): ReadonlyMap<string, WorkspaceBoardCardActivity> {
  const map = new Map<string, WorkspaceBoardCardActivity>();
  for (const entry of snapshot?.cardActivity ?? []) map.set(entry.workspaceId, entry);
  return map;
}

export function formatLineCounts(diff: { added: number; removed: number }): string {
  return `+${diff.added} −${diff.removed}`;
}

export function diffAccessibleText(diff: {
  added: number;
  removed: number;
  files?: number;
  comparisonBranch?: string;
}): string {
  const parts = [`${plural(diff.added, "line")} added`, `${plural(diff.removed, "line")} removed`];
  if (diff.files !== undefined) parts.push(`${plural(diff.files, "file")} changed`);
  const text = parts.join(", ");
  return diff.comparisonBranch ? `${text}, compared with ${diff.comparisonBranch}` : text;
}

/** Draft shares the open glyph and color; the label carries the difference. */
export function pullRequestIconState(
  state: WorkspaceBoardPullRequestState,
): "open" | "merged" | "closed" {
  return state === "draft" ? "open" : state;
}

export function pullRequestLabel(pr: { number: number; state: WorkspaceBoardPullRequestState }) {
  // Matches the sidebar badge: an open PR shows only its number.
  return pr.state === "open" ? `#${pr.number}` : `#${pr.number} ${pr.state}`;
}

export function pullRequestAccessibleText(pr: {
  number: number;
  state: WorkspaceBoardPullRequestState;
  checks?: WorkspaceBoardCheckRollup;
}): string {
  const base = `Pull request ${pr.number}, ${pr.state}`;
  const checks = checkPresentation(pr.checks);
  return checks ? `${base}, ${checks.accessible}` : base;
}

export interface CheckPresentation {
  label: string;
  accessible: string;
  variant: "success" | "warning" | "error";
}

export function checkPresentation(
  checks: WorkspaceBoardCheckRollup | undefined,
): CheckPresentation | null {
  if (checks === "passing") {
    return { label: "Checks passed", accessible: "checks passing", variant: "success" };
  }
  if (checks === "failing") {
    return { label: "Checks failed", accessible: "checks failing", variant: "error" };
  }
  if (checks === "pending") {
    return { label: "Checks running", accessible: "checks running", variant: "warning" };
  }
  return null;
}

export function agentText(agent: NonNullable<WorkspaceBoardCardActivity["agent"]>): string {
  if (!agent.present) return "No agent running";
  const status = agent.status?.trim();
  return status ? `Agent ${status}` : "Agent present";
}

/** Whole-card text for screen readers; null when there is nothing to announce. */
export function activityAccessibleText(activity: WorkspaceBoardCardActivity): string | null {
  if (activity.state === "unavailable") return "Live status unavailable";
  const parts: string[] = [];
  if (activity.diff) parts.push(diffAccessibleText(activity.diff));
  if (activity.pullRequest) parts.push(pullRequestAccessibleText(activity.pullRequest));
  if (activity.agent) {
    const message = activity.agent.lastMessage?.trim();
    parts.push(message ? `${agentText(activity.agent)}: ${message}` : agentText(activity.agent));
  }
  return parts.length > 0 ? parts.join(". ") : null;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
