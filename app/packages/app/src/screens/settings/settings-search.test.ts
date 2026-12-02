import { describe, expect, it } from "vitest";
import { searchSettings, type SettingsSearchIndex } from "./settings-search";

const index: SettingsSearchIndex = {
  appSections: [
    { id: "general", label: "General" },
    { id: "appearance", label: "Appearance" },
    { id: "editor", label: "Editor" },
    { id: "pair-device", label: "Pair a device" },
  ],
  hostSections: [
    { id: "agents", label: "Agents" },
    { id: "providers", label: "Providers" },
  ],
  hosts: [
    { serverId: "local", label: "This computer" },
    { serverId: "remote-1", label: "Build server" },
  ],
  hostServerId: "local",
  rowTextBySection: {
    appearance: ["Interface font", "Theme"],
    editor: ["Terminal scrollback", "Vim keybindings"],
    providers: ["Enable provider"],
  },
};

describe("searchSettings", () => {
  it("returns nothing for a blank query", () => {
    expect(searchSettings(index, "   ")).toEqual([]);
    expect(searchSettings(index, "")).toEqual([]);
  });

  it("matches app and host sections by substring, case-insensitively", () => {
    expect(searchSettings(index, "pair")).toEqual([
      { kind: "app", id: "pair-device", label: "Pair a device" },
    ]);
    expect(searchSettings(index, "AGENT")).toEqual([
      { kind: "host-section", id: "agents", label: "Agents", serverId: "local" },
    ]);
  });

  it("requires every term to appear", () => {
    expect(searchSettings(index, "local build")).toEqual([]);
    expect(searchSettings(index, "build server")).toEqual([
      { kind: "host", id: "remote-1", label: "Build server", serverId: "remote-1" },
    ]);
  });

  it("hides host-section results when no host is scoped", () => {
    const result = searchSettings({ ...index, hostServerId: null }, "agent");
    expect(result).toEqual([]);
  });

  it("matches hosts by display name", () => {
    expect(searchSettings(index, "computer")).toEqual([
      { kind: "host", id: "local", label: "This computer", serverId: "local" },
    ]);
  });

  it("falls back to row copy and reports the matching row", () => {
    expect(searchSettings(index, "font")).toEqual([
      { kind: "app", id: "appearance", label: "Appearance", matchText: "Interface font" },
    ]);
    expect(searchSettings(index, "scrollback")).toEqual([
      { kind: "app", id: "editor", label: "Editor", matchText: "Terminal scrollback" },
    ]);
    expect(searchSettings(index, "enable provider")).toEqual([
      {
        kind: "host-section",
        id: "providers",
        label: "Providers",
        serverId: "local",
        matchText: "Enable provider",
      },
    ]);
  });

  it("prefers a section label match over a row match", () => {
    expect(searchSettings(index, "appearance")).toEqual([
      { kind: "app", id: "appearance", label: "Appearance" },
    ]);
  });

  it("carries the explicit anchor for a matched row that has one", () => {
    const anchored: SettingsSearchIndex = {
      ...index,
      rowAnchorBySection: { appearance: { "Interface font": "settings-appearance-fonts" } },
    };
    expect(searchSettings(anchored, "font")).toEqual([
      {
        kind: "app",
        id: "appearance",
        label: "Appearance",
        matchText: "Interface font",
        anchor: "settings-appearance-fonts",
      },
    ]);
  });

  it("lands a Workspaces match on Projects with its section anchor", () => {
    const projectsIndex: SettingsSearchIndex = {
      ...index,
      hostSections: [{ id: "projects", label: "Projects" }],
      rowTextBySection: { projects: ["Workspaces"] },
      rowAnchorBySection: { projects: { Workspaces: "settings-projects-workspaces" } },
    };
    expect(searchSettings(projectsIndex, "workspaces")).toEqual([
      {
        kind: "host-section",
        id: "projects",
        label: "Projects",
        serverId: "local",
        matchText: "Workspaces",
        anchor: "settings-projects-workspaces",
      },
    ]);
  });

  it("composes the scope path and leading icon for a matched row", () => {
    const withMeta: SettingsSearchIndex = {
      ...index,
      appScopeLabel: "This device",
      hostScopeLabel: "Computers",
      rowPathBySection: { appearance: { "Interface font": "Typography" } },
      rowIconBySection: { appearance: { "Interface font": "text" } },
    };
    expect(searchSettings(withMeta, "font")).toEqual([
      {
        kind: "app",
        id: "appearance",
        label: "Appearance",
        matchText: "Interface font",
        path: "This device > Appearance > Typography",
        icon: "text",
      },
    ]);
  });

  it("composes a section-level path when no section label was the match", () => {
    const withMeta: SettingsSearchIndex = { ...index, appScopeLabel: "This device" };
    expect(searchSettings(withMeta, "pair")).toEqual([
      {
        kind: "app",
        id: "pair-device",
        label: "Pair a device",
        path: "This device > Pair a device",
      },
    ]);
  });

  it("names the scoped host in a host-section path", () => {
    const withMeta: SettingsSearchIndex = {
      ...index,
      hostScopeLabel: "Computers",
      rowPathBySection: { providers: { "Enable provider": "Routing" } },
      rowIconBySection: { providers: { "Enable provider": "code" } },
    };
    expect(searchSettings(withMeta, "enable provider")).toEqual([
      {
        kind: "host-section",
        id: "providers",
        label: "Providers",
        serverId: "local",
        matchText: "Enable provider",
        path: "Computers > This computer > Providers > Routing",
        icon: "code",
      },
    ]);
  });
});
