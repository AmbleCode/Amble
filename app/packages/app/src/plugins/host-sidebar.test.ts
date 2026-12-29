import { expect, it, vi } from "vitest";
import { hostSidebarScreens } from "./host-sidebar";
import type { InstalledPlugin } from "./types";

vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("./registry", () => ({ useInstalledPlugins: () => [] }));

function plugin(serverId: string, screens: unknown[]): InstalledPlugin {
  return {
    id: "amble-containers",
    serverId,
    locale: "en",
    i18n: { resolve: (text: string) => text },
    settingsScreens: screens,
  } as unknown as InstalledPlugin;
}

it("lists only this computer's screens that ask for a sidebar row", () => {
  const screens = [
    { id: "page", title: "Containers", icon: "Box", placement: { sidebar: "computer" } },
    { id: "options", title: "Options", icon: "Box" },
    { id: "routes", title: "Routes", icon: "Box", placement: { page: "ai.routing" } },
  ];
  const found = hostSidebarScreens([plugin("here", screens), plugin("there", screens)], "here");
  expect(found.map((screen) => screen.screenId)).toEqual(["page"]);
});
