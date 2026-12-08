// Memories and research in the new Bots layout: one Bot's memories, research, what it learned from
// its chats and the proposals waiting on the person, through Amble's own knowledge panel and the
// host's knowledge requests. Nothing here is a second mechanism, and no part of it goes to the
// current layout.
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
  BotPanel: (props: { showUpkeep(place: "memory" | "skills", botId: string): void }) =>
    React.createElement(
      "div",
      null,
      ...(["memory", "skills"] as const).map((place) =>
        React.createElement(
          "button",
          {
            key: place,
            type: "button",
            "data-testid": `fake-bot-panel-${place}`,
            onClick: () => props.showUpkeep(place, "writer"),
          },
          place,
        ),
      ),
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
const CHATS = [
  {
    draftId: "old",
    dotId: "writer",
    pageId: null,
    title: "Older notes",
    createdAt: 1,
    serverId: "host",
    workspaceId: "w-old",
    agentId: "22222222-2222-4222-8222-222222222222",
  },
  {
    draftId: "c1",
    dotId: "writer",
    pageId: null,
    title: "Notes",
    createdAt: 2,
    serverId: "host",
    workspaceId: "w",
    agentId: WRITER_AGENT,
  },
];

let sent: Array<[string, Record<string, unknown>]> = [];
let cleanup: (() => Promise<void>) | null = null;
let features: Record<string, boolean> = {};
const openInCurrent = vi.fn();
const NOTHING = () => undefined;

function knowledgeRequests(action?: string): Array<Record<string, unknown>> {
  return sent
    .filter(
      ([method, request]) => method === "botKnowledge" && (!action || request.action === action),
    )
    .map(([, request]) => request);
}

beforeEach(() => {
  sent = [];
  features = { botKnowledge: true };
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
    botKnowledge: async (request: Record<string, unknown>) => {
      sent.push(["botKnowledge", request]);
      if (request.action === "list_skills") return { type: "skills", skills: [] };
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

/** Memory or Skills, the way the Bot panel's rows reach them. */
async function openPlace(row: "memory" | "skills", width = 1440) {
  await mount(width);
  await page.getByTestId("bots-next-chat-settings").click();
  await page.getByTestId(`fake-bot-panel-${row}`).click();
  await expect.element(page.getByTestId("bots-next-upkeep-place")).toBeVisible();
}

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe("Memories and research", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: opens in place from Memory for the Bot's newest chat, and not in the current layout`, async () => {
      await openPlace("memory", width);
      await page.getByTestId("bots-next-memory-research").click();
      await expect
        .element(page.getByTestId("bots-next-upkeep-heading"))
        .toHaveTextContent("Writer's memories and research");
      await expect.element(page.getByTestId("bots-next-knowledge")).toBeVisible();
      await expect.element(page.getByText("Computer: host")).toBeVisible();
      expect(openInCurrent).not.toHaveBeenCalled();
      // The host is asked for the newest chat's agent, never the older one.
      await expect.poll(() => knowledgeRequests().length).toBeGreaterThan(0);
      const agents = new Set(knowledgeRequests().map((request) => request.agentId));
      expect(agents.has("22222222-2222-4222-8222-222222222222")).toBe(false);
    });
  }

  it("opens what the Bot learned from Skills, in place", async () => {
    await openPlace("skills");
    await page.getByTestId("bots-next-skills-review").click();
    await expect
      .element(page.getByTestId("bots-next-upkeep-heading"))
      .toHaveTextContent("Writer's memories and research");
    expect(openInCurrent).not.toHaveBeenCalled();
  });

  it("goes back to Memory when closed", async () => {
    await openPlace("memory");
    await page.getByTestId("bots-next-memory-review").click();
    await expect.element(page.getByTestId("bots-next-knowledge")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    expect(testId("bots-next-knowledge")).toBeNull();
    await expect
      .element(page.getByTestId("bots-next-upkeep-heading"))
      .toHaveTextContent("Writer's memory");
  });

  it("asks nothing of a computer without Bots knowledge support, and says so", async () => {
    features = {};
    await openPlace("memory");
    await page.getByTestId("bots-next-memory-research").click();
    await expect.element(page.getByText(/BOT_KNOWLEDGE_UNAVAILABLE/u)).toBeVisible();
    expect(knowledgeRequests().filter((request) => request.action !== "snapshot")).toEqual([]);
  });
});
