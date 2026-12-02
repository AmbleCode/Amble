/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from "vitest";
import type { InstalledPlugin } from "@/plugins/types";

vi.mock("@/plugins/settings", () => ({ PluginSettingsContent: () => null }));
vi.mock("@/plugins/registry", () => ({ useInstalledPlugins: () => [] }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));

import { routingTabsFromPlugins } from "./plugin-routing-tabs";

function plugin(
  id: string,
  serverId: string,
  screens: Array<Record<string, unknown> & { id: string; title: string }>,
): InstalledPlugin {
  return {
    id,
    serverId,
    locale: "en",
    i18n: { resolve: (text: string) => text },
    settingsScreens: screens,
  } as unknown as InstalledPlugin;
}

describe("routingTabsFromPlugins", () => {
  it("lists only screens placed on the routing page, for the requested computer", () => {
    const tabs = routingTabsFromPlugins(
      [
        plugin("acme", "a", [
          { id: "gateway", title: "Gateway", placement: { page: "ai.routing" } },
          { id: "legacy", title: "Legacy", routingTab: true },
          { id: "plain", title: "Plain" },
        ]),
        plugin("other", "b", [{ id: "x", title: "X", routingTab: true }]),
      ],
      "a",
    );
    expect(tabs.map((tab) => [tab.id, tab.label])).toEqual([
      ["acme/gateway", "Gateway"],
      ["acme/legacy", "Legacy"],
    ]);
  });

  it("returns nothing when no plugin marks a screen", () => {
    expect(routingTabsFromPlugins([plugin("acme", "a", [{ id: "p", title: "P" }])], "a")).toEqual(
      [],
    );
  });
});
