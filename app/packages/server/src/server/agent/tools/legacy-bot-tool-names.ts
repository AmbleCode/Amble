import { LEGACY_BOT_TOOL_NAMES } from "@getpaseo/protocol/bots-compat-aliases";
import type { PaseoToolCatalog, PaseoToolDefinition } from "./types.js";

/**
 * COMPAT(botToolNames): added in v0.1.11, remove after 2027-05-07. The former agent tools became
 * Bots tools; the table of former names lives in the protocol compat alias module. Saved prompts, older apps and older skill text still name the old
 * tools, so a call by an old name resolves to its new tool. The old names are never listed.
 *
 * Resolution happens before the catalog dispatches, so every name-keyed gate (responsibility
 * dispatch, managed-session creation, Slack channel profile) sees the new name and the old
 * name can never skip one. An old name widens nothing: it reaches the new tool only when the
 * caller's catalog already has that tool.
 */
export { LEGACY_BOT_TOOL_NAMES };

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
