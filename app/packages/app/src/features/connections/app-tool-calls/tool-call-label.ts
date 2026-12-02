import type { AgentMessage } from "@getpaseo/protocol/agent-message";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { readableToolName } from "./tool-name";

/** A tool call made through a connected app's own server, `amble-connector-<id>` (ADR-0161). */
export interface ConnectorToolCall {
  connectorId: string;
  tool: string;
}

const CONNECTOR_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NAME_FORMS = [
  // Claude Code and other MCP clients: `mcp__<server>__<tool>`. A client that rewrites `-` as
  // `_` in server names gives `mcp__amble_connector_google_drive__<tool>`.
  /^mcp__(amble[-_]connector[-_][a-z0-9_-]+?)__(.+)$/i,
  // Codex and Pi: `<server>.<tool>`; other namespaced forms use `/` or `:`.
  /^(amble-connector-[a-z0-9-]+)[.:/](.+)$/i,
  // OpenCode flat ids: `<server>_<tool>`. A connector id never contains `_`.
  /^(amble-connector-[a-z0-9-]+)_(.+)$/i,
];

export function parseConnectorToolName(name: string): ConnectorToolCall | null {
  const trimmed = name.trim();
  for (const form of NAME_FORMS) {
    const match = form.exec(trimmed);
    if (!match) continue;
    const connectorId = match[1]!
      .toLowerCase()
      .replace(/^amble[-_]connector[-_]/, "")
      .replace(/_/g, "-");
    const tool = match[2]!.trim();
    return CONNECTOR_ID.test(connectorId) && tool ? { connectorId, tool } : null;
  }
  return null;
}

/** Vendor spellings a word split cannot recover. Every other id reads as its words. */
const BRAND_SPELLING: Record<string, string> = {
  github: "GitHub",
  gitlab: "GitLab",
  hubspot: "HubSpot",
  onedrive: "OneDrive",
  onenote: "OneNote",
  sharepoint: "SharePoint",
  clickup: "ClickUp",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  paypal: "PayPal",
  servicenow: "ServiceNow",
  pagerduty: "PagerDuty",
  posthog: "PostHog",
};

/**
 * The app's name from its connector id alone, so a row reads the same with an older host or
 * without the catalogue: `google-drive` → "Google Drive", `github` → "GitHub".
 */
export function connectorAppName(connectorId: string): string {
  return connectorId
    .split("-")
    .filter(Boolean)
    .map((word) => BRAND_SPELLING[word] ?? `${word[0]!.toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

/**
 * "Gmail · Send email" for a connected app's tool call. Presentation only: the stored tool name,
 * the call, its detail and every approval prompt keep the exact server and tool.
 */
export function connectorToolCallLabel(input: {
  toolName: string;
  detail?: ToolCallDetail;
  agentMessage?: AgentMessage;
}): { connectorId: string; displayName: string } | null {
  if (input.agentMessage) return null;
  // A provider's own canonical detail (read, shell, fetch …) keeps its label.
  if (input.detail && input.detail.type !== "unknown") return null;
  const call = parseConnectorToolName(input.toolName);
  if (!call) return null;
  return {
    connectorId: call.connectorId,
    displayName: `${connectorAppName(call.connectorId)} · ${readableToolName(call.tool)}`,
  };
}
