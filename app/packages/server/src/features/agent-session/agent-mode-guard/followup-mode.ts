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
  return (
    `${CROSS_HOST_SESSION_MODE_DENIED}: A message sent to an agent on another computer cannot ` +
    "change its mode. Change the mode in that agent's conversation, then send the message again " +
    "without sessionMode."
  );
}
