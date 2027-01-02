import { currentLabelKey } from "@getpaseo/protocol/amble-labels";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { BOT_CALL_REQUEST_LABEL } from "../../features/agent-session/bots/call-request/index.js";

/**
 * Labels the host publishes and agents may not rewrite through agent tools. The Chords descriptor and
 * the parent link decide which agents are barred from writing the workspace's `.lyre/` folder, so an
 * agent that could edit them could lift its own restriction.
 */
export const AGENT_RESERVED_LABELS: readonly string[] = [
  BOT_AGENT_DESCRIPTOR_LABEL,
  PARENT_AGENT_ID_LABEL,
  BOT_CALL_REQUEST_LABEL,
];

/**
 * The labels an agent or app asked for, without the ones that say "this is a Bot's chat" or "this
 * Bot is calling". Only the host writes those, so every outside create, import and update passes
 * through here; otherwise a new agent could carry a real Bot's identity and ring the Owner's phone.
 * An update may still mark a call request handled. The parent link is not filtered: callers
 * legitimately set and clear it.
 */
export function withoutHostOnlyLabels(
  labels: Record<string, string>,
  operation?: "update",
): Record<string, string>;
export function withoutHostOnlyLabels(
  labels: Record<string, string> | undefined,
  operation?: "update",
): Record<string, string> | undefined;
export function withoutHostOnlyLabels(
  labels: Record<string, string> | undefined,
  operation?: "update",
): Record<string, string> | undefined {
  if (!labels) return labels;
  return Object.fromEntries(
    Object.entries(labels).filter(
      ([key, value]) =>
        key !== BOT_AGENT_DESCRIPTOR_LABEL &&
        (key !== BOT_CALL_REQUEST_LABEL ||
          (operation === "update" && value.startsWith("handled:"))),
    ),
  );
}

export function assertNoReservedAgentLabels(labels: Record<string, string> | undefined): void {
  if (
    labels &&
    Object.keys(labels).some((key) => AGENT_RESERVED_LABELS.includes(currentLabelKey(key)))
  )
    throw new Error("AGENT_LABEL_RESERVED: that label is managed by Amble.");
}
