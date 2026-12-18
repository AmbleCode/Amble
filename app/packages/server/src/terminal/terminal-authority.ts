// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { TerminalActivity } from "@getpaseo/protocol/terminal-activity";
import { isSameOrDescendantPath } from "../server/path-utils.js";
import type { TerminalActivityExplain } from "./terminal-activity-explain.js";

export const TERMINAL_WORKSPACE_DENIED = "TERMINAL_WORKSPACE_DENIED";
export const TERMINAL_WAITING_FOR_APPROVAL = "TERMINAL_WAITING_FOR_APPROVAL";
export const TERMINAL_VIEWER_READ_ONLY = "TERMINAL_VIEWER_READ_ONLY";
export const TERMINAL_READ_ONLY_MODE = "TERMINAL_READ_ONLY_MODE";

export interface TerminalAuthorityTarget {
  id: string;
  cwd: string;
  workspaceId?: string | null;
  getActivity?(): TerminalActivity | null;
}

export interface AgentWorkspaceAuthority {
  workspaceId?: string | null;
  cwd: string;
}

export function assertTerminalWithinAgentWorkspace(input: {
  terminal: TerminalAuthorityTarget;
  agent: AgentWorkspaceAuthority;
  workspaceCwd?: string | null;
}): void {
  const { terminal, agent } = input;
  if (!agent.workspaceId) {
    throw new Error(
      `${TERMINAL_WORKSPACE_DENIED}: Agent has no workspace authority for terminal ${terminal.id}.`,
    );
  }
  if (terminal.workspaceId !== agent.workspaceId) {
    throw new Error(
      `${TERMINAL_WORKSPACE_DENIED}: Terminal ${terminal.id} is outside this agent's workspace authority.`,
    );
  }
  const root = input.workspaceCwd?.trim() || agent.cwd;
  if (!isSameOrDescendantPath(root, terminal.cwd)) {
    throw new Error(
      `${TERMINAL_WORKSPACE_DENIED}: Terminal ${terminal.id} working directory is outside this agent's workspace authority.`,
    );
  }
}

export function terminalIsWaitingForHumanApproval(
  terminal: Pick<TerminalAuthorityTarget, "getActivity">,
): boolean {
  const activity = terminal.getActivity?.();
  if (!activity) return false;
  return activity.attentionReason === "needs_input" || activity.state === "attention";
}

/**
 * `live` is the screen as it reads now. The activity flag alone is not enough: focusing a terminal
 * clears it while the prompt is still on screen, and the detector only reports changes.
 */
export function assertTerminalNotWaitingForHumanApproval(
  terminal: TerminalAuthorityTarget,
  live?: TerminalActivityExplain | null,
): void {
  if (!terminalIsWaitingForHumanApproval(terminal) && live?.detection?.state !== "blocked") return;
  throw new Error(
    `${TERMINAL_WAITING_FOR_APPROVAL}: Terminal ${terminal.id} is waiting on a human approval or input; it will not be typed into until that is answered.`,
  );
}
