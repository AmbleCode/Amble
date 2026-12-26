// Based on hermes-agent apps/desktop/src/lib/connector-tools.ts (`connectorOutcomeUnknown`), MIT.
// Hermes keys the row on the one code its backend uses for "sent, no answer showed how it ended".
// Amble's owner of that decision is the Bots connections action ledger, which stamps
// BOT_CONNECTIONS_UNKNOWN on an action that was running when the host lost it. This reads that
// code and nothing else, so a result is never classified a second time on the client.
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { parseConnectorToolName } from "./tool-call-label";

/** The code a connected-app action fails under when it may already have run in the app. */
export const CONNECTOR_OUTCOME_UNKNOWN_CODE = "BOT_CONNECTIONS_UNKNOWN";

const ACTION_TOOL_NAME = /(?:^|[._:/]|__)run_bot_connection_action$/;

function isAppActionTool(toolName: string): boolean {
  const name = toolName.trim();
  return ACTION_TOOL_NAME.test(name) || parseConnectorToolName(name) !== null;
}

function carriesCode(value: unknown, depth = 0): boolean {
  if (typeof value === "string") return value.includes(CONNECTOR_OUTCOME_UNKNOWN_CODE);
  if (!value || typeof value !== "object" || depth > 4) return false;
  return Object.values(value as Record<string, unknown>).some((child) =>
    carriesCode(child, depth + 1),
  );
}

/**
 * True for a failed call to a connected app that was sent and whose end is not known, so it may
 * already have happened there. Every other failure stays a plain error row.
 */
export function connectorOutcomeUnknown(input: {
  toolName: string;
  status: string;
  error?: unknown;
  detail?: ToolCallDetail;
}): boolean {
  if (input.status !== "failed" || !isAppActionTool(input.toolName)) return false;
  if (carriesCode(input.error)) return true;
  return input.detail?.type === "unknown" && carriesCode(input.detail.output);
}
