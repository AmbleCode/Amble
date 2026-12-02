import type { PluginListItem } from "@getpaseo/protocol/messages";

/** Presentation-only plugin type. Runtime authority is unchanged. */
export type PluginKindFilter = "all" | "tool" | "interface";
export type PluginPrimaryKind = Exclude<PluginKindFilter, "all"> | "unknown";

/**
 * A tool extension that also contributes UI still reads as a Tool extension.
 * This keeps one primary label per row while the details sheet can list both.
 */
export function primaryPluginKind(plugin: Pick<PluginListItem, "kinds">): PluginPrimaryKind {
  if (plugin.kinds?.includes("tool")) return "tool";
  if (plugin.kinds?.includes("interface")) return "interface";
  return "unknown";
}

export function matchesPluginKind(
  plugin: Pick<PluginListItem, "kinds">,
  filter: PluginKindFilter,
): boolean {
  if (filter === "all") return true;
  return primaryPluginKind(plugin) === filter;
}

export function matchesPluginCategory(
  plugin: Pick<PluginListItem, "category">,
  showAddons: boolean,
): boolean {
  if (showAddons) return plugin.category === "addon";
  return plugin.category !== "addon";
}

export function pluginKindLabelKey(kind: PluginPrimaryKind): string {
  if (kind === "tool") return "settings.plugins.types.tool";
  if (kind === "interface") return "settings.plugins.types.interface";
  return "settings.plugins.types.unknown";
}
