// Activity in the new Bots layout: what one Bot is doing, has lined up and has finished. Running
// chats and the Bot's schedules are listed, a row opens its chat or its routine, work in progress
// can be stopped through the guarded hand-off stop, and nothing else is written.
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
vi.mock("../conversation-panel", () => ({
  BotsConversationPanel: (props: { selection: { target: { agentId?: string } | null } }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-conversation" },
      props.selection.target?.agentId ?? "",
    ),
}));
// The copied page asks before it deletes, through the app's own confirmation.
const asked = vi.hoisted(() => ({ answer: true, titles: [] as string[] }));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (input: { title: string }) => {
    asked.titles.push(input.title);
    return asked.answer;
  },
}));
// The Bot panel is proved by its own suite; here only that its Activity row reaches this place.
vi.mock("./bot-panel", () => ({
  BotPanel: (props: { showUpkeep(place: "bot-activity", botId: string): void }) =>
    React.createElement(
      "button",
      {
        type: "button",
        "data-testid": "fake-bot-panel-activity",
        onClick: () => props.showUpkeep("bot-activity", "writer"),
      },
      "Activity row",
    ),
}));
// The run audit has its own suite and its own host checks; here, that it is mounted for the Bot's
// computer.
vi.mock("../run-audit", () => ({
  RunAuditSection: (props: { serverId: string }) =>
    React.createElement("div", { "data-testid": "fake-run-audit" }, props.serverId),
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

const RUNNING_AGENT = "11111111-1111-4111-8111-111111111111";
const NEWEST_AGENT = "22222222-2222-4222-8222-222222222222";
const CHATS = [
  {
    draftId: "c1",
    dotId: "writer",
    pageId: null,
    title: "Notes",
    createdAt: 1,
    serverId: "host",
    workspaceId: "w",
    agentId: RUNNING_AGENT,
  },
  {
    draftId: "c2",
    dotId: "writer",
    pageId: null,
    title: "Newest",
    createdAt: 2,
    serverId: "host",
    workspaceId: "w",
    agentId: NEWEST_AGENT,
  },
];
const SCHEDULE = {
  id: "s1",
  name: "Weekly recap",
  prompt: "Sum up the week",
  cadence: { type: "cron", expression: "0 9 * * 1", timezone: "Europe/London" },
  target: { type: "agent", agentId: RUNNING_AGENT },
  status: "active",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  nextRunAt: "2026-12-07T09:00:00.000Z",
  lastRunAt: null,
  pausedAt: null,
  expiresAt: null,
  maxRuns: null,
  runs: [],
};

let sent: Array<[string, unknown]> = [];
let cleanup: (() => Promise<void>) | null = null;
const openInCurrent = vi.fn();
const NOTHING = () => undefined;

/** Everything sent to the computer that changes something. */
function writes(): string[] {
  return sent.map(([method]) => method).filter((method) => method === "cancelAgent");
}

beforeEach(() => {
  sent = [];
  openInCurrent.mockReset();
  setKeyStoreForTests({ getItem: async () => null, setItem: async () => undefined });
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage", "automation.manage", "workspace.write"],
      features: {},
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
    scheduleList: async () => ({ requestId: "r", error: null, schedules: [SCHEDULE] }),
    scheduleInspect: async () => ({ requestId: "r", error: null, schedule: SCHEDULE }),
    cancelAgent: async (agentId: string) => {
      sent.push(["cancelAgent", agentId]);
    },
    fetchAgent: async (request: { agentId: string }) => ({
      agent: { id: request.agentId, workspaceId: "w", archivedAt: null, pendingPermissions: [] },
    }),
  };
  world.client = client;
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    botOrder: () => ["writer"],
    agents: () => [
      {
        id: RUNNING_AGENT,
        title: "Notes",
        running: true,
        updatedAt: Date.now(),
        lastMessage: "Drafting the recap",
      },
    ],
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

/** Opens the place the way the Bot panel's Activity row does. */
async function openActivity(width = 1440) {
  await mount(width);
  await page.getByTestId("bots-next-chat-settings").click();
  await page.getByTestId("fake-bot-panel-activity").click();
  await expect.element(page.getByTestId("bots-next-upkeep-place")).toBeVisible();
}

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe("the Activity place", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: lists what runs and the Bot's schedule, and writes nothing`, async () => {
      await openActivity(width);
      await expect
        .element(page.getByTestId("bots-next-upkeep-heading"))
        .toHaveTextContent("Writer's activity");
      await expect.element(page.getByText("Working")).toBeVisible();
      await expect.element(page.getByText("Notes")).toBeVisible();
      await expect.element(page.getByText("Recurring")).toBeVisible();
      await expect.element(page.getByText("Weekly recap")).toBeVisible();
      expect(writes()).toEqual([]);
    });
  }

  it("stops running work through the hand-off stop, once", async () => {
    await openActivity();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect.poll(() => writes()).toEqual(["cancelAgent"]);
    expect(sent.at(-1)).toEqual(["cancelAgent", RUNNING_AGENT]);
  });

  it("opens the chat of a row in the Bot's place", async () => {
    await openActivity();
    // The Bot's newest chat is shown first; the row opens the one that is running.
    await page.getByText("Notes").click();
    await expect.element(page.getByTestId("fake-conversation")).toHaveTextContent(RUNNING_AGENT);
    expect(testId("bots-next-upkeep-place")).toBeNull();
    expect(writes()).toEqual([]);
  });

  it("opens a routine's page from its row", async () => {
    await openActivity();
    await page.getByText("Weekly recap").click();
    await expect.element(page.getByTestId("bots-next-routines-place")).toBeVisible();
    expect(writes()).toEqual([]);
  });

  it("mounts the run audit for the Bot's computer and points to the rest of the activity", async () => {
    await openActivity();
    await expect.element(page.getByTestId("fake-run-audit")).toHaveTextContent("host");
    await page.getByTestId("bots-next-activity-all").click();
    expect(openInCurrent).toHaveBeenCalledWith("writer");
  });
});
