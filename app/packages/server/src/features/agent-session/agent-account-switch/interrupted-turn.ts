import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { RESTART_RECOVERY_FAILED } from "../../../server/agent/restart-recovery/contracts.js";

/** How a failed turn is recorded in a chat's history. */
export const SYSTEM_ERROR_PREFIX = "[System Error]";

/** Sent once, as host context, to the connection a person picked for a cut off chat. */
export const SWITCH_CONTINUE_PROMPT =
  "<paseo-system>\n" +
  "This chat was moved to another connection or model after its last request failed. Continue " +
  "the interrupted request from where it stopped, without repeating work that already finished. " +
  "Before changing, sending or publishing anything, check whether that step already happened; " +
  "if you cannot tell, ask first. If the request never started, answer the last message in this " +
  "chat. Provider subagents cannot be resumed; re-check any you started. Keep all permission " +
  "requirements, and ask again for any approval that was still open.\n" +
  "</paseo-system>";

/**
 * Whether the chat's last turn failed (a spent limit, a crashed provider) rather than finishing or
 * being stopped by the person. `lastError` alone is not enough: a switch that itself failed leaves
 * one on a chat whose reply had finished.
 */
export function lastTurnWasCutOff(
  lastError: string | undefined,
  rows: readonly { item: AgentTimelineItem }[],
): boolean {
  if (!lastError) return false;
  if (lastError.startsWith(RESTART_RECOVERY_FAILED)) return true;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const { item } = rows[index];
    if (item.type === "user_message") return true;
    if (item.type === "assistant_message") return item.text.startsWith(SYSTEM_ERROR_PREFIX);
  }
  return false;
}
