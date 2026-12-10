// Apps in the new Bots layout: what one Bot can use. The connections the computer lists are shown
// with where each stands for the Bot (the narrowest of the computer's switch and mode and the
// Bot's own), the Bot's skills are shown and switched through the computer, and nothing here changes a connection:
// the only request sent to the host's connection settings is the read. Where connections are changed
// (the Bot's settings, the current layout's tool review) is one press away.
import React, { act } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRoot } from "react-dom/client";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { emptyDotsData, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost, type SeamClient } from "../seams/host";
import { setKeyStoreForTests } from "../seams/storage";
import { BotsFrame } from "./frame";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const world = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
    useUnistyles: () => ({
      theme: theme(),
      rt: { ...original.useUnistyles().rt, breakpoint: window.innerWidth < 600 ? "xs" : "md" },
    }),
    UnistylesRuntime: { ...original.UnistylesRuntime, getTheme: () => theme() },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", () => {
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? "")),
  };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../bot-look-picker", () => ({ BotLookPicker: () => null }));
vi.mock("../start-composer", () => ({
  BotsStartComposer: () => React.createElement("div", { "data-testid": "fake-start-composer" }),
}));
vi.mock("../conversation-panel", () => ({ BotsConversationPanel: () => null }));
// The copied page asks before it deletes, through the app's own confirmation.
const asked = vi.hoisted(() => ({ answer: true, titles: [] as string[] }));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (input: { title: string }) => {
    asked.titles.push(input.title);
    return asked.answer;
  },
}));
// The Bot panel is proved by its own suite; here only that its Apps row reaches this place, and
// which part of the form was asked for.
vi.mock("./bot-panel", () => ({
  BotPanel: (props: { group?: string; showUpkeep(place: "plugins", botId: string): void }) =>
    React.createElement(
      "div",
      null,
      React.createElement(
        "button",
        {
          type: "button",
          "data-testid": "fake-bot-panel-apps",
          onClick: () => props.showUpkeep("plugins", "writer"),
        },
        "Apps row",
      ),
      React.createElement("div", { "data-testid": "fake-bot-panel-group" }, props.group ?? ""),
    ),
}));
// The Slack association is proved by its own suite (it asks the computer's workflows); here, where it
// is mounted and for which computer and Bot.
vi.mock("../connections/slack-association", () => ({
  BotsSlackAssociation: (props: { serverId: string; dot: { id: string } }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-slack" },
      `${props.serverId}:${props.dot.id}`,
    ),
}));
// The saved sign-ins and password managers are the computer's Connections blocks, proved there; here,
// that the Vault mounts them for this computer.
vi.mock("@/features/connections/service-connections/saved-sign-ins", () => ({
  SavedSignIns: (props: { serverId: string }) =>
    React.createElement("div", { "data-testid": "fake-saved-sign-ins" }, props.serverId),
}));
vi.mock("@/features/connections/service-connections/password-managers", () => ({
  PasswordManagers: () => null,
}));
// The rest of the module stays real: the Amble tools sheet reaches the settings page that uses it.
vi.mock("../hermes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hermes")>()),
  BotsCuratorSection: () => null,
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getClient: () => world.client,
    getSnapshot: () => ({}),
  }),
  isHostRuntimeConnected: () => true,
  isHostRuntimeDirectoryLoading: () => false,
  shouldShowHostRuntimeConnectionWarning: () => false,
  hasConfiguredLocalDaemonOverride: () => false,
  readInitialDaemonConnectionHint: () => null,
  getHostRuntimeConnectionStatusSince: () => null,
  useHostRuntimeClient: () => world.client,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({}),
  useHostRuntimeConnectionStatus: () => "online",
  useHostRuntimeConnectionStatuses: () => ({}),
  useHostRuntimeLastError: () => null,
  useHostRuntimeConnectionWarnings: () => [],
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeIsDirectoryLoading: () => false,
  useHosts: () => [],
  useHostRegistryStatus: () => "ready",
  useHostRegistryLoaded: () => true,
  useHostConfirmation: () => ({}),
  useHostMutations: () => ({}),
}));

const WRITER_AGENT = "11111111-1111-4111-8111-111111111111";
const DIGEST = "a".repeat(64);
const CHATS = [
  {
    draftId: "c1",
    dotId: "writer",
    pageId: null,
    title: "Notes",
    createdAt: 1,
    serverId: "host",
    workspaceId: "w",
    agentId: WRITER_AGENT,
  },
];

