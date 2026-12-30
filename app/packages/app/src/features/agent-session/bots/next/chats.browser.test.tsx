// The Chats places of the new Bots layout: every chat a Bot has and every team chat in one list,
// a row opening its Bot's chat or the project's Coordinator, and New chat. Nothing is written to a
// computer from the list; a team is never given a member by opening it.
import React, { act, useSyncExternalStore } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { dotsRepository } from "../device-store";
import { sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { emptyDotsData, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost, type SeamClient, type SeamHost } from "../seams/host";
import { startGroup } from "./new-group";
import { deviceRooms } from "./host-binding";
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
// The Bot panel and the run audit have their own suites; neither is part of the Chats places.
vi.mock("./bot-panel", () => ({
  BotPanel: () => React.createElement("div", { "data-testid": "fake-bot-panel" }, "Bot settings"),
}));
vi.mock("../run-audit", () => ({ RunAuditSection: () => null }));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({
    getClient: () => world.client,
    getSnapshot: () => ({}),
    // What the chats list reads to place each chat's agent.
    subscribeAll: () => () => undefined,
    getVersion: () => 0,
    refreshDirectories: async () => undefined,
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
  useHostRuntimeConnectionStatuses: () => new Map(),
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
const COORDINATOR_AGENT = "33333333-3333-4333-8333-333333333333";
const COORDINATOR = "coordinator-p1";
const chat = (
  draftId: string,
  dotId: string,
  title: string,
  agentId: string,
  createdAt: number,
) => ({
  draftId,
  dotId,
  pageId: null,
  title,
  createdAt,
  serverId: "host",
  workspaceId: "w",
  agentId,
});
const CHATS = [
  chat("c1", "writer", "Notes", WRITER_AGENT, 1),
  chat("c3", COORDINATOR, "Launch plan", COORDINATOR_AGENT, 3),
];

let sent: Array<[string, unknown]> = [];
let cleanup: (() => Promise<void>) | null = null;

/** Everything sent to the computer that changes or answers something. */
function writes(): string[] {
  return sent.map(([method]) => method);
}

function dot(id: string, name: string) {
  return { id, name, instructions: "", spaceId: null };
}

/** Writer and Scout are the project's Bots; its Coordinator exists unless `withCoordinator` is off. */
/** Captures only when a run asks for them (VITE_AMBLE_PANE_SHOTS names the folder). */
async function shot(name: string) {
  const dir = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
  if (dir) await page.screenshot({ path: `${dir}/chats-${name}.png` });
}

function device(withCoordinator = true): DotsData {
  return {
    ...emptyDotsData(),
    selectedDotId: "writer",
    dots: [
      dot("writer", "Writer"),
      dot("scout", "Scout"),
      ...(withCoordinator ? [dot(COORDINATOR, "Launch Coordinator")] : []),
    ] as DotsData["dots"],
    chats: withCoordinator ? CHATS : CHATS.slice(0, 1),
    projects: [{ id: "p1", name: "Launch", spaceId: null, dotIds: ["writer", "scout"] }],
  };
}

function bind(data: () => DotsData, frame: Partial<SeamHost> = {}) {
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
        bots: data().dots.map((row) => ({
          id: row.id,
          name: row.name,
          instructions: "",
          spaceId: null,
        })),
        spaces: [],
        projects: [],
        chats: data().chats,
      },
    }),
    sendAgentMessage: async (agentId: string) => {
      sent.push(["sendAgentMessage", agentId]);
      return { deliveryStatus: "delivered" };
    },
    cancelAgent: async (agentId: string) => {
      sent.push(["cancelAgent", agentId]);
    },
    scheduleList: async () => ({ requestId: "r", error: null, schedules: [] }),
  };
  world.client = client;
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    ...frame,
    botOrder: () => data().dots.map((row) => row.id),
    rooms: () => deviceRooms(data()),
    agents: () => [
      {
        id: WRITER_AGENT,
        title: "Notes",
        running: false,
        updatedAt: 1_000,
        lastMessage: "Sent the draft",
      },
      {
        id: COORDINATOR_AGENT,
        title: "Launch plan",
        running: true,
        updatedAt: 3_000,
        lastMessage: "Handed the brief to Writer",
      },
    ],
  });
  reportSessionChanged();
}

