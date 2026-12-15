// Run status, the grid and the switching keys in the new Bots layout (`DESIGN.md` §2, §5): a row
// says when a run finished or failed until its chat has been seen, the list can be drawn as a
// compact grid that keeps each Bot's menu, and the switching actions move between Bots.
import React, { act, useContext } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRoot } from "react-dom/client";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { ComposerAutoFocusContext } from "@/composer/auto-focus";
import type { KeyboardActionDefinition } from "@/keyboard/keyboard-action-dispatcher";
import {
  KeyboardActionDispatcherProvider,
  useKeyboardActionDispatcher,
} from "@/keyboard/keyboard-action-dispatcher-context";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { dotsRepository } from "../device-store";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost, type SeamClient } from "../seams/host";
import { setKeyStoreForTests } from "../seams/storage";
import { BotsFrame } from "./frame";
import { useBotListViewStore } from "./list-view-store";
import { createNamedBot } from "./new-bot";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
    // The test runner keeps the runtime at one breakpoint: read it from the window, as a phone would.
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
vi.mock("../bots-overview/use-row-facts", () => ({
  useBotRowFacts: () => ({ facts: new Map(), setSchedulePaused: async () => true }),
}));
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../bot-look-picker", () => ({ BotLookPicker: () => null }));
// The canonical chat has its own suites: here it says which chat it is, and whether its composer
// may take the keyboard.
vi.mock("../conversation-panel", () => ({
  BotsConversationPanel: function Chat({ selection }: { selection: { draftId: string } }) {
    return React.createElement("div", {
      "data-testid": "shown-chat",
      "data-draft": selection.draftId,
      "data-autofocus": String(useContext(ComposerAutoFocusContext)),
    });
  },
}));
const read = vi.hoisted(() => ({ agents: [] as string[] }));
// Marking a chat read goes to the computer; here the computer's answer lands at once.
vi.mock("@/workspace/clear-agent-attention", () => ({
  clearAgentAttentionOnSelect: (serverId: string, agentId: string) => {
    read.agents.push(agentId);
    useSessionStore.getState().setAgents(serverId, (current) => {
      const next = new Map(current);
      const agent = next.get(agentId);
      if (agent) next.set(agentId, { ...agent, requiresAttention: false, attentionReason: null });
      return next;
    });
  },
}));

const BOTS: Dot[] = ["planner", "scout", "writer"].map((id) => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  instructions: "",
  spaceId: null,
}));

function chat(dotId: string, title: string): DotChat {
  return {
    dotId,
    draftId: `draft-${dotId}`,
    pageId: null,
    serverId: "host",
    agentId: `agent-${dotId}`,
    workspaceId: `workspace-${dotId}`,
    title,
    createdAt: 1_000,
  };
}

/** What the computer says about each chat's agent: an unread finished or failed run, or none. */
function seedAgents(runs: Record<string, "finished" | "error" | null>) {
  const store = useSessionStore.getState();
  store.initializeSession("host", null, 1);
  store.setAgents(
    "host",
    new Map(
      Object.entries(runs).map(([dotId, reason]) => [
        `agent-${dotId}`,
        {
          id: `agent-${dotId}`,
          serverId: "host",
          status: "idle",
          requiresAttention: reason !== null,
          attentionReason: reason,
          attentionTimestamp: reason ? new Date(2_000) : null,
          archivedAt: null,
          pendingPermissions: [],
        } as unknown as Agent,
      ]),
    ),
  );
  for (const dotId of Object.keys(runs))
    store.markAgentHistorySynchronized("host", `agent-${dotId}`);
}

let cleanup: (() => Promise<void>) | null = null;
let dispatch: (action: KeyboardActionDefinition) => boolean = () => false;

function Keyboard() {
  const dispatcher = useKeyboardActionDispatcher();
  dispatch = (action) => dispatcher.dispatch(action);
  return null;
}

beforeEach(async () => {
  read.agents = [];
  useBotListViewStore.setState({ view: "list" });
  await dotsRepository.load();
  const saved: Record<string, string> = {};
  setKeyStoreForTests({
    getItem: async (key) => saved[key] ?? null,
    setItem: async (key, value) => {
      saved[key] = value;
    },
  });
  const client = {
    getLastServerInfoMessage: () => ({ permissions: ["daemon.manage"], features: {} }),
    bots: async () => ({
      type: "document",
      generation: 1,
      document: { version: 1, bots: BOTS, spaces: [], projects: [], chats: [] },
    }),
    scheduleList: async () => ({ schedules: [], error: null }),
  };
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    botOrder: () => BOTS.map((bot) => bot.id),
    nameNewBot: createNamedBot,
  });
  reportSessionChanged();
});

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  useSessionStore.getState().clearSession("host");
  bindSeamHost(null);
  reportSessionChanged();
  sharedNavigation.reset();
  vi.unstubAllGlobals();
});

const NOTHING = () => undefined;