/** What the computer says about its connections and each Bot's. */
function access(overrides: { hostMode?: "off" | "ask" | "allowed" } = {}) {
  return {
    type: "bot-access",
    access: {
      revision: DIGEST,
      host: { mode: overrides.hostMode ?? "allowed" },
      connections: [
        { name: "mail", transport: "http", supported: true, allowed: true },
        { name: "calendar", transport: "http", supported: true, allowed: true },
        { name: "files", transport: "stdio", supported: true, allowed: false },
      ],
      bots: [
        {
          dotId: "writer",
          mode: "allowed",
          connections: [
            { name: "mail", enabled: true },
            { name: "calendar", enabled: false },
            { name: "files", enabled: true },
          ],
        },
      ],
    },
  };
}

let sent: Array<[string, Record<string, unknown>]> = [];
let cleanup: (() => Promise<void>) | null = null;
let features: Record<string, boolean> = {};
let hostMode: "off" | "ask" | "allowed" = "allowed";
const openInCurrent = vi.fn();
const NOTHING = () => undefined;

/** Anything sent to the computer's connection settings besides the read. */
function connectionWrites(): string[] {
  return sent
    .filter(([method]) => method === "botAccess" || method === "botConnections")
    .map(([, request]) => String(request.action))
    .filter((action) => action !== "access_read");
}
/** Anything sent that would change a skill or its switch. */
function skillWrites(): string[] {
  return sent
    .filter(([method]) => method === "botKnowledge")
    .map(([, request]) => String(request.action))
    .filter(
      (action) => !["snapshot", "list_skills", "read_skill", "list_skill_grants"].includes(action),
    );
}
/** Skills switched on for the Writer, as the computer keeps them. */
const switchedOn = new Set<string>();

beforeEach(() => {
  sent = [];
  switchedOn.clear();
  hostMode = "allowed";
  features = { botKnowledge: true, botAccess: true };
  openInCurrent.mockReset();
  setKeyStoreForTests({ getItem: async () => null, setItem: async () => undefined });
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage", "automation.manage", "workspace.write"],
      features,
    }),
    bots: async () => ({
      type: "document",
      generation: 1,
      document: {
        version: 1,
        bots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
        spaces: [],
        projects: [],
        chats: CHATS,
      },
    }),
    botAccess: async (request: Record<string, unknown>) => {
      sent.push(["botAccess", request]);
      return access({ hostMode });
    },
    botKnowledge: async (request: Record<string, unknown>) => {
      sent.push(["botKnowledge", request]);
      if (request.action === "list_skills")
        return {
          type: "skills",
          skills: [{ id: "weekly-recap", name: "Weekly recap", revision: DIGEST }],
        };
      if (request.action === "list_skill_grants" || request.action === "set_skill_grant") {
        if (request.action === "set_skill_grant") {
          if (request.enabled) switchedOn.add(String(request.skillId));
          else switchedOn.delete(String(request.skillId));
        }
        return {
          type: "skill-grants",
          skills: [
            { id: "weekly-recap", name: "Weekly recap", enabled: switchedOn.has("weekly-recap") },
          ],
        };
      }
      return { type: "snapshot" };
    },
    scheduleList: async () => ({ schedules: [], error: null }),
    fetchAgent: async (request: { agentId: string }) => ({
      agent: { id: request.agentId, workspaceId: "w", archivedAt: null, pendingPermissions: [] },
    }),
  };
  world.client = client;
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    botOrder: () => ["writer"],
  });
  reportSessionChanged();
});

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  bindSeamHost(null);
  reportSessionChanged();
  sharedNavigation.reset();
  vi.unstubAllGlobals();
});

function device(): DotsData {
  return {
    ...emptyDotsData(),
    selectedDotId: "writer",
    dots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "",
        spaceId: null,
        computerBinding: { serverId: "host" },
      } as DotsData["dots"][number],
    ],
    chats: CHATS,
  };
}