beforeEach(() => {
  sent = [];
  setKeyStoreForTests({ getItem: async () => null, setItem: async () => undefined });
  bind(() => device());
});

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  bindSeamHost(null);
  reportSessionChanged();
  sharedNavigation.reset();
  vi.unstubAllGlobals();
});

async function mount(
  width = 1440,
  data: DotsData = device(),
  tab: "bots" | "conversations" = "bots",
  /** Redraw with the device's Bots as they change, as the app's entry does. */
  live = false,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = "light";
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  if (tab !== "bots") sharedNavigation.reset({ view: tab, params: {} });
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const snapshot = () => (live ? dotsRepository.getSnapshot().data : data);
  function Frame() {
    return (
      <BotsFrame
        data={useSyncExternalStore(dotsRepository.subscribe, snapshot, snapshot)}
        hostId="host"
        linkedBotId={null}
      />
    );
  }
  await act(async () =>
    root.render(
      <CommandCenterProvider>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <BottomSheetModalProvider>
            <SharedScreenTheme>
              <Frame />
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

const coordinatorIsSaved = () =>
  dotsRepository.getSnapshot().data.dots.some((row) => row.id === COORDINATOR);

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe("the Chats places", () => {
  it("1440px: the column's Chats button lists Bot chats and the team chat, and writes nothing", async () => {
    await mount();
    await page.getByTestId("bot-footer-chats").click();
    await expect.element(page.getByTestId("bots-next-conversations-place")).toBeVisible();
    await expect
      .element(page.getByTestId("bots-next-conversations-place").getByText("Notes"))
      .toBeVisible();
    // The team chat is the project, with its Coordinator working; the Coordinator's own chat is
    // not listed a second time.
    await expect
      .element(
        page.getByTestId("bots-next-conversations-place").getByText("Launch", { exact: true }),
      )
      .toBeVisible();
    await expect.element(page.getByText("Handed the brief to Writer")).toBeVisible();
    expect(testId("bots-next-conversations-place")?.textContent).not.toContain("Launch plan");
    expect(writes()).toEqual([]);
  });

  it("390px: the Chats tab lists them and New chat opens a place", async () => {
    await mount(390, device(), "conversations");
    await expect.element(page.getByText("Notes")).toBeVisible();
    await expect.element(page.getByText("Launch", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "New chat" }).click();
    await expect.element(page.getByTestId("bots-next-new-conversation-place")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Talk to Writer" })).toBeVisible();
    expect(writes()).toEqual([]);
  });

  it("R3 searches chat titles and team names, says when nothing matches, and writes nothing", async () => {
    await mount(390, device(), "conversations");
    const field = page.getByPlaceholder("Search chats");
    await field.fill("Notes");
    await expect.element(page.getByText("Notes")).toBeVisible();
    expect(page.getByText("Handed the brief to Writer").query()).toBeNull();
    await field.fill("Launch");
    await expect.element(page.getByText("Handed the brief to Writer")).toBeVisible();
    expect(page.getByText("Notes").query()).toBeNull();
    await field.fill("zzz");
    await expect.element(page.getByText("No matches")).toBeVisible();
    expect(writes()).toEqual([]);
  });

  it("a Bot's chat row opens that Bot's chat", async () => {
    await mount();
    await page.getByTestId("bot-footer-chats").click();
    await page.getByTestId("bots-next-conversations-place").getByText("Notes").click();
    await expect.element(page.getByTestId("fake-conversation")).toHaveTextContent(WRITER_AGENT);
    expect(testId("bots-next-conversations-place")).toBeNull();
    expect(writes()).toEqual([]);
  });

  it("gives the Coordinator no row in the selector: the team row opens it", async () => {
    await mount();
    const team = page.getByTestId("bot-board-project-p1");
    await expect.element(team).toBeVisible();
    await expect.element(page.getByTestId("bot-board-bot-writer")).toBeVisible();
    expect(testId(`bot-board-bot-${COORDINATOR}`)).toBeNull();
    // The shown Bot's row is highlighted; once its team chat shows, the team row is instead.
    const background = (id: string) => getComputedStyle(testId(id)!).backgroundColor;
    const highlighted = background("bot-board-bot-writer");
    expect(background("bot-board-project-p1")).not.toBe(highlighted);
    await team.click();
    await expect
      .element(page.getByTestId("fake-conversation"))
      .toHaveTextContent(COORDINATOR_AGENT);
    await page.getByRole("heading").first().hover();
    await expect.poll(() => background("bot-board-project-p1")).toBe(highlighted);
    expect(background("bot-board-bot-writer")).not.toBe(highlighted);
  });

  it("the team chat opens the project's Coordinator and its newest chat", async () => {
    await mount();
    await page.getByTestId("bot-footer-chats").click();
    await page
      .getByTestId("bots-next-conversations-place")
      .getByText("Launch", { exact: true })
      .click();
    await expect
      .element(page.getByTestId("fake-conversation"))
      .toHaveTextContent(COORDINATOR_AGENT);
    expect(testId("bots-next-conversations-place")).toBeNull();
    expect(writes()).toEqual([]);
  });

  it("a team chat whose Coordinator is not made yet makes it and adds nobody to the project", async () => {
    await dotsRepository.load();
    const project = { id: "p1", name: "Launch", spaceId: null, dotIds: ["writer", "scout"] };
    dotsRepository.change((current) => ({
      ...current,
      dots: [dot("writer", "Writer"), dot("scout", "Scout")] as DotsData["dots"],
      projects: [project],
      chats: [],
    }));
    const data = dotsRepository.getSnapshot().data;
    bind(() => data);
    await mount(1440, data);
    await page.getByTestId("bot-footer-chats").click();
    await page
      .getByTestId("bots-next-conversations-place")
      .getByText("Launch", { exact: true })
      .click();
    await expect.poll(coordinatorIsSaved).toBe(true);
    // Nothing was added to the project, and no computer was written to.
    expect(dotsRepository.getSnapshot().data.projects?.[0]?.dotIds).toEqual(["writer", "scout"]);
    expect(writes()).toEqual([]);
  });

  it("New group makes a project of the picked Bots with no Space and opens its Coordinator", async () => {
    await dotsRepository.load();
    dotsRepository.change((current) => ({
      ...current,
      dots: [dot("writer", "Writer"), dot("scout", "Scout")] as DotsData["dots"],
      projects: [],
      chats: [],
    }));
    bind(() => dotsRepository.getSnapshot().data, { startGroup });
    await mount(1440, dotsRepository.getSnapshot().data, "bots", true);
    await page.getByTestId("bot-footer-chats").click();
    await page.getByRole("button", { name: "New chat" }).click();
    await page.getByRole("button", { name: "New group" }).click();
    await page.getByRole("checkbox", { name: "Writer" }).click();
    await page.getByRole("checkbox", { name: "Scout" }).click();
    await page.getByRole("button", { name: "Start group with 2 Bots" }).click();
    await expect
      .poll(() => dotsRepository.getSnapshot().data.projects ?? [])
      .toMatchObject([{ name: "Writer, Scout", spaceId: null, dotIds: ["writer", "scout"] }]);
    const project = dotsRepository.getSnapshot().data.projects![0]!;
    // The team chat opened: its Coordinator exists, with no Space and nobody else added.
    const botNames = () => dotsRepository.getSnapshot().data.dots.map((row) => row.name);
    await expect.poll(botNames).toContain("Writer, Scout Coordinator");
    expect(dotsRepository.getSnapshot().data.dots.at(-1)).toMatchObject({ spaceId: null });
    expect(project.dotIds).toEqual(["writer", "scout"]);
    expect(testId("bots-next-new-conversation-place")).toBeNull();
    expect(writes()).toEqual([]);
  });

  it("New chat with one Bot opens that Bot; a group with no frame to make it is refused in words", async () => {
    await mount(1440);
    await page.getByTestId("bot-footer-chats").click();
    await page.getByRole("button", { name: "New chat" }).click();
    await expect.element(page.getByTestId("bots-next-new-conversation-place")).toBeVisible();
    await page.getByRole("button", { name: "New group" }).click();
    await page.getByRole("checkbox", { name: "Writer" }).click();
    await page.getByRole("checkbox", { name: "Scout" }).click();
    await page.getByRole("button", { name: "Start group with 2 Bots" }).click();
    await expect
      .element(page.getByText("Starting a group chat from here is not available in Amble."))
      .toBeVisible();
    await page.getByRole("button", { name: "Talk to one Bot" }).click();
    await page.getByRole("button", { name: "Talk to Scout" }).click();
    await expect
      .element(page.getByTestId("bots-next-new-conversation-place"))
      .not.toBeInTheDocument();
    expect(writes()).toEqual([]);
  });
});

const CHECK_IN = {
  id: "s1",
  name: "Check-in: Launch brief",
  prompt: "p",
  cadence: { type: "cron", expression: "0 * * * *", timezone: "UTC" },
  target: { type: "agent", agentId: WRITER_AGENT },
  status: "active",
  createdAt: "2026-11-22T00:00:00.000Z",
  updatedAt: "2026-11-22T00:00:00.000Z",
  nextRunAt: "2026-11-22T10:00:00.000Z",
  lastRunAt: null,
  pausedAt: null,
  expiresAt: null,
  maxRuns: null,
};

/** The computer holds one check-in of Writer's whose last result needs the person. */
function addCheckIn() {
  Object.assign(world.client as object, {
    scheduleList: async () => ({ requestId: "r", error: null, schedules: [CHECK_IN] }),
    scheduleLogs: async () => ({
      requestId: "r",
      error: null,
      runs: [
        {
          id: "run",
          scheduledFor: "2026-11-22T09:00:00.000Z",
          startedAt: "2026-11-22T09:00:00.000Z",
          endedAt: "2026-11-22T09:00:30.000Z",
          status: "succeeded",
          agentId: WRITER_AGENT,
          output: "Looked.\nNeeds you: Reply to Dana",
          error: null,
        },
      ],
    }),
  });
}

// A wide window shows Chats in a place beside the column; on a phone it is the tab itself.
async function openTeamRoom(phone = false) {
  const list = phone ? page : page.getByTestId("bots-next-conversations-place");
  await list.getByText("Launch", { exact: true }).click();
  await expect.element(page.getByTestId("fake-conversation")).toHaveTextContent(COORDINATOR_AGENT);
}

describe("a project's room", () => {
  it("1440px: the Coordinator's chat under the room header, with the project's items beside it", async () => {
    addCheckIn();
    await mount();
    await page.getByTestId("bot-footer-chats").click();
    await openTeamRoom();
    await expect.element(page.getByTestId("bot-project-room-header")).toHaveTextContent("Launch");
    await expect.element(page.getByTestId("bots-next-room-pane")).toBeVisible();
    await expect.element(page.getByTestId("bot-project-space-row")).toBeInTheDocument();
    await expect.element(page.getByText("Reply to Dana")).toBeInTheDocument();
    await expect.element(page.getByTestId("fake-conversation")).toBeVisible();
    // The Coordinator's chats are listed under the project's settings.
    await expect.element(page.getByTestId("bot-settings-chats")).toBeInTheDocument();
    // The project settings header has no X: the chat header's sidebar button closes it instead.
    expect(testId("bot-project-sidebar-close")).toBeNull();
    await page.getByTestId("bots-next-chat-settings").click();
    await expect.element(page.getByTestId("bots-next-room-pane")).not.toBeInTheDocument();
    expect(testId("bots-next-right")).toBeNull();
    // With no sidebar open, the same button opens Bot settings; closing it leaves both closed.
    await page.getByTestId("bots-next-chat-settings").click();
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    await page.getByTestId("bots-next-chat-settings").click();
    expect(testId("fake-bot-panel")).toBeNull();
    expect(testId("bots-next-room-pane")).toBeNull();
    // The room header's Project settings button brings its pane back.
    await page.getByTestId("bot-project-settings-toggle").click();
    await expect.element(page.getByTestId("bots-next-room-pane")).toBeVisible();
    expect(writes()).toEqual([]);
  });

  it("390px: the pane takes the chat's place and closing it returns to the same chat", async () => {
    addCheckIn();
    await mount(390, device(), "conversations");
    await openTeamRoom(true);
    await expect.element(page.getByTestId("bot-project-room-header")).toBeVisible();
    expect(testId("bots-next-room-pane")).toBeNull();
    const chatNode = testId("fake-conversation");
    await page.getByTestId("bot-project-settings-toggle").click();
    await expect.element(page.getByTestId("bots-next-room-pane")).toBeVisible();
    await expect.element(page.getByText("Reply to Dana")).toBeInTheDocument();
    await expect.element(page.getByTestId("fake-conversation")).not.toBeVisible();
    expect(testId("bot-project-sidebar-close")).toBeNull();
    await page.getByTestId("bots-next-room-back").click();
    await expect.element(page.getByTestId("fake-conversation")).toBeVisible();
    // The chat stayed mounted, so a draft in it would still be there.
    expect(testId("fake-conversation")).toBe(chatNode);
    expect(writes()).toEqual([]);
  });

  /** The sheet's own Close button: the place inside it has none. */
  const closeSpaceSheet = async () => {
    const sheet = page.getByTestId("bots-next-room-space");
    // This suite loads the Bots words only, so the sheet shows its key.
    await sheet.getByRole("button", { name: "common.actions.close" }).click();
  };

  for (const width of [1440, 390]) {
    it(`${width}px: the Space row opens the Space over the room, and closing returns`, async () => {
      const data: DotsData = {
        ...device(),
        spaces: [{ id: "notes", name: "Marketing Team", description: "" }],
        projects: [{ id: "p1", name: "Launch", spaceId: "notes", dotIds: ["writer", "scout"] }],
      };
      await mount(width, data, "conversations");
      if (width > 600) await page.getByTestId("bot-footer-chats").click();
      await openTeamRoom(width < 600);
      if (width < 600) await page.getByTestId("bot-project-settings-toggle").click();
      expect(document.body.textContent).not.toContain("Open project Space");
      await page.getByTestId("bot-project-space-row").click();
      await expect.element(page.getByTestId("bots-next-room-space")).toBeVisible();
      await expect.element(page.getByTestId("bots-next-spaces")).toBeVisible();
      await closeSpaceSheet();
      await expect.element(page.getByTestId("bots-next-room-space")).not.toBeInTheDocument();
      await expect.element(page.getByTestId("bots-next-room-pane")).toBeVisible();
      // The Space row carries the Space's page count and opens the same modal.
      const row = page.getByTestId("bot-project-space-row");
      await expect.element(row).toHaveTextContent("Space0 pages");
      await row.click();
      await expect.element(page.getByTestId("bots-next-room-space")).toBeVisible();
      await shot(`space-modal-${width}`);
      await closeSpaceSheet();
      await expect.element(page.getByTestId("bots-next-room-space")).not.toBeInTheDocument();
      await shot(`space-row-${width}`);
    });
  }

  it("a project without a Space picks or creates one from the Space row", async () => {
    // A live frame draws what the repository holds, so put the project there first.
    await dotsRepository.load();
    dotsRepository.change(() => device());
    await mount(1440, dotsRepository.getSnapshot().data, "conversations", true);
    await page.getByTestId("bot-footer-chats").click();
    await openTeamRoom();
    const row = page.getByTestId("bot-project-space-row");
    await expect.element(row).toHaveTextContent("SpaceChoose a Space");
    await row.click();
    // The picker draws in the overlay layer; another "New Space" label sits under it in the page.
    await page
      .elementLocator(document.getElementById("overlay-root")!)
      .getByText("New Space", { exact: true })
      .click();
    await expect.element(row).toHaveTextContent("Space0 pages");
    const project = dotsRepository.getSnapshot().data.projects?.[0];
    expect(project?.spaceId).toBeTruthy();
  });

  it("an ordinary Bot's chat is not a room", async () => {
    await mount();
    await page.getByTestId("bot-footer-chats").click();
    await page.getByTestId("bots-next-conversations-place").getByText("Notes").click();
    await expect.element(page.getByTestId("fake-conversation")).toHaveTextContent(WRITER_AGENT);
    expect(testId("bot-project-room")).toBeNull();
    expect(testId("bots-next-room-pane")).toBeNull();
  });
});
