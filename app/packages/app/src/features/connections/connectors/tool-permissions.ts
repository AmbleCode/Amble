// Groups a connected app's reported tools into Read / Write / Destructive and maps each toggle
// to host-enforced `tool-approval-rules.json` deny entries on the exact underlying MCP tool names.
//
// Invariant: nothing here ever writes an `allow` rule. Turning a group or tool OFF adds a `deny`
// rule; turning it ON removes that `deny` rule, restoring the default ask-before-use behavior.
import type { ConnectorRow, ConnectorToolSummary } from "@getpaseo/protocol/connectors";
import type { ToolApprovalRuleEntry } from "@getpaseo/protocol/tool-approval-rules";

export type ToolPermissionCategory = "read" | "write" | "destructive";

export const TOOL_PERMISSION_CATEGORIES: readonly ToolPermissionCategory[] = [
  "read",
  "write",
  "destructive",
];

const DESTRUCTIVE_WORDS =
  /(?:^|[_.\-/])(delete|del|remove|rm|destroy|purge|trash|erase|drop|wipe|revoke|archive|unsubscribe|force[_-]?push|clear[_-]?all|terminate|kill)(?:$|[_.\-/])/i;

const WRITE_WORDS =
  /(?:^|[_.\-/])(create|add|new|insert|post|put|patch|update|edit|modify|set|write|save|send|reply|forward|draft|compose|move|rename|copy|upload|assign|invite|share|publish|approve|merge|comment|label|tag|star|mark|react|pin|trigger|run|execute|deploy|start|stop|restart|close|reopen|resolve|submit|charge|refund|pay|transfer|schedule|book)(?:$|[_.\-/])/i;

const READ_WORDS =
  /(?:^|[_.\-/])(get|list|ls|search|find|query|fetch|read|view|show|lookup|count|check|describe|inspect|export|download|history|status|stat|stats|freebusy|whoami|me|info|details|preview|verify|validate|ping|health|exists|head|cat)(?:$|[_.\-/])/i;

/**
 * Conservatively classifies one tool. Unknown tools default to `write`, never `read`.
 */
export function classifyConnectorTool(tool: ConnectorToolSummary): ToolPermissionCategory {
  if (tool.destructiveHint === true) return "destructive";
  const text = `${tool.name} ${tool.title ?? ""}`;
  if (DESTRUCTIVE_WORDS.test(text)) return "destructive";
  if (tool.readOnlyHint === true && !WRITE_WORDS.test(text)) return "read";
  if (WRITE_WORDS.test(text)) return "write";
  if (READ_WORDS.test(text)) return "read";
  return "write";
}

/**
 * Every managed MCP server name belonging to a connector row (default plus extra accounts).
 */
export function connectorServerNames(row: ConnectorRow): string[] {
  const names = new Set<string>();
  const accounts = row.account.accounts;
  if (accounts && accounts.length > 0) {
    for (const item of accounts) {
      if (item.serverName) names.add(item.serverName);
    }
  }
  if (names.size === 0) {
    names.add(`amble-connector-${row.definition.id}`);
  }
  return [...names];
}

/** The exact host-enforced rule keys covering one tool across all accounts of a connector. */
export function toolRuleKeys(serverNames: readonly string[], toolName: string): string[] {
  return serverNames.map((server) => `mcp__${server}__${toolName}`);
}

/** Builds a lookup of tool names explicitly denied by host rules for this connector. */
export function deniedToolsForConnector(
  rules: readonly ToolApprovalRuleEntry[],
  serverNames: readonly string[],
  tools: readonly ConnectorToolSummary[],
): Set<string> {
  const deniedKeys = new Set(
    rules.filter((entry) => entry.verb === "deny").map((entry) => entry.rule.toLowerCase()),
  );
  const denied = new Set<string>();
  for (const tool of tools) {
    const keys = toolRuleKeys(serverNames, tool.name);
    if (keys.length > 0 && keys.every((key) => deniedKeys.has(key.toLowerCase()))) {
      denied.add(tool.name);
    }
  }
  return denied;
}

export interface ToolPermissionGroupSummary {
  category: ToolPermissionCategory;
  tools: ConnectorToolSummary[];
  totalCount: number;
  enabledCount: number;
  /** True when at least one tool is not denied. */
  anyEnabled: boolean;
  /** True when every tool is enabled (none denied). */
  allEnabled: boolean;
  /** True when some tools are denied and some are enabled. */
  mixed: boolean;
}

export function groupToolsByPermission(
  tools: readonly ConnectorToolSummary[],
  deniedTools: ReadonlySet<string>,
): ToolPermissionGroupSummary[] {
  const buckets: Record<ToolPermissionCategory, ConnectorToolSummary[]> = {
    read: [],
    write: [],
    destructive: [],
  };
  for (const tool of tools) {
    buckets[classifyConnectorTool(tool)].push(tool);
  }
  return TOOL_PERMISSION_CATEGORIES.map((category) => {
    const list = buckets[category];
    const totalCount = list.length;
    const enabledCount = list.filter((tool) => !deniedTools.has(tool.name)).length;
    return {
      category,
      tools: list,
      totalCount,
      enabledCount,
      anyEnabled: enabledCount > 0,
      allEnabled: totalCount > 0 && enabledCount === totalCount,
      mixed: enabledCount > 0 && enabledCount < totalCount,
    };
  });
}
