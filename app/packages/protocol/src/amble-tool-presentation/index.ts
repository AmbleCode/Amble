// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { McpToolIdentity, ToolCallDetail } from "../agent-types.js";
import { getAmbleToolLeafName, isAmbleToolName } from "../tool-name-normalization.js";
import { getAmbleToolEntry, AMBLE_TOOL_CATALOG, type AmbleToolName } from "./catalog.js";
import { toSummaryText } from "./summary-text.js";

export { legacyAgentNotificationToolCall } from "./agent-message.js";
export {
  buildAmbleToolDetailSections,
  type AmbleToolDetailField,
  type AmbleToolDetailSection,
} from "./detail-sections.js";
export { MAX_SUMMARY_CHARS } from "./summary-text.js";
export type { AmbleToolName };

export interface AmbleToolDisplayInput {
  toolName: string;
  mcp?: McpToolIdentity;
  detail: ToolCallDetail;
  /** Title of the agent named by the call's `agentId`, when the caller knows it. */
  targetAgentTitle?: string;
}

export interface AmbleToolDisplay {
  displayName: string;
  summary?: string;
}

export const AMBLE_TOOL_NAMES = Object.keys(AMBLE_TOOL_CATALOG) as readonly AmbleToolName[];

/** Returns null for tools outside the Amble namespace. */
export function buildAmbleToolDisplay(input: AmbleToolDisplayInput): AmbleToolDisplay | null {
  // Canonical details own internal lifecycle rows such as worktree setup.
  if (input.detail.type !== "unknown") return null;
  const leafName = ambleLeafName(input.toolName, input.mcp);
  if (!leafName) return null;
  const entry = getAmbleToolEntry(leafName);
  if (!entry) return { displayName: humanizeLeafName(leafName) };

  const toolInput = readToolInput(input.detail);
  const targetAgent = input.targetAgentTitle ?? readString(toolInput.agentId);
  const summary = formatContext(entry.context?.(toolInput, targetAgent, input.detail.output));
  return { displayName: entry.label, ...(summary ? { summary } : {}) };
}

/** A semantic action label for summaries, sharing the tool presentation catalog. */
export function getAmbleToolActionLabel(toolName: string, mcp?: McpToolIdentity): string | null {
  const leafName = ambleLeafName(toolName, mcp);
  if (!leafName) return null;
  return getAmbleToolEntry(leafName)?.completedLabel ?? humanizeLeafName(leafName);
}

/** The agent an Amble call acts on, so callers can resolve its title. */
export function getAmbleToolTargetAgentId(
  toolName: string,
  detail: ToolCallDetail | undefined,
  mcp?: McpToolIdentity,
): string | null {
  if (!detail || !ambleLeafName(toolName, mcp)) return null;
  return readString(readToolInput(detail).agentId) ?? null;
}

function ambleLeafName(toolName: string, mcp: McpToolIdentity | undefined): string | null {
  if (isAmbleToolName(toolName, mcp)) return getAmbleToolLeafName(toolName, mcp);
  if (mcp) return null;
  const normalized = toolName.trim().toLowerCase();
  // Flat ids from the OpenCode bridge: `amble_<leaf>`, or the `lyre_`/`paseo_` names of
  // earlier builds (COMPAT(amble-tool-prefix), remove after 2027-04-26).
  const flat = /^(?:amble|lyre|paseo)_(?!_)(.+)$/.exec(normalized);
  return flat ? flat[1] : null;
}

function readToolInput(detail: ToolCallDetail): Readonly<Record<string, unknown>> {
  if (detail.type !== "unknown") return {};
  const value = detail.input;
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function formatContext(value: unknown): string | undefined {
  if (typeof value === "string") return toSummaryText(value);
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const [first, ...rest] = value;
    const head = typeof first === "string" ? toSummaryText(first) : undefined;
    if (!head) return undefined;
    return rest.length > 0 ? `${head} +${rest.length}` : head;
  }
  return undefined;
}

function humanizeLeafName(leafName: string): string {
  const sentence = leafName
    .replace(/[._-]+/g, " ")
    .trim()
    .toLowerCase();
  return `${sentence[0]?.toUpperCase() ?? ""}${sentence.slice(1)}`;
}
