/** Channel tools cannot create agents, shells, schedules, approvals or unrestricted network calls. */
export const SONG_SLACK_TOOL_NAMES = new Set([
  "list_authorized_spaces",
  "list_space_pages",
  "read_space_page",
  "create_space_page",
  "edit_space_page",
  "get_space_page_review",
  "record_bot_research",
  "read_bot_knowledge",
  "read_bot_research",
  "recall_bot_memories",
  "propose_bot_learning",
  "read_bot_public_sources",
  "search_bot_public_sources",
  "list_bot_connections",
  "list_bot_connection_tools",
  "describe_bot_connection_tool",
  "prepare_bot_connection_action",
  "prepare_bot_connection_resource",
  "run_bot_connection_action",
  "get_bot_connection_action",
  "copilotkit_load_skill",
  "copilotkit_read_skill_file",
]);

interface Options {
  tools?: unknown;
  allowedTools?: string[];
  mcpServers?: Record<string, unknown>;
  strictMcpConfig?: boolean;
  settingSources?: unknown[];
  agents?: Record<string, unknown>;
  hooks?: Record<string, unknown>;
  permissionMode?: string;
  allowDangerouslySkipPermissions?: boolean;
  extraArgs?: Record<string, string | null>;
  plugins?: unknown[];
  settings?: unknown;
}
export function applyBotsSlackToolProfile<T extends Options>(options: T, enabled: boolean): T {
  if (!enabled) return options;
  const gateway = options.mcpServers?.amble;
  if (!gateway) throw new Error("SONG_SLACK_TOOLS_GATEWAY_UNAVAILABLE");
  return {
    ...options,
    tools: [],
    allowedTools: [...SONG_SLACK_TOOL_NAMES].map((name) => `mcp__amble__${name}`),
    mcpServers: { amble: gateway },
    strictMcpConfig: true,
    settingSources: [],
    agents: {},
    hooks: {},
    permissionMode: "default",
    allowDangerouslySkipPermissions: false,
    extraArgs: {},
    plugins: [],
    settings: { disableAllHooks: true },
  };
}
export function verifyBotsSlackToolProfile(options: Options): boolean {
  const allowed = new Set([...SONG_SLACK_TOOL_NAMES].map((name) => `mcp__amble__${name}`));
  return (
    Array.isArray(options.tools) &&
    options.tools.length === 0 &&
    options.allowedTools?.length === allowed.size &&
    new Set(options.allowedTools).size === allowed.size &&
    options.allowedTools.every((name) => allowed.has(name)) &&
    options.strictMcpConfig === true &&
    Object.keys(options.mcpServers ?? {}).length === 1 &&
    !!options.mcpServers?.amble &&
    noNativeOverrides(options)
  );
}
function noNativeOverrides(options: Options): boolean {
  return (
    options.settingSources?.length === 0 &&
    Object.keys(options.agents ?? {}).length === 0 &&
    Object.keys(options.hooks ?? {}).length === 0 &&
    options.permissionMode === "default" &&
    options.allowDangerouslySkipPermissions === false &&
    Object.keys(options.extraArgs ?? {}).length === 0 &&
    options.plugins?.length === 0 &&
    JSON.stringify(options.settings) === JSON.stringify({ disableAllHooks: true })
  );
}
