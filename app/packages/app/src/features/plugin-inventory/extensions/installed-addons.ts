import type { PluginListItem } from "@getpaseo/protocol/messages";
import type { BuiltExtension } from "./built-catalog";

/**
 * A catalogue entry for an add-on the computer reports but the catalogue does not list
 * (a bundled add-on, or one installed by hand). Only what the host knows is filled in.
 */
export function synthesizeInstalledAddon(plugin: PluginListItem): BuiltExtension {
  return {
    id: plugin.id,
    category: "addon",
    name: plugin.name ?? plugin.id,
    version: "",
    directory: plugin.path,
    license: "",
    summary: plugin.description ?? "",
    status: "source",
    reason: "",
    requirements: [],
    setup: [],
    synthesized: true,
  };
}

/** Curated = catalogue entries plus installed add-ons they do not list, deduped by id. */
export function mergeInstalledAddons(
  catalog: readonly BuiltExtension[],
  plugins: readonly PluginListItem[] | undefined,
): BuiltExtension[] {
  const known = new Set(catalog.map((entry) => entry.id));
  const extra: BuiltExtension[] = [];
  for (const plugin of plugins ?? []) {
    if (plugin.category !== "addon" || known.has(plugin.id)) continue;
    known.add(plugin.id);
    extra.push(synthesizeInstalledAddon(plugin));
  }
  return [...catalog, ...extra];
}
