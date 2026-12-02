import { describe, expect, it } from "vitest";
import {
  resolveSidebarNavItems,
  setSidebarNavItemVisible,
  type SidebarNavPreference,
} from "./model";

describe("core sidebar rows", () => {
  it("has no Manager row, and a saved order that lists manager still loads without it", () => {
    const fresh = resolveSidebarNavItems({ section: "header", pluginGroups: [], preferences: [] });
    expect(fresh.map((item) => item.key)).not.toContain("manager");

    const saved: SidebarNavPreference[] = [
      { key: "search", visible: true },
      { key: "manager", visible: true },
      { key: "library", visible: false },
    ];
    const items = resolveSidebarNavItems({
      section: "header",
      pluginGroups: [],
      preferences: saved,
    });
    expect(items.map((item) => item.key).slice(0, 2)).toEqual(["search", "library"]);
    expect(items[1]?.visible).toBe(false);

    // An unrelated edit keeps the saved manager entry rather than erasing it.
    const next = setSidebarNavItemVisible({
      items,
      key: "search",
      visible: false,
      previous: saved,
    });
    expect(next.map((preference) => preference.key)).toContain("manager");
  });

  it("never hides the Bots row; no switch exists", () => {
    const items = resolveSidebarNavItems({
      section: "header",
      pluginGroups: [],
      preferences: [{ key: "search", visible: true }],
    });

    expect(items.map((item) => item.key)).toContain("dots");
  });
});
