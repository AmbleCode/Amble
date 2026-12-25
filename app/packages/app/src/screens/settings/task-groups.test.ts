import { describe, expect, it } from "vitest";
import { normalizeHostSectionSlug } from "@/utils/host-routes";
import {
  SETTINGS_SECTION_SLUGS,
  normalizeSettingsSectionSlug,
  HOST_SECTION_SLUGS,
} from "@/utils/host-routes";
import {
  APP_RAIL_ACCOUNT_IDS,
  APP_RAIL_HIDDEN_IDS,
  APP_RAIL_ORDER,
  APP_RAIL_SUPPORT_IDS,
  HOST_SLUG_HOME,
  HOST_TASK_GROUPS,
  groupSettingsItems,
  hostRailSlug,
  orderRailItems,
  shouldShowGroupLabel,
} from "./task-groups";
import { HOST_SECTION_ITEMS, SIDEBAR_SECTION_ITEMS } from "./settings-catalog";

const APP_SCOPE_SLUGS = [
  ...APP_RAIL_ORDER,
  ...APP_RAIL_SUPPORT_IDS,
  ...APP_RAIL_ACCOUNT_IDS,
] as const;

const GROUPED_HOST_SLUGS = HOST_TASK_GROUPS.flatMap((group) => group.ids);

