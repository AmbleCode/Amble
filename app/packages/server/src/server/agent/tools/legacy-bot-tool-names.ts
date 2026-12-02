import type { PaseoToolCatalog, PaseoToolDefinition } from "./types.js";

/**
 * COMPAT(botToolNames): added in v0.1.11, remove after 2027-05-07. The Song and Chords agent
 * tools became Bots tools. Saved prompts, older apps and older skill text still name the old
 * tools, so a call by an old name resolves to its new tool. The old names are never listed.
 *
 * Resolution happens before the catalog dispatches, so every name-keyed gate (responsibility
 * dispatch, managed-session creation, Slack channel profile) sees the new name and the old
 * name can never skip one. An old name widens nothing: it reaches the new tool only when the
 * caller's catalog already has that tool.
 */
export const LEGACY_BOT_TOOL_NAMES: Readonly<Record<string, string>> = {
  create_song_agent: "create_bot",
  list_song_agents: "list_bots",
  list_chords_bots: "list_bot_assignments",
  assign_chords_bot: "assign_bot",
  remove_chords_bot: "remove_bot",
  handoff_to_chords_bot: "handoff_to_bot",
  search_chords_history: "search_bot_history",
  manage_chords_project: "manage_bots_project",
  manage_chords_space: "manage_bots_space",
  get_chords_runtime: "get_bots_runtime",
  set_chords_runtime_paused: "set_bots_runtime_paused",
  get_chords_approval: "get_bots_approval",
  get_chords_computer: "get_bot_computer",
  set_chords_computer_grant: "set_bot_computer_grant",
  read_song_knowledge: "read_bot_knowledge",
  recall_song_memories: "recall_bot_memories",
  record_song_research: "record_bot_research",
  read_song_research: "read_bot_research",
  search_song_public_sources: "search_bot_public_sources",
  read_song_public_sources: "read_bot_public_sources",
  propose_song_learning: "propose_bot_learning",
  read_song_learning_evidence: "read_bot_learning_evidence",
  list_song_connections: "list_bot_connections",
  list_song_connection_tools: "list_bot_connection_tools",
  describe_song_connection_tool: "describe_bot_connection_tool",
  prepare_song_connection_action: "prepare_bot_connection_action",
  prepare_song_connection_resource: "prepare_bot_connection_resource",
  get_song_connection_action: "get_bot_connection_action",
  run_song_connection_action: "run_bot_connection_action",
  create_song_responsibility: "create_bot_responsibility",
  list_song_responsibilities: "list_bot_responsibilities",
  report_song_responsibility: "report_bot_responsibility",
  check_song_responsibility_sources: "check_bot_responsibility_sources",
  schedule_song_responsibility_wake: "schedule_bot_responsibility_wake",
  get_song_monitor_effect_state: "get_bot_monitor_effect_state",
};

const FORMER_NAMES: ReadonlyMap<string, string> = new Map(
  Object.entries(LEGACY_BOT_TOOL_NAMES).map(([former, current]) => [current, former]),
);

/** The current tool name for a call, or the name unchanged when it is not a former Bots tool. */
export function canonicalBotToolName(name: string): string {
  return Object.hasOwn(LEGACY_BOT_TOOL_NAMES, name) ? LEGACY_BOT_TOOL_NAMES[name]! : name;
}

/**
 * Notes the former name on the tool itself. The catalog's own map is reused, not copied, so a
 * tool is registered exactly once (a copy re-registers every name).
 */
function noteFormerName(tool: PaseoToolDefinition): void {
  const former = FORMER_NAMES.get(tool.name);
  if (!former) return;
  const note = ` Formerly ${former}.`;
  // Lets tool search and a model reading older text connect the old name to this tool.
  if (!tool.description.endsWith(note)) tool.description = `${tool.description}${note}`;
}

/**
 * Lists only the current names, notes each former name in its tool's description, and resolves
 * a former name to its tool for `getTool` and `executeTool`.
 */
export function withLegacyBotToolNames(catalog: PaseoToolCatalog): PaseoToolCatalog {
  for (const tool of catalog.tools.values()) noteFormerName(tool);
  return {
    tools: catalog.tools,
    getTool: (name) => catalog.getTool(canonicalBotToolName(name)),
    executeTool: (name, input, context) =>
      catalog.executeTool(canonicalBotToolName(name), input, context),
  };
}
