// What a Bot's computer call says, with no UI behind it, so the timeline can ask before drawing.
import { BOT_BROWSER_TOOL_NAME_PATTERN } from "@getpaseo/protocol/bots-compat-aliases";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";

export type BotsComputerCardStatus = "executing" | "running" | "completed" | "failed" | "canceled";
export function isBotsComputerTool(toolName: string): boolean {
  return new RegExp(
    `(?:^|__|[.:/])(?:${BOT_BROWSER_TOOL_NAME_PATTERN}|computer)_(?:navigate|read|snapshot|screenshot|click|type|key|scroll)$`,
  ).test(toolName);
}
export function unwrapComputerResult(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.structuredContent) return record.structuredContent;
  if (Array.isArray(record.content) && record.content.length === 1)
    return unwrapComputerResult(record.content[0]?.text);
  return value;
}
/**
 * The host refused a website credential change as the Owner's to do and returned
 * BOT_ACTION_CREDENTIAL_HANDOFF. The card is a client view of that refusal; it holds no
 * authority and the Bot still never types the password.
 */
export function botsCredentialHandoff(
  toolName: string,
  status: BotsComputerCardStatus,
  detail?: ToolCallDetail,
): { host?: string } | null {
  if (!isBotsComputerTool(toolName)) return null;
  // A host-refused action arrives as an error result, which providers report as completed or
  // failed. Only an unfinished or cancelled call has no answer to show yet.
  if (status === "executing" || status === "running" || status === "canceled") return null;
  const output = detail?.type === "unknown" ? unwrapComputerResult(detail.output) : null;
  if (!output || typeof output !== "object") return null;
  const record = output as Record<string, unknown>;
  if (record.code !== "BOT_ACTION_CREDENTIAL_HANDOFF") return null;
  const held = record.detail;
  if (!held || typeof held !== "object") return null;
  const entry = held as Record<string, unknown>;
  if (entry.status !== "owner_must_do") return null;
  const planned = entry.planned;
  const host =
    planned &&
    typeof planned === "object" &&
    typeof (planned as { host?: unknown }).host === "string"
      ? (planned as { host: string }).host
      : undefined;
  return host ? { host } : {};
}
