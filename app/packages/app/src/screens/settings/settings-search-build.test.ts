import { describe, expect, it } from "vitest";
import { en } from "@/features/navigation/i18n-overlay/locales/en";
import { contextHandoffSettingResources } from "@/i18n/resources/context-handoff-setting";
import { SERVICE_CONNECTIONS_COPY } from "@/i18n/resources/service-connections";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import { simulatorsResources } from "@/i18n/resources/simulators";
import { HOST_SECTION_ITEMS, HOST_SHORTCUT_ITEMS } from "./settings-catalog";
import { searchSettings } from "./settings-search";
import { buildSettingsSearchIndex } from "./settings-search-build";
import { APP_SECTION_ROW_KEYS, HOST_SECTION_ROW_KEYS } from "./settings-search-index";

function flatten(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (typeof value !== "object" || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(flatten(child, prefix ? `${prefix}.${key}` : key)),
    ),
  );
}

const copy: Record<string, string> = {
  ...flatten(en),
  ...flatten({ serviceConnections: SERVICE_CONNECTIONS_COPY.en }),
  ...flatten({ sharedChat: sharedChatResources.en }),
  ...flatten({ simulators: simulatorsResources.en }),
};
const t = ((key: string) => copy[key] ?? key) as unknown as Parameters<
  typeof buildSettingsSearchIndex
>[0]["t"];

function build(overrides: Partial<Parameters<typeof buildSettingsSearchIndex>[0]> = {}) {
  return buildSettingsSearchIndex({
    t,
    appDestinations: [
      { id: "general", labelKey: "settings.sections.general" },
      { id: "appearance", labelKey: "settings.sections.appearance" },
      { id: "notifications", labelKey: "settings.sections.notifications" },
    ],
    hostDestinations: [
      { id: "host", labelKey: "settings.hostSections.host" },
      { id: "ai", labelKey: "settings.hostSections.ai" },
    ],
    hosts: [{ serverId: "s1", label: "Studio PC" }],
    hostServerId: "s1",
    isNative: false,
    appScopeLabel: "This device",
    hostScopeLabel: "Computers",
    ...overrides,
  });
}

