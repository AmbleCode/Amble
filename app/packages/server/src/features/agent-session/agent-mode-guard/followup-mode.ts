import { AgentModeEscalationError } from "./guard.js";

export const CROSS_HOST_SESSION_MODE_DENIED = "CROSS_HOST_SESSION_MODE_DENIED";

/**
 * A follow-up from another agent must not carry a mode. The receiving host has no mode actor for
 * the sender, so the batch would be refused at dispatch, after the sender was told it was queued.
 * Refusing the message here names the problem to the sender and loses nothing.
 */
export function agentFollowupModeRefusal(input: {
  sourceAgentId?: string;
  sessionMode?: string;
}): string | null {
  if (!input.sourceAgentId || !input.sessionMode) return null;
  // Name the refused mode and the reason, in the same words the mode guard uses elsewhere, so the
  // sending agent can tell the person what to change. The prompt and its mode stay atomic: the
  // message is not delivered without the mode.
  const escalation = new AgentModeEscalationError(
    input.sessionMode,
    "the agent that sent it runs on another computer, and a mode change on this computer must come from the person",
  );
  return `${CROSS_HOST_SESSION_MODE_DENIED}: ${escalation.message} Send the message again without sessionMode.`;
}