describe("settings task groups", () => {
  it("defines one unique catalog entry for every device and computer row", () => {
    expect(new Set(SETTINGS_SECTION_SLUGS).size).toBe(SETTINGS_SECTION_SLUGS.length);
    expect(new Set(HOST_SECTION_SLUGS).size).toBe(HOST_SECTION_SLUGS.length);
    const appIds = SIDEBAR_SECTION_ITEMS.map((item) => item.id);
    expect(new Set(appIds).size).toBe(appIds.length);
    const hostIds = HOST_SECTION_ITEMS.map((item) => item.id);
    expect(new Set(hostIds).size).toBe(hostIds.length);
    for (const id of appIds) expect(SETTINGS_SECTION_SLUGS).toContain(id);
    for (const id of hostIds) expect(HOST_SECTION_SLUGS).toContain(id);
    for (const id of APP_SCOPE_SLUGS) expect(appIds).toContain(id);
    for (const id of GROUPED_HOST_SLUGS) expect(hostIds).toContain(id);
  });

  it("places every app destination in exactly one rail scope, or marks it removed", () => {
    expect(new Set(APP_SCOPE_SLUGS).size).toBe(APP_SCOPE_SLUGS.length);
    expect([...APP_SCOPE_SLUGS, ...APP_RAIL_HIDDEN_IDS].sort()).toEqual(
      [...SETTINGS_SECTION_SLUGS].sort(),
    );
  });

  it("gives every host destination a row or a home that has one", () => {
    expect(new Set(GROUPED_HOST_SLUGS).size).toBe(GROUPED_HOST_SLUGS.length);
    const unplaced = HOST_SECTION_SLUGS.filter(
      (slug) => !GROUPED_HOST_SLUGS.includes(slug) && !(slug in HOST_SLUG_HOME),
    );
    // Overview owns the legacy Permissions link and the composed Network page owns itself.
    expect(unplaced).toEqual([]);
    for (const home of Object.values(HOST_SLUG_HOME)) {
      expect(GROUPED_HOST_SLUGS).toContain(home);
    }
  });

  it("opens the AI & agents page for the slugs that became its tabs", () => {
    for (const slug of ["providers", "usage", "model-connections", "omniroute"] as const) {
      expect(hostRailSlug(slug)).toBe("ai");
    }
    expect(hostRailSlug("addons")).toBe("plugins");
    expect(hostRailSlug("service-connections")).toBe("integrations");
  });

  it("orders This device, Account and Support, dropping absent platform rows", () => {
    const items = [
      { id: "about" },
      { id: "amble-cloud" },
      { id: "diagnostics" },
      { id: "appearance" },
      { id: "general" },
      { id: "account" },
      { id: "integrations" },
    ]; // a stale id is dropped: Integrations is no longer a device row
    const { main, account, support } = orderRailItems(items);
    expect(main.map((item) => item.id)).toEqual(["general", "appearance"]);
    expect(account.map((item) => item.id)).toEqual(["account", "amble-cloud"]);
    expect(support.map((item) => item.id)).toEqual(["about"]);
  });

  it("keeps Amble Cloud directly below Account and out of the device list", () => {
    const cloud = { id: "amble-cloud" };
    expect(orderRailItems([cloud, { id: "general" }, { id: "account" }]).account[1]).toBe(cloud);
    expect(orderRailItems([cloud]).account).toEqual([cloud]);
    expect([...APP_RAIL_ORDER, ...APP_RAIL_SUPPORT_IDS]).not.toContain("account");
    expect(GROUPED_HOST_SLUGS).not.toContain("amble-cloud");
  });

  it("leads the work group with projects and keeps AI & agents before its helper pages", () => {
    const work = HOST_TASK_GROUPS.find((group) => group.id === "work")?.ids ?? [];
    expect(work[0]).toBe("projects");
    expect(work).not.toContain("agents");
    expect(work).not.toContain("metadata");
    // Skills is an AI & agents tab; Amble Tools is part of Tools & prompts. MCP has its own row,
    // right after Tools & prompts.
    expect(work).not.toContain("skills");
    expect(work).not.toContain("amble-tools");
    expect(work).toContain("tools");
    expect(work.indexOf("mcp")).toBe(work.indexOf("tools") + 1);
    expect(hostRailSlug("amble-tools")).toBe("tools");
    expect(hostRailSlug("mcp")).toBe("mcp");
    // Paseo's slug for its MCP Server tab opens the MCP row.
    expect(normalizeHostSectionSlug("mcp-server")).toBe("mcp");
  });

  it("lists Voice and Pair a device with the computer, not the device rail", () => {
    expect(APP_RAIL_ORDER).not.toContain("voice");
    expect(HOST_TASK_GROUPS.find((group) => group.id === "computer")?.ids).toEqual(
      expect.arrayContaining(["daemon", "devices", "voice"]),
    );
  });

  it("keeps the Apple Watch page as its own device row after General", () => {
    expect(SETTINGS_SECTION_SLUGS).toContain("watch");
    expect(APP_RAIL_ORDER.indexOf("watch")).toBe(APP_RAIL_ORDER.indexOf("general") + 1);
  });

  it("lists Shared chats on the device rail after Chat, never under a computer", () => {
    expect(SETTINGS_SECTION_SLUGS).toContain("shared-chats");
    expect(APP_RAIL_ORDER.indexOf("shared-chats")).toBe(APP_RAIL_ORDER.indexOf("chat") + 1);
    expect(HOST_TASK_GROUPS.flatMap((group) => group.ids)).not.toContain("shared-chats");
    expect((HOST_SECTION_SLUGS as readonly string[]).includes("shared-chats")).toBe(false);
    expect(normalizeSettingsSectionSlug("shared-chats")).toBe("shared-chats");
  });

  it("keeps the Marketplace slug routable but off the rail", () => {
    expect(SETTINGS_SECTION_SLUGS).toContain("marketplace");
    expect(APP_SCOPE_SLUGS).not.toContain("marketplace");
  });

  it("keeps the Terminal slug routable but off the rail: it is a section of Chat", () => {
    expect(normalizeSettingsSectionSlug("terminal")).toBe("chat");
    expect(APP_SCOPE_SLUGS).not.toContain("terminal");
    expect(APP_SCOPE_SLUGS).toContain("chat");
  });

  it("preserves original item objects when grouping", () => {
    const appearance = { id: "appearance", callback: () => {} };
    const result = groupSettingsItems(
      [appearance],
      [{ id: "interface", labelKey: "settings.groups.interface", ids: ["appearance"] }],
    );
    expect(result[0]?.items[0]).toBe(appearance);
  });

  it("gives every group a stable id and a translation key", () => {
    for (const group of HOST_TASK_GROUPS) {
      expect(group.id).toMatch(/^[a-z0-9-]+$/);
      expect(group.labelKey).toMatch(/^settings\./);
    }
    expect(new Set(HOST_TASK_GROUPS.map((group) => group.id)).size).toBe(HOST_TASK_GROUPS.length);
  });

  it("omits a group heading that repeats one of its own destination labels", () => {
    expect(shouldShowGroupLabel("AI & Agents", ["AI & Agents"])).toBe(false);
    expect(shouldShowGroupLabel("Terminal", ["Terminals"])).toBe(true);
  });
});
