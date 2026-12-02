// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";

/**
 * Whether the agents a person can actually start can use a connected MCP server.
 *
 * The answer comes from each provider's own `supportsMcpServers` capability, not from a
 * list maintained here. A provider that has not reported the capability yet is counted
 * as unknown rather than unsupported, so nothing claims a tool will not work on the
 * strength of missing data.
 *
 * The host has one capability bit per provider, not one per transport. Every row
 * therefore shares the same support story, and repeating it on each row is noise: the
 * page says it once. A row only speaks for itself when it genuinely differs, which today
 * means `alwaysLoad`, a Claude-only behaviour.
 */

export type McpSupportKind = "all" | "partial" | "none" | "unknown";

export interface McpSupportSummary {
  kind: McpSupportKind;
  /** Providers that can use a connected server, by display label. */
  supported: string[];
  /** Enabled providers that cannot, by display label. */
  unsupported: string[];
}

export function mcpSupportSummary(
  entries: readonly ProviderSnapshotEntry[] | undefined,
): McpSupportSummary {
  const enabled = (entries ?? []).filter((entry) => entry.enabled);
  if (enabled.length === 0) {
    return { kind: "unknown", supported: [], unsupported: [] };
  }

  const label = (entry: ProviderSnapshotEntry): string => entry.label ?? entry.provider;
  const supported = enabled.filter((entry) => entry.supportsMcpServers === true).map(label);
  const unsupported = enabled.filter((entry) => entry.supportsMcpServers === false).map(label);
  const unreported = enabled.filter((entry) => entry.supportsMcpServers === undefined).length;

  if (unreported > 0) return { kind: "unknown", supported, unsupported };
  if (unsupported.length === 0) return { kind: "all", supported, unsupported };
  if (supported.length === 0) return { kind: "none", supported, unsupported };
  return { kind: "partial", supported, unsupported };
}

/**
 * The page-level support note, as clauses. One note for the whole page: repeating it on
 * each row made every row carry the same sentence and buried the rows that differ.
 * Returned as clauses so each language can order and punctuate them, and rendered as
 * two sentences rather than one template with an awkward optional slot.
 */
export function mcpSupportNoteClauses(
  summary: McpSupportSummary,
): { key: string; values: Record<string, string> }[] {
  if (summary.kind === "unknown") return [];
  if (summary.kind === "none") {
    return [
      {
        key: "settings.aiAgents.tools.support.none",
        values: { agents: joinNames(summary.unsupported) },
      },
    ];
  }
  const clauses: { key: string; values: Record<string, string> }[] = [
    {
      key: "settings.aiAgents.tools.support.worksWith",
      values: { agents: joinNames(summary.supported) },
    },
  ];
  if (summary.unsupported.length > 0) {
    clauses.push({
      key: "settings.aiAgents.tools.support.exceptions",
      values: { agents: joinNames(summary.unsupported) },
    });
  }
  return clauses;
}

/**
 * A row's own caveat, or null when the page-level note already covers it. `alwaysLoad`
 * is honoured only by Claude, so a row that sets it behaves differently there, and that
 * is the one place a row may speak for itself.
 */
export function mcpRowSupportNote(row: { alwaysLoad: boolean }): string | null {
  return row.alwaysLoad ? "settings.aiAgents.tools.support.rowAlwaysLoad" : null;
}

/** "Claude, Codex and OpenCode" — no Oxford comma, and readable at a glance. */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
