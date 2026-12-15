/**
 * View-state for ADR-0158 on the client: which note to show, and what an approval prompt says.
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
  /** Agent control of this session (ADR-0165); absent while it only views. */
  control?: {
    state: "pending" | "active";
    holder: "agent" | "human" | "paused";
    expiresAtMs: number;
  };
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

/** The always-visible indication that an agent is looking at this computer's screen. */
export function agentDesktopCalloutText(
  rows: readonly AgentDesktopSessionRow[],
  computerName: string,
): AgentDesktopCalloutText | undefined {
  // A session with control has its own, stronger note.
  const active = activeSessions(rows).filter((row) => row.control?.state !== "active");
  if (active.length === 0) return undefined;
  const first = active[0]!;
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

export type AgentDesktopControlAction = "take-over" | "pause" | "hand-back" | "stop";

export interface AgentDesktopControlNote {
  sessionId: string;
  title: string;
  description: string;
  actions: readonly { action: AgentDesktopControlAction; label: string }[];
}

/** The note shown for as long as an agent holds a control grant (ADR-0165). */
export function agentDesktopControlNote(
  rows: readonly AgentDesktopSessionRow[],
  computerName: string,
): AgentDesktopControlNote | undefined {
  const row = activeSessions(rows).find((entry) => entry.control?.state === "active");
  if (!row?.control) return undefined;
  const stop = { action: "stop", label: "Stop" } as const;
  const handBack = { action: "hand-back", label: "Hand back" } as const;
  if (row.control.holder === "agent") {
    return {
      sessionId: row.sessionId,
      title: `${agentLabel(row)} is controlling ${computerName}`,
      description: `It can click and type on ${screenLabel(row)}.`,
      actions: [
        { action: "take-over", label: "Take over" },
        { action: "pause", label: "Pause" },
        stop,
      ],
    };
  }
  const paused = row.control.holder === "paused";
  return {
    sessionId: row.sessionId,
    title: paused ? "Agent control paused" : `You have control of ${computerName}`,
    description: `${agentLabel(row)} waits until you hand it back and stop using the computer.`,
    actions: [handBack, stop],
  };
}

/** Control requests waiting for an answer. The host drops them when they expire. */
export function pendingControls(rows: readonly AgentDesktopSessionRow[]): AgentDesktopSessionRow[] {
  return activeSessions(rows).filter((row) => row.control?.state === "pending");
}

/** The second approval: it says in plain words what control allows. */
export function agentDesktopControlApprovalCopy(
  row: AgentDesktopSessionRow,
  computerName: string,
): AgentDesktopApprovalCopy {
  return {
    title: `Let ${agentSubject(row)} control ${computerName}?`,
    body:
      `It can click and type as you on ${screenLabel(row)} for up to 10 minutes, ` +
      "including anywhere you could enter passwords or payments. " +
      "Anyone using that computer takes control back.",
    approveLabel: "Allow control",
    denyLabel: "Don't allow",
  };
}

const POLL_MS = 3000;
const MAX_BACKOFF_MS = 60_000;

/** Poll delay: steady while the host answers, then doubling after failures (older hosts lack the message). */
export function nextAgentDesktopPollDelay(failures: number): number {
  return failures <= 0 ? POLL_MS : Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** Math.min(failures, 5));
}