async function mount(width = 1440) {
  const data: DotsData = {
    ...emptyDotsData(),
    dots: BOTS,
    selectedDotId: "writer",
    chats: [chat("planner", "Launch plan"), chat("scout", "Find the logs"), chat("writer", "Note")],
  };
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
  await act(async () =>
    root.render(
      <KeyboardActionDispatcherProvider>
        <Keyboard />
        <CommandCenterProvider>
          <QueryClientProvider client={client}>
            <ReducedMotionConfig mode={ReduceMotion.Always} />
            <BottomSheetModalProvider>
              <SharedScreenTheme>
                <BotsFrame
                  data={data}
                  hostId="host"
                  linkedBotId={null}
                  openInCurrent={NOTHING}
                  showBotsSettings={NOTHING}
                />
              </SharedScreenTheme>
            </BottomSheetModalProvider>
          </QueryClientProvider>
        </CommandCenterProvider>
      </KeyboardActionDispatcherProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

const row = (botId: string) => page.getByTestId(`bot-board-bot-${botId}`);
const marker = (botId: string) => document.querySelector(`[data-testid="bot-board-dot-${botId}"]`);
const shownChat = () =>
  document.querySelector<HTMLElement>('[data-testid="shown-chat"]')?.dataset ?? {};

async function press(action: KeyboardActionDefinition) {
  let handled = false;
  await act(async () => {
    handled = dispatch(action);
  });
  return handled;
}
const step = (delta: 1 | -1) => press({ id: "bots.navigate-relative", delta, scope: "global" });
const position = (index: number) => press({ id: "bots.navigate-index", index, scope: "global" });

describe("run status, the grid and switching in the new layout", () => {
  for (const width of [1440, 390]) {
    it(`${width}px: says which run finished or failed, in the list and in the grid`, async () => {
      seedAgents({ planner: "error", scout: "finished", writer: null });
      await mount(width);
      await expect.element(row("planner")).toHaveTextContent("Failed · Launch plan");
      await expect.element(row("scout")).toHaveTextContent("Finished · Find the logs");
      expect(marker("planner")).not.toBeNull();
      expect(marker("scout")).not.toBeNull();

      await page.getByTestId("bot-board-view").click();
      await expect.element(page.getByTestId("bot-board-grid")).toBeVisible();
      await expect.element(row("planner")).toHaveTextContent("Failed · Launch plan");
      await expect.element(row("scout")).toHaveTextContent("Finished · Find the logs");
      expect(marker("planner")).not.toBeNull();
      await expect
        .element(page.getByRole("button", { name: "More actions for Scout" }))
        .toBeVisible();
      // Three short names sit side by side rather than one under another.
      const tops = ["planner", "scout", "writer"].map(
        (id) => row(id).element().getBoundingClientRect().top,
      );
      expect(new Set(tops).size).toBe(1);

      await page.getByTestId("bot-board-view").click();
      await expect.poll(() => document.querySelector('[data-testid="bot-board-grid"]')).toBeNull();
    });
  }

  it("lists Bots one to a row until the grid is chosen, and keeps the choice", async () => {
    seedAgents({ planner: null, scout: null, writer: null });
    await mount();
    await expect.element(row("writer")).toBeVisible();
    expect(document.querySelector('[data-testid="bot-board-grid"]')).toBeNull();
    await page.getByTestId("bot-board-view").click();
    expect(useBotListViewStore.getState().view).toBe("grid");
  });

  it("opens the chat that holds the result, and clears only that one", async () => {
    seedAgents({ planner: "error", scout: "finished", writer: null });
    await mount();
    await expect.element(row("scout")).toHaveTextContent("Finished · Find the logs");
    await row("scout").click();
    await expect.poll(() => shownChat().draft).toBe("draft-scout");
    await expect.poll(() => read.agents).toEqual(["agent-scout"]);
    await expect.element(row("scout")).toHaveTextContent("Ready when you are");
    expect(marker("scout")).toBeNull();
    await expect.element(row("planner")).toHaveTextContent("Failed · Launch plan");
  });

  it("moves to the next, previous and numbered Bot, leaving the keyboard out of the composer", async () => {
    seedAgents({ planner: null, scout: null, writer: null });
    await mount();
    await expect.poll(() => shownChat().draft).toBe("draft-writer");
    expect(shownChat().autofocus).toBe("true");

    expect(await step(1)).toBe(true);
    await expect.poll(() => shownChat().draft).toBe("draft-planner");
    expect(shownChat().autofocus).toBe("false");
    await step(1);
    await expect.poll(() => shownChat().draft).toBe("draft-scout");
    await step(-1);
    await expect.poll(() => shownChat().draft).toBe("draft-planner");
    await position(3);
    await expect.poll(() => shownChat().draft).toBe("draft-writer");
    expect(await position(9)).toBe(false);

    // A press on a row is the person choosing: the composer takes the keyboard as before.
    await row("scout").click();
    await expect.poll(() => shownChat().draft).toBe("draft-scout");
    expect(shownChat().autofocus).toBe("true");
  });
});