describe("settings search index", () => {
  it("references only keys that exist in the English resource", () => {
    const missing: string[] = [];
    for (const keys of [
      ...Object.values(APP_SECTION_ROW_KEYS),
      ...Object.values(HOST_SECTION_ROW_KEYS),
    ]) {
      for (const key of keys ?? []) if (!(key in copy)) missing.push(key);
    }
    expect(missing).toEqual([]);
  });

  it("finds a row by its copy and names the device scope in the path", () => {
    const results = searchSettings(build(), "scrollback");
    const appResult = results.find((result) => result.kind === "app");
    expect(appResult).toBeUndefined(); // Chat is not an available destination in this fixture
    const withChat = build({
      appDestinations: [{ id: "chat", labelKey: "settings.sections.chat" }],
    });
    expect(searchSettings(withChat, "scrollback")[0]).toMatchObject({
      kind: "app",
      id: "chat",
      matchText: en.settings.general.terminalScrollback.label,
    });
    const language = searchSettings(build(), "language");
    expect(language[0]).toMatchObject({
      kind: "app",
      id: "general",
      path: expect.stringMatching(/^This device > /),
    });
    expect(language[0]?.matchText).toBeTruthy();
  });

  it("finds browser profile settings only in the desktop app", () => {
    const appDestinations = [{ id: "chat", labelKey: "settings.sections.chat" }];
    const desktop = build({ appDestinations, isDesktopApp: true });
    expect(searchSettings(desktop, "Browser profiles")[0]).toMatchObject({
      kind: "app",
      id: "chat",
      matchText: "Browser profiles",
    });
    expect(searchSettings(build({ appDestinations }), "Browser profiles")).toEqual([]);
  });
  it("scopes computer results to the selected computer", () => {
    const [first] = searchSettings(build(), "Overview");
    expect(first).toMatchObject({ kind: "host-section", id: "host", serverId: "s1" });
    expect(first?.path).toContain("Computers > Studio PC");
    expect(searchSettings(build({ hostServerId: null }), "Overview")).toEqual([]);
  });

  it("finds the simulator shortcut for the selected computer", () => {
    expect(HOST_SECTION_ITEMS.map(({ id }) => id)).not.toContain("simulators");
    expect(
      searchSettings(build({ hostDestinations: HOST_SHORTCUT_ITEMS }), "Simulators")[0],
    ).toMatchObject({ kind: "host-section", id: "simulators", serverId: "s1" });
  });

  it("finds the AI & agents tabs and opens them through their own slugs", () => {
    const ids = searchSettings(build(), "usage").map((result) => result.id);
    expect(ids).toContain("usage");
    expect(searchSettings(build(), "routing").map((result) => result.id)).toContain("omniroute");
    const withoutAi = build({
      hostDestinations: [{ id: "host", labelKey: "settings.hostSections.host" }],
    });
    expect(searchSettings(withoutAi, "routing").map((result) => result.id)).not.toContain(
      "omniroute",
    );
  });

  it("finds the context handoff switch on Usage by name or by handoff", () => {
    const expected = {
      kind: "host-section",
      id: "usage",
      serverId: "s1",
      matchText: "Automatic context handoff",
      path: "Computers > Studio PC > Usage",
    };
    for (const query of ["handoff", "context handoff"]) {
      expect(searchSettings(build(), query)).toEqual([expect.objectContaining(expected)]);
    }
    expect(searchSettings(build({ hostServerId: null }), "handoff")).toEqual([]);
  });

  it("finds the context handoff switch by handoff in another language", () => {
    const translated = ((key: string) =>
      key === "contextHandoffSetting.label"
        ? contextHandoffSettingResources.ja.label
        : t(key)) as typeof t;
    const index = build({ t: translated });
    for (const query of ["handoff", contextHandoffSettingResources.ja.label]) {
      expect(searchSettings(index, query)).toEqual([
        expect.objectContaining({
          id: "usage",
          matchText: contextHandoffSettingResources.ja.label,
        }),
      ]);
    }
  });

  it("finds moved controls on Permissions and Workspaces", () => {
    const index = build({
      hostDestinations: [
        { id: "ai", labelKey: "settings.hostSections.ai" },
        { id: "permissions", labelKey: "settings.sections.permissions" },
        { id: "workspaces", labelKey: "settings.hostSections.workspaces" },
      ],
    });
    const ids = (query: string) => searchSettings(index, query).map((result) => result.id);
    expect(ids("Amble Tools")).toContain("amble-tools");
    expect(ids("Tools & prompts")).toContain("tools");
    expect(ids("Tools & prompts")).not.toContain("mcp");
    expect(ids("computer use")).toContain("permissions");
    expect(ids("computer use")).not.toContain("tools");
    expect(ids("metadata")).toContain("workspaces");
    expect(ids("metadata")).not.toContain("tools");
    expect(ids("metadata")).not.toContain("metadata");
  });

  it("finds the MCP Server and the saved MCP tools on the MCP tab, not on Tools & prompts", () => {
    const index = build({
      hostDestinations: [
        { id: "tools", labelKey: "settings.hostSections.tools" },
        { id: "mcp", labelKey: "mcpServer.title" },
      ],
    });
    const ids = (query: string) => searchSettings(index, query).map((result) => result.id);
    expect(ids("MCP Server")).toContain("mcp");
    expect(ids("Enable MCP Server")).toContain("mcp");
    expect(ids("Bearer tokens")).toContain("mcp");
    expect(ids("Paste a config")).toContain("mcp");
    expect(ids("Paste a config")).not.toContain("tools");
  });

  it("finds the agent configuration rows on Tools & prompts", () => {
    const ids = (query: string) => searchSettings(build(), query).map((result) => result.id);
    // The composed page's agent configuration rows are findable by their own names.
    expect(ids("Instructions")).toContain("tools");
    expect(ids("Agent tools")).toContain("tools");
  });

  it("finds Explore and opens the legacy Skills link with the Skills filter", () => {
    const index = build({
      hostDestinations: [{ id: "explore", labelKey: "settings.explore.title" }],
    });
    const ids = (query: string) => searchSettings(index, query).map((result) => result.id);
    expect(ids("Explore")).toContain("explore");
    expect(ids("skills")).toContain("skills");
    expect(ids("plugins")).toContain("explore");
  });

  it("finds the desktop app switches in General only on desktop", () => {
    const desktop = build({ isDesktopApp: true });
    const browser = build();
    const native = build({ isNative: true });
    for (const query of ["Open Amble on startup", "Keep running when the window is closed"]) {
      expect(searchSettings(desktop, query)[0]).toMatchObject({ kind: "app", id: "general" });
      expect(searchSettings(browser, query)).toEqual([]);
      expect(searchSettings(native, query)).toEqual([]);
    }
  });

  it("finds cost history on Bots and the spending limit on AI & agents Usage", () => {
    const index = build({
      hostDestinations: [
        { id: "bots", labelKey: "botsSettings.title" },
        { id: "ai", labelKey: "settings.hostSections.ai" },
      ],
    });
    expect(searchSettings(index, "Bot cost history")[0]).toMatchObject({
      id: "bots",
      serverId: "s1",
    });
    expect(searchSettings(index, "Monthly API spending limit")[0]).toMatchObject({
      id: "usage",
      serverId: "s1",
    });
  });

  it("leaves the native-excluded interface font out on native only", () => {
    const web = searchSettings(build(), "interface font");
    const native = searchSettings(build({ isNative: true }), "interface font");
    expect(web.some((result) => result.id === "appearance")).toBe(true);
    expect(native.some((result) => result.id === "appearance")).toBe(false);
  });

  it("finds Open location and sending rows under Chat on desktop and web, never on native", () => {
    const withChat = build({
      appDestinations: [{ id: "chat", labelKey: "settings.sections.chatAndPanes" }],
      isDesktopApp: true,
    });
    const withChatNative = build({
      appDestinations: [{ id: "chat", labelKey: "settings.sections.chatAndPanes" }],
      isDesktopApp: true,
      isNative: true,
    });
    for (const query of ["Open location", "pull request", "subagent"]) {
      expect(searchSettings(withChat, query).some((result) => result.id === "chat")).toBe(true);
      expect(searchSettings(withChatNative, query).some((result) => result.id === "chat")).toBe(
        false,
      );
    }
    expect(searchSettings(withChat, "send").some((result) => result.id === "chat")).toBe(true);
    expect(searchSettings(withChatNative, "send").some((result) => result.id === "chat")).toBe(
      true,
    );
  });

  it("leaves Open location out of an ordinary browser, which does not render it", () => {
    const browser = build({
      appDestinations: [{ id: "chat", labelKey: "settings.sections.chatAndPanes" }],
    });
    for (const query of ["Open location", "pull request", "subagent"]) {
      expect(searchSettings(browser, query).some((result) => result.id === "chat")).toBe(false);
    }
  });

  it("finds the opening links row under Chat", () => {
    const index = build({
      appDestinations: [{ id: "chat", labelKey: "settings.sections.chatAndPanes" }],
      isDesktopApp: true,
    });
    expect(searchSettings(index, "opening links").some((result) => result.id === "chat")).toBe(
      true,
    );
    expect(searchSettings(index, "scripts").some((result) => result.id === "chat")).toBe(true);
  });

  it("finds the Apple Watch page's rows under its own destination", () => {
    const withWatch = build({
      appDestinations: [{ id: "watch", labelKey: "settings.sections.watch" }],
    });
    expect(searchSettings(withWatch, "paired")[0]).toMatchObject({
      kind: "app",
      id: "watch",
      matchText: en.watchCompanion.status.paired,
    });
    expect(searchSettings(build(), "paired")).toEqual([]);
  });

  it("finds saved shared chats under This device, by name, empty state and join entry", () => {
    const index = build({
      appDestinations: [{ id: "shared-chats", labelKey: "sharedChat.sectionTitle" }],
    });
    expect(searchSettings(index, "shared chats")[0]).toMatchObject({
      kind: "app",
      id: "shared-chats",
    });
    expect(searchSettings(index, "join").some((result) => result.id === "shared-chats")).toBe(true);
    expect(searchSettings(index, "link").some((result) => result.kind === "host")).toBe(false);
  });

  it("never surfaces a raw i18n key", () => {
    const index = build();
    const texts = [
      ...Object.values(index.rowTextBySection ?? {}).flat(),
      ...Object.values(index.hostRowTextBySection ?? {}).flat(),
    ];
    expect(texts.filter((text) => /^[a-z][A-Za-z]*\.[A-Za-z.]+$/.test(text))).toEqual([]);
  });
});
