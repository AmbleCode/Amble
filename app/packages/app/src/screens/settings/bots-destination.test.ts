import { describe, expect, it } from "vitest";
import {
  buildSettingsHostSectionRoute,
  isHostSectionSlug,
  normalizeHostSectionSlug,
} from "@/utils/host-routes";
import { allowsHostSettingsDestination } from "./settings-destinations";
import { HOST_SECTION_ITEMS } from "./settings-catalog";
import { HOST_SECTION_ROW_KEYS } from "./settings-search-index";
import { groupSettingsItems, HOST_TASK_GROUPS, hostRailSlug } from "./task-groups";

const rowIds = (group: { items: { id: string }[] }) => group.items.map((item) => item.id);

describe("Settings > Bots", () => {
  it("is listed beside AI & agents", () => {
    const ids = groupSettingsItems(HOST_SECTION_ITEMS, HOST_TASK_GROUPS).flatMap(rowIds);
    expect(ids).toContain("bots");
    expect(ids.indexOf("bots")).toBe(ids.indexOf("ai") + 1);
    expect(hostRailSlug("bots")).toBe("bots");
  });

  it.each([
    ["a Viewer", ["workspace.read"]],
    ["a project writer", ["workspace.read", "workspace.write"]],
    ["an unknown grant", undefined],
  ])("opens for %s without host administration", (_who, permissions) => {
    expect(HOST_SECTION_ITEMS.map((item) => item.id)).toContain("bots");
    expect(allowsHostSettingsDestination(permissions, "bots")).toBe(true);
  });

  it("has its own link", () => {
    expect(isHostSectionSlug("bots")).toBe(true);
    expect(normalizeHostSectionSlug("bots")).toBe("bots");
    expect(buildSettingsHostSectionRoute("host", "bots")).toBe("/settings/hosts/host/bots");
  });

  it("can be found by what it controls", () => {
    expect(HOST_SECTION_ROW_KEYS.bots).toContain("botsSettings.botConnections");
    expect(HOST_SECTION_ROW_KEYS.bots).toContain("botsComputerPane.settings.takeoverTitle");
    expect(HOST_SECTION_ROW_KEYS.permissions).not.toContain(
      "botsComputerPane.settings.takeoverTitle",
    );
  });
});
