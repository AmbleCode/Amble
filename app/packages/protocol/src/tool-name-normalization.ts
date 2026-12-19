// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { McpToolIdentity } from "./agent-types.js";

const TOOL_TOKEN_REGEX = /[a-z0-9]+/g;
const STANDARD_NAMESPACE_SEPARATOR_REGEX = /[.:/]/;

export const AMBLE_MCP_SERVER_NAME = "amble";

// COMPAT(amble-mcp-prefix): `paseo` (upstream) and `lyre` (v0.2.0-v0.2.4) are legacy
// names for the same server; retain through 2027-04-26, then retire only with an
// explicit migration, release notice and peer acceptance.
export const LEGACY_AMBLE_MCP_SERVER_NAMES = ["lyre", "paseo"] as const;

/** Keep the previous names reserved and readable for saved sessions/history. */
export function isAmbleMcpServerName(name: string): boolean {
  return (
    name === AMBLE_MCP_SERVER_NAME ||
    (LEGACY_AMBLE_MCP_SERVER_NAMES as readonly string[]).includes(name)
  );
}

function isAmbleToolNamespace(name: string): boolean {
  return (
    isAmbleMcpServerName(name) ||
    name.startsWith("amble_") ||
    name.startsWith("lyre_") ||
    name.startsWith("paseo_")
  );
}

export function normalizeToolName(name: string): string {
  return name.trim().toLowerCase();
}

export function tokenizeToolName(name: string): string[] {
  const normalized = normalizeToolName(name);
  return normalized.match(TOOL_TOKEN_REGEX) ?? [];
}

export function getToolLeafName(name: string): string | null {
  const tokens = tokenizeToolName(name);
  return tokens.length > 0 ? tokens[tokens.length - 1] : null;
}

export function isSpeakToolName(name: string): boolean {
  return getToolLeafName(name) === "speak";
}

export function isLikelyNamespacedToolName(name: string): boolean {
  const normalized = normalizeToolName(name);
  if (STANDARD_NAMESPACE_SEPARATOR_REGEX.test(normalized)) {
    return true;
  }
  if (!normalized.includes("__")) {
    return false;
  }

  // Keep `__` handling strict to avoid false positives on arbitrary custom names.
  const segments = normalized.split("__").filter((segment) => segment.length > 0);
  if (segments.length >= 3) {
    return true;
  }
  if (segments.length === 2 && segments[1].includes("_")) {
    return true;
  }
  return false;
}

function isPaseoServerName(server: string): boolean {
  return isAmbleToolNamespace(normalizeToolName(server));
}

/** `mcp` decides when the call carries it; the name is read for calls recorded without it. */
export function isPaseoToolName(name: string, mcp?: McpToolIdentity): boolean {
  const normalized = normalizeToolName(mcp ? mcp.tool : name);
  if (isSpeakToolName(normalized)) {
    return false;
  }
  return getPaseoToolLeafName(name, mcp) !== null;
}

export function getPaseoToolLeafName(name: string, mcp?: McpToolIdentity): string | null {
  if (mcp) {
    return isPaseoServerName(mcp.server) ? normalizeToolName(mcp.tool) : null;
  }
  const normalized = normalizeToolName(name);
  if (normalized.includes("__")) {
    const segments = normalized.split("__").filter((s) => s.length > 0);
    if (segments.length >= 3 && segments[0] === "mcp" && isPaseoServerName(segments[1])) {
      return segments.slice(2).join("__");
    }
    return null;
  }
  if (normalized.includes(".")) {
    const [firstSegment, ...rest] = normalized.split(".");
    return isPaseoServerName(firstSegment) ? rest.join(".") : null;
  }
  return null;
}

export function isLikelyExternalToolName(name: string): boolean {
  const normalized = normalizeToolName(name);
  if (!normalized) {
    return false;
  }
  if (isSpeakToolName(normalized)) {
    return true;
  }
  return isLikelyNamespacedToolName(normalized);
}
