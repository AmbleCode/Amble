import { describe, expect, it } from "vitest";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { builtExtensions } from "./built-catalog";
import { mergeInstalledAddons, synthesizeInstalledAddon } from "./installed-addons";

function plugin(id: string, patch: Partial<PluginListItem> = {}): PluginListItem {
  return { id, path: `/p/${id}`, enabled: true, status: "running", category: "addon", ...patch };
}

describe("mergeInstalledAddons", () => {
  it("adds installed add-ons the catalogue lacks and dedupes by id", () => {
    const known = builtExtensions.find((entry) => entry.category === "addon")!;
    const merged = mergeInstalledAddons(builtExtensions, [
      plugin(known.id),
      plugin("only-installed", { name: "Only Installed", description: "Here" }),
      plugin("only-installed"),
    ]);
    expect(merged.filter((entry) => entry.id === known.id)).toHaveLength(1);
    expect(merged.find((entry) => entry.id === known.id)).toBe(known);
    const extra = merged.filter((entry) => entry.id === "only-installed");
    expect(extra).toHaveLength(1);
    expect(extra[0]).toMatchObject({
      name: "Only Installed",
      summary: "Here",
      category: "addon",
      synthesized: true,
    });
    expect(merged).toHaveLength(builtExtensions.length + 1);
  });

  it("ignores plugins that are not add-ons and falls back to the id", () => {
    const merged = mergeInstalledAddons([], [plugin("tool", { category: "plugin" })]);
    expect(merged).toEqual([]);
    expect(synthesizeInstalledAddon(plugin("x")).name).toBe("x");
  });
});
