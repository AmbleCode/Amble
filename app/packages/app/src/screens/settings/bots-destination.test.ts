import { describe, expect, it } from "vitest";
import {
  buildSettingsHostSectionRoute,
  isHostSectionSlug,
  normalizeHostSectionSlug,
} from "@/utils/host-routes";
import {
  allowsHostSettingsDestination,
  visibleHostSettingsDestinations,
} from "./settings-destinations";
import { HOST_SECTION_ROW_KEYS } from "./settings-search-index";
import { groupSettingsItems, HOST_TASK_GROUPS, hostRailSlug } from "./task-groups";

const OWNER = ["daemon.manage", "workspace.read", "workspace.write"];
const listed = (permissions: readonly string[] | undefined) =>
  visibleHostSettingsDestinations({
    permissions,
    remoteDesktopAvailable: false,
    wholeDesktopAvailable: false,
    temporaryContainersAvailable: false,
    isNative: false,
    pairDeviceAvailable: false,
  }).map((item) => item.id);

const asRow = (id: string) => ({ id });
const rowIds = (group: { items: { id: string }[] }) => group.items.map((item) => item.id);

describe("Settings > Bots", () => {
  it("is listed for the Owner beside AI & agents", () => {
    expect(listed(OWNER)).toContain("bots");
    const rows = listed(OWNER).map(asRow);
    const ids = groupSettingsItems(rows, HOST_TASK_GROUPS).flatMap(rowIds);
    expect(ids.indexOf("bots")).toBe(ids.indexOf("ai") + 1);
    expect(hostRailSlug("bots")).toBe("bots");
  });

  it.each([
    ["a Viewer", ["workspace.read"]],
    ["a project writer", ["workspace.read", "workspace.write"]],
    ["an unknown grant", undefined],
  ])("is never listed or opened for %s", (_who, permissions) => {
    expect(listed(permissions)).not.toContain("bots");
    expect(allowsHostSettingsDestination(permissions, "bots")).toBe(false);
  });

  it("has its own link", () => {
    expect(isHostSectionSlug("bots")).toBe(true);
    expect(normalizeHostSectionSlug("bots")).toBe("bots");
    expect(buildSettingsHostSectionRoute("host", "bots")).toBe("/settings/hosts/host/bots");
  });

  it("can be found by what it controls", () => {
    expect(HOST_SECTION_ROW_KEYS.bots).toContain("botsSettings.botConnections");
  });
});