async function mount(width = 1440) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = "light";
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const data = device();
  await act(async () =>
    root.render(
      <CommandCenterProvider>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <BottomSheetModalProvider>
            <SharedScreenTheme>
              <BotsFrame
                data={data}
                hostId="host"
                linkedBotId={width < 600 ? "writer" : null}
                turnOff={NOTHING}
                openInCurrent={openInCurrent}
              />
            </SharedScreenTheme>
          </BottomSheetModalProvider>
        </QueryClientProvider>
      </CommandCenterProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

/** Opens the place the way the Bot panel's Apps row does. */
async function openApps(width = 1440) {
  await mount(width);
  await page.getByTestId("bots-next-chat-settings").click();
  await page.getByTestId("fake-bot-panel-apps").click();
  await expect.element(page.getByTestId("bots-next-upkeep-place")).toBeVisible();
}

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe("the Apps place", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: shows where each connection stands for this Bot and its skills, and writes nothing`, async () => {
      await openApps(width);
      await expect
        .element(page.getByTestId("bots-next-upkeep-heading"))
        .toHaveTextContent("Writer's apps");
      await expect.element(page.getByText("Connected tools")).toBeVisible();
      const place = testId("bots-next-upkeep-place")!.textContent ?? "";
      expect(place).toContain("mail");
      expect(place).toContain("On for this Bot.");
      // The computer switched files off, the Bot's own switch for calendar is off.
      expect(place).toContain("Switched off on this computer.");
      expect(place).toContain("Off for this Bot.");
      await expect.element(page.getByText("Weekly recap")).toBeVisible();
      expect(connectionWrites()).toEqual([]);
      expect(skillWrites()).toEqual([]);
    });
  }

  it("says a connection asks first when the computer's mode is Ask", async () => {
    hostMode = "ask";
    await openApps();
    await expect.element(page.getByText("On. Asks you first.")).toBeVisible();
    expect(connectionWrites()).toEqual([]);
  });

  it("starts with every skill off, and switches one on and off through the computer", async () => {
    await openApps();
    const toggle = page.getByRole("switch", { name: "Use Weekly recap" });
    await expect.element(toggle).not.toBeChecked();
    await toggle.click();
    await expect.element(toggle).toBeChecked();
    expect(skillWrites()).toEqual(["set_skill_grant"]);
    expect([...switchedOn]).toEqual(["weekly-recap"]);
    await toggle.click();
    await expect.element(toggle).not.toBeChecked();
    expect(skillWrites()).toEqual(["set_skill_grant", "set_skill_grant"]);
    expect([...switchedOn]).toEqual([]);
    expect(connectionWrites()).toEqual([]);
  });

  it("mounts the Slack association for this Bot and its computer", async () => {
    await openApps();
    await expect.element(page.getByTestId("fake-slack")).toHaveTextContent("host:writer");
  });

  it("opens the review of each tool in place instead of the current layout", async () => {
    await openApps();
    await page.getByTestId("bots-next-apps-tools").click();
    await expect
      .element(page.getByTestId("bots-next-upkeep-heading"))
      .toHaveTextContent("Writer's tools");
    expect(openInCurrent).not.toHaveBeenCalled();
  });

  it("opens the Bot's settings at its capabilities to change what it may use", async () => {
    await openApps();
    await page.getByTestId("bots-next-apps-settings").click();
    expect(testId("bots-next-upkeep-place")).toBeNull();
    await expect
      .element(page.getByTestId("fake-bot-panel-group"))
      .toHaveTextContent("capabilities");
  });

  it("lists the computer's connections read only, and goes back", async () => {
    await openApps();
    await page.getByTestId("bots-next-apps-list").click();
    await expect
      .element(page.getByTestId("bots-next-upkeep-heading"))
      .toHaveTextContent("Connections");
    await expect.element(page.getByText("mail")).toBeVisible();
    const place = testId("bots-next-upkeep-place")!.textContent ?? "";
    // Nothing to add, connect or remove: connections are added in Amble's own settings.
    expect(place).not.toContain("Connect an app");
    expect(place).not.toContain("Add custom MCP");
    expect(connectionWrites()).toEqual([]);
    await page.getByTestId("bots-next-connections-back").click();
    await expect.element(page.getByText("Connected tools")).toBeVisible();
  });

  it("opens the Vault from Connections, with the computer's own saved sign-ins", async () => {
    await openApps();
    await page.getByTestId("bots-next-apps-list").click();
    await page.getByText("Vault").click();
    await expect.element(page.getByTestId("bots-next-upkeep-heading")).toHaveTextContent("Vault");
    await expect.element(page.getByTestId("fake-saved-sign-ins")).toBeVisible();
    expect(connectionWrites()).toEqual([]);
    await page.getByTestId("bots-next-connections-back").click();
    await expect
      .element(page.getByTestId("bots-next-upkeep-heading"))
      .toHaveTextContent("Connections");
  });
});
