/**
 * View-state for ADR-0158 and ADR-0165 on the client: which note to show, and what an approval prompt says.
 * Pure and transport-free. The rows mirror the host's `ActiveAgentSession`; nothing here can approve,
 * start or capture anything. Approval and stop go through the host, which re-checks Owner authority.
 */
export interface AgentDesktopSessionRow {
  sessionId: string;
  agentId: string;
  /** Display name of the agent, when the caller could resolve one. */
  agentName?: string;
  screenId: string;
  screenLabel?: string;
  state: "pending" | "active";
  requestedAtMs: number;
  /** The session may click and type, or approving it would allow that. */
  control?: boolean;
}

/** The host expires an unanswered request after this long (see the host README). */
export const APPROVAL_WINDOW_MS = 2 * 60 * 1000;

export interface AgentDesktopCalloutText {
  title: string;
  description: string;
}

/** A cross-host agent is named `serverId:agentId` by the host that owns the screen (ADR-0158). */
const agentLabel = (row: AgentDesktopSessionRow): string =>
  row.agentName?.trim() ||
  (row.agentId.includes(":") ? "An agent on another computer" : "An agent");
/** Mid-sentence subject: a name as written, otherwise the generic label in lower case. */
const agentSubject = (row: AgentDesktopSessionRow): string =>
  row.agentName?.trim() || agentLabel(row).replace(/^A/, "a");
const screenLabel = (row: AgentDesktopSessionRow): string => row.screenLabel?.trim() || "a screen";

/** Pending requests that can still be answered, oldest first. Expired ones are the host's to settle. */
export function pendingApprovals(
  rows: readonly AgentDesktopSessionRow[],
  nowMs: number,
): AgentDesktopSessionRow[] {
  return rows
    .filter((row) => row.state === "pending" && nowMs - row.requestedAtMs < APPROVAL_WINDOW_MS)
    .sort((a, b) => a.requestedAtMs - b.requestedAtMs);
}

export function activeSessions(rows: readonly AgentDesktopSessionRow[]): AgentDesktopSessionRow[] {
  return rows.filter((row) => row.state === "active");
}

/** The always-visible indication that an agent is looking at or using this computer's screen. */
export function agentDesktopCalloutText(
  rows: readonly AgentDesktopSessionRow[],
  computerName: string,
): AgentDesktopCalloutText | undefined {
  const active = activeSessions(rows);
  if (active.length === 0) return undefined;
  const first = active[0]!;
  const controlling = active.filter((row) => row.control);
  if (controlling.length > 0) {
    if (active.length === 1) {
      return {
        title: `${agentLabel(first)} is controlling ${computerName}`,
        description: `It can see ${screenLabel(first)}, click and type. You can stop it at any time.`,
      };
    }
    return {
      title: `${active.length} agents are using ${computerName}`,
      description:
        "They can see the screen, and at least one can click and type. You can stop any of them.",
    };
  }
  if (active.length === 1) {
    return {
      title: `${agentLabel(first)} is viewing ${computerName}`,
      description: `It can see ${screenLabel(first)} as still images. It cannot click or type. You can stop it at any time.`,
    };
  }
  return {
    title: `${active.length} agents are viewing ${computerName}`,
    description:
      "They can see the screen as still images. They cannot click or type. You can stop any of them.",
  };
}

export interface AgentDesktopApprovalCopy {
  title: string;
  body: string;
  approveLabel: string;
  denyLabel: string;
}

/** Names the agent, the computer, the scope and the expiry, as ADR-0158 requires of an approval. */
export function agentDesktopApprovalCopy(
  row: AgentDesktopSessionRow,
  computerName: string,
): AgentDesktopApprovalCopy {
  if (row.control) {
    return {
      title: `Let ${agentSubject(row)} control ${computerName}?`,
      body:
        `It will be able to see ${screenLabel(row)}, click and type as you for up to 30 minutes. ` +
        "This approval covers this one session only. " +
        "If you do nothing, the request expires in 2 minutes.",
      approveLabel: "Allow control",
      denyLabel: "Don't allow",
    };
  }
  return {
    title: `Let ${agentSubject(row)} view ${computerName}?`,
    body:
      `It will be able to see ${screenLabel(row)} as still images for up to 30 minutes. ` +
      "It cannot click or type. This approval covers this one session only. " +
      "If you do nothing, the request expires in 2 minutes.",
    approveLabel: "Allow viewing",
    denyLabel: "Don't allow",
  };
}

const POLL_MS = 3000;
const MAX_BACKOFF_MS = 60_000;

/** Poll delay: steady while the host answers, then doubling after failures (older hosts lack the message). */
export function nextAgentDesktopPollDelay(failures: number): number {
  return failures <= 0 ? POLL_MS : Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** Math.min(failures, 5));
}
