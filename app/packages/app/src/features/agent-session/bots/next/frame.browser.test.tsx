// The new Bots layout at its three widths, light and dark: the Bots column and the chat, with the
// right pane while it has something to show, on a wide window, the column and the chat in between, and the tabs on a phone. Home takes
// the chat's place while no Bot is open; on a phone it is the Bots tab. The Bot
// panel opens in the right pane, or in the chat's place where there is none.
import React, { act } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { router, sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { setBotsLocale, type BotsLocale } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import { emptyDotsData, type DotsData } from "../model";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { BotsFrame } from "./frame";
import { BotsSafeArea } from "./safe-area";

vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const rosterHosts = vi.hoisted(() => ({
  hosts: [] as Array<{ serverId: string; label: string; connections?: object[] }>,
  statuses: new Map<string, string>(),
}));

// Spies, not a factory: a factory that loads the real module waits on itself through its import
// loop, and the file never starts.
vi.mock("@/runtime/host-runtime", { spy: true });
vi.mocked(useHosts).mockImplementation(() => rosterHosts.hosts as never);
vi.mocked(useHostRuntimeConnectionStatuses).mockImplementation(() => rosterHosts.statuses as never);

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
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));
// The frame's chat body is proved by its own suites; here only that the frame places it, and the
// composer's text, matters.
vi.mock("../start-composer", () => ({
  BotsStartComposer: (props: { dot: { name: string }; textRequest?: { text: string } }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-start-composer" },
      React.createElement("span", null, props.dot.name),
      props.textRequest
        ? React.createElement(
            "span",
            { "data-testid": "fake-text-request" },
            props.textRequest.text,
          )
        : null,
    ),
}));
vi.mock("../conversation-panel", () => ({
  BotsConversationPanel: (props: {
    selection: { draftId: string; target: { kind: string } | null };
    companion?: { kind: string } | null;
  }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-conversation-panel" },
      React.createElement("span", { "data-testid": "fake-panel-draft" }, props.selection.draftId),
      props.selection.target?.kind ?? "none",
      React.createElement(
        "span",
        { "data-testid": "fake-panel-companion" },
        props.companion?.kind ?? "none",
      ),
    ),
}));
// The Bot panel (Amble's long settings form) is proved by its own suite; here only where the frame
// puts it, what it was opened at, and that its chat list reaches the chat beside it.
vi.mock("./bot-panel", () => ({
  BotPanel: (props: {
    dot: { id: string };
    group?: string;
    shownDraftId: string | null;
    top?: React.ReactNode;
    close(): void;
    openChat(chat: object): void;
    chatGone(dotId: string, draftId: string): void;
    openCompanion?(view: { kind: string; tab?: string; terminalId?: string }): void;
  }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-bot-panel" },
      props.top,
      React.createElement("span", { "data-testid": "fake-bot-panel-dot" }, props.dot.id),
      React.createElement("span", { "data-testid": "fake-bot-panel-group" }, props.group ?? ""),
      React.createElement("span", { "data-testid": "fake-bot-panel-shown" }, props.shownDraftId),
      React.createElement(
        "button",
        { type: "button", "data-testid": "fake-bot-panel-close", onClick: props.close },
        "Done",
      ),
      React.createElement(
        "button",
        {
          type: "button",
          "data-testid": "fake-bot-panel-open-chat",
          onClick: () =>
            props.openChat({
              draftId: "older",
              dotId: "writer",
              pageId: null,
              title: "Older",
              createdAt: 1,
              serverId: "host",
              workspaceId: "workspace",
              agentId: "agent-1",
            }),
        },
        "Open older",
      ),
      React.createElement(
        "button",
        {
          type: "button",
          "data-testid": "fake-bot-panel-chat-gone",
          onClick: () => props.chatGone("writer", "older"),
        },
        "Delete older",
      ),
      React.createElement(
        "button",
        {
          type: "button",
          "data-testid": "fake-bot-panel-companion",
          onClick: () => props.openCompanion?.({ kind: "files" }),
        },
        "Open files",
      ),
    ),
}));

// The drawer's gesture and motion are proved by its suite (settings-swipe/index.test.tsx); here only
// whether the frame turns it on, what its open and close do, and what it draws.
vi.mock("../settings-swipe", () => ({
  BotSettingsSwipeSurface: (props: {
    open: boolean;
    enabled: boolean;
    onOpen(): void;
    onClose(): void;
    panel: React.ReactNode;
    children?: React.ReactNode;
  }) =>
    React.createElement(
      "div",
      {
        "data-testid": "fake-swipe-surface",
        "data-enabled": String(props.enabled),
        "data-open": String(props.open),
      },
      React.createElement("button", {
        type: "button",
        "data-testid": "fake-swipe-open",
        onClick: props.onOpen,
      }),
      React.createElement("button", {
        type: "button",
        "data-testid": "fake-swipe-close",
        onClick: props.onClose,
      }),
      React.createElement(
        "div",
        { style: { display: props.open ? "none" : "flex" } },
        props.children,
      ),
      props.open ? props.panel : null,
    ),
}));

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  sharedNavigation.reset();
  vi.unstubAllGlobals();
  rosterHosts.hosts = [];
  rosterHosts.statuses.clear();
});

function saved(patch: Partial<DotsData> = {}): DotsData {
  return {
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    ...patch,
  };
}

async function mount(
  props: Partial<React.ComponentProps<typeof BotsFrame>>,
  width: number,
  mode: "light" | "dark" = "light",
  insets = { top: 0, right: 0, bottom: 0, left: 0 },
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = mode;
  await page.viewport(width, 900);
  // The window's size reaches the layout on its resize event; start once it has.
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <CommandCenterProvider>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <SharedScreenTheme>
            <SafeAreaInsetsContext.Provider value={insets}>
              <BottomSheetModalProvider>
                <BotsSafeArea>
                  <BotsFrame data={saved()} hostId={null} linkedBotId={null} {...props} />
                </BotsSafeArea>
              </BottomSheetModalProvider>
            </SafeAreaInsetsContext.Provider>
          </SharedScreenTheme>
        </QueryClientProvider>
      </CommandCenterProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

function role(theme: Theme, name: Parameters<typeof botsColor>[1]): string {
  const probe = document.createElement("div");
  probe.style.color = botsColor(theme, name);
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

describe("the new Bots layout", () => {
  for (const mode of ["light", "dark"] as const) {
    const theme = mode === "dark" ? darkTheme : lightTheme;

    it(`${mode} 1440px: the Bots column, the chat and the right pane side by side once the panel is open`, async () => {
      await mount({ data: saved({ selectedDotId: "writer" }) }, 1440, mode);
      expect(testId("bots-next-frame-wide")).not.toBeNull();
      const column = testId("bots-next-column")!;
      const chat = testId("bots-next-chat")!;
      await page.getByTestId("bots-next-chat-settings").click();
      await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
      const right = testId("bots-next-right")!;
      expect(getComputedStyle(column).backgroundColor).toBe(role(theme, "background"));
      expect(getComputedStyle(chat).backgroundColor).toBe(role(theme, "background"));
      const [a, b, c] = [column, chat, right].map((node) => node.getBoundingClientRect());
      expect(a!.right).toBeLessThanOrEqual(b!.left + 1);
      expect(b!.right).toBeLessThanOrEqual(c!.left + 1);
      // The Bot last open on this device is shown beside its column until another is chosen.
      await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
      expect(document.querySelector('[role="tablist"]')).toBeNull();
    });

    it(`${mode} 800px: the Bots column and Home in the chat's place, no right pane`, async () => {
      await mount({}, 800, mode);
      expect(testId("bots-next-frame-medium")).not.toBeNull();
      expect(testId("bots-next-column")).not.toBeNull();
      // No Bot is open, so Home is: the message box, then Needs you.
      await expect.element(page.getByTestId("bot-home-start")).toBeVisible();
      expect(testId("bots-next-home")).not.toBeNull();
      expect(testId("bots-next-chat")).toBeNull();
      expect(testId("bots-next-right")).toBeNull();
      expect(getComputedStyle(testId("bots-next-home")!).backgroundColor).toBe(
        role(theme, "background"),
      );
    });

    it(`${mode} 390px: the tabs Bots and Chats`, async () => {
      await mount({ data: saved({ selectedDotId: "writer" }) }, 390, mode);
      expect(testId("bots-next-frame-compact")).not.toBeNull();
      const tabs = [...document.querySelectorAll('[role="tab"]')].map((tab) =>
        tab.getAttribute("aria-label"),
      );
      expect(tabs).toEqual(["Bots", "Chats"]);
      // A phone opens on Home, not on a chat it was not asked for; Needs you is no tab.
      expect(testId("bots-next-column")).toBeNull();
      expect(testId("bots-next-chat")).toBeNull();
      expect(testId("bots-next-home-page")!.contains(testId("bot-home-start"))).toBe(true);
      expect(testId("bots-next-home")).toBeNull();
      await page.getByRole("tab", { name: "Chats" }).click();
      // The Chats tab is the shared Chats list (its search field), no longer a placeholder.
      await expect.element(page.getByPlaceholder("Search chats")).toBeVisible();
      expect(testId("bots-next-chats-empty")).toBeNull();
      await page.getByRole("tab", { name: "Bots" }).click();
      await expect.element(page.getByTestId("bots-next-home-page")).toBeVisible();
      // A link to Needs you still opens it over the Bots tab; with no computer that keeps Bots it
      // says so rather than asking one, and Back returns to Home.
      await act(async () => router.push("/approvals"));
      await expect.element(page.getByTestId("bots-next-needs-you-empty")).toBeVisible();
      await page.getByTestId("bots-next-home").getByRole("button", { name: "Bots" }).click();
      await expect.element(page.getByTestId("bots-next-home-page")).toBeVisible();
    });
  }

  for (const width of [1440, 390]) {
    const phone = width < 600;
    it(`${width}px: the foot holds Chats, Scheduled & activity, Memories & research and More`, async () => {
      // A Bot is open beside a wide column: the foot is the same three icons and More.
      await mount({ data: saved({ selectedDotId: "writer" }), showBotsSettings: vi.fn() }, width);
      const foot = testId("bot-navigation-footer")!;
      const entries = [...foot.querySelectorAll<HTMLElement>("button, [role='button']")];
      expect(entries.map((node) => node.dataset.testid)).toEqual(
        ["chats", "schedules", "knowledge", "more"].map((name) => `bot-footer-${name}`),
      );
      expect(entries.map((node) => node.getAttribute("aria-label"))).toEqual([
        "Chats",
        "Scheduled & activity",
        "Memories & research",
        "More",
      ]);
      expect(testId("bot-footer-call")).toBeNull();
      expect(testId("bots-next-open-amble-tools")).toBeNull();
      for (const name of ["spaces", "settings"]) {
        expect(testId(`bot-footer-${name}`)).toBeNull();
      }
      await page.getByTestId("bot-footer-more").click();
      await expect.element(page.getByTestId("bot-footer-spaces")).toBeVisible();
      await expect.element(page.getByTestId("bot-footer-settings")).toBeVisible();
      expect(testId("bot-footer-spaces")!.textContent).toContain("Spaces");
      expect(testId("bot-footer-settings")!.textContent).toContain("Bots settings");
      expect(testId("bot-footer-backups")).toBeNull();
      // A phone's More is a sheet, under its own title; desktop's is a menu with no title.
      expect(page.getByText("More", { exact: true }).query() !== null).toBe(phone);
    });

    it(`${width}px: More opens Spaces`, async () => {
      await mount({ data: saved({ selectedDotId: "writer" }), showBotsSettings: vi.fn() }, width);
      await page.getByTestId("bot-footer-more").click();
      await page.getByTestId("bot-footer-spaces").click();
      await expect
        .poll(() => document.querySelector('[data-testid^="bots-next-amble-spaces"]'), {
          timeout: 8000,
        })
        .not.toBeNull();
      expect(testId("bot-footer-spaces")).toBeNull();
    });

    it(`${width}px: More opens Bots settings`, async () => {
      const showBotsSettings = vi.fn();
      await mount({ showBotsSettings }, width);
      await page.getByTestId("bot-footer-more").click();
      await page.getByTestId("bot-footer-settings").click();
      await expect.poll(() => showBotsSettings.mock.calls.length).toBe(1);
    });

    if (phone) {
      it(`${width}px: the foot's Chats opens the Chats tab`, async () => {
        await mount({ showBotsSettings: vi.fn() }, width);
        await page.getByTestId("bot-footer-chats").click();
        await expect.element(page.getByPlaceholder("Search chats")).toBeVisible();
        await expect
          .element(page.getByRole("tab", { name: "Chats" }))
          .toHaveAttribute("aria-selected", "true");
      });
    }
  }

  const rightEdge = (id: string) => testId(id)!.getBoundingClientRect().right;

  it("1440px with no Bots and no chats: no right pane, and Home uses the width", async () => {
    await mount({ data: saved({ dots: [] }), hostId: "desk", showBotsSettings: vi.fn() }, 1440);
    await expect.element(page.getByTestId("bots-next-home")).toBeVisible();
    expect(testId("bots-next-right")).toBeNull();
    expect(rightEdge("bots-next-home")).toBeCloseTo(window.innerWidth, 0);
  });

  it("a Bot panel's companion request shows Files beside the chat and closes the panel", async () => {
    const data = saved({
      selectedDotId: "writer",
      dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
      chats: [
        {
          draftId: "chat",
          dotId: "writer",
          pageId: null,
          title: "Writer",
          createdAt: 1,
          serverId: "host",
          workspaceId: "workspace",
          agentId: "agent-1",
        },
      ],
    });
    await mount({ data }, 1440);
    await expect.element(page.getByTestId("fake-panel-companion")).toHaveTextContent("none");
    await page.getByTestId("bots-next-chat-settings").click();
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    await page.getByTestId("fake-bot-panel-companion").click();
    expect(testId("fake-bot-panel")).toBeNull();
    await expect.element(page.getByTestId("fake-panel-companion")).toHaveTextContent("files");
  });

  it("1440px: the right pane comes and goes with the Bot panel without remounting the chat", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }) }, 1440);
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    const chat = testId("bots-next-chat")!;
    expect(testId("bots-next-right")).toBeNull();
    expect(rightEdge("bots-next-chat")).toBeCloseTo(window.innerWidth, 0);
    const settings = page.getByTestId("bots-next-chat-settings");
    await settings.click();
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    expect(testId("bots-next-chat")).toBe(chat);
    expect(rightEdge("bots-next-chat")).toBeLessThan(window.innerWidth - 300);
    await settings.click();
    expect(testId("bots-next-right")).toBeNull();
    expect(testId("bots-next-chat")).toBe(chat);
    expect(rightEdge("bots-next-chat")).toBeCloseTo(window.innerWidth, 0);
  });

  it("says when no computer that keeps Bots is connected", async () => {
    await mount({}, 1440);
    await expect
      .element(page.getByText("Connect a computer that keeps Bots to see them here."))
      .toBeVisible();
  });

  for (const width of [1440, 390]) {
    it(`${width}px: names an offline Bot computer and explains the saved list`, async () => {
      rosterHosts.hosts = [{ serverId: "studio", label: "Studio Mac" }];
      rosterHosts.statuses.set("studio", "offline");
      await mount(
        {
          data: saved({
            dots: [
              {
                id: "writer",
                name: "Writer",
                instructions: "",
                spaceId: null,
                computerBinding: { serverId: "studio", workspaceId: null, source: null },
              },
            ],
          }),
        },
        width,
      );
      await expect
        .element(
          page.getByText(
            "Studio Mac is offline. These are the last-known Bots. Reconnect to update the list.",
          ),
        )
        .toBeVisible();
      expect(
        page.getByText("Connect a computer that keeps Bots to see them here.").query(),
      ).toBeNull();
      const shots = import.meta.env.VITE_BOTS_ROSTER_SHOTS;
      if (shots) await page.screenshot({ path: `${shots}/bots-offline-${width}.png` });
    });
  }

  it("keeps the connect instruction for a computer with no saved Bots", async () => {
    rosterHosts.hosts = [{ serverId: "studio", label: "Studio Mac" }];
    rosterHosts.statuses.set("studio", "offline");
    await mount({ data: saved({ dots: [] }) }, 1440);
    await expect
      .element(page.getByText("Connect a computer that keeps Bots to see them here."))
      .toBeVisible();
    expect(page.getByText(/These are the last-known Bots/).query()).toBeNull();
  });

  it("says to pair when a password connection is not given Bots", async () => {
    const sessions = useSessionStore.getState().sessions;
    onTestFinished(() => useSessionStore.setState({ sessions }));
    rosterHosts.hosts = [
      {
        serverId: "studio",
        label: "Studio Mac",
        connections: [
          { id: "lan", type: "directTcp", endpoint: "192.0.2.10:6767", password: "typed" },
        ],
      },
    ];
    rosterHosts.statuses.set("studio", "online");
    const snapshot = vi.spyOn(getHostRuntimeStore(), "getSnapshot");
    onTestFinished(() => snapshot.mockRestore());
    snapshot.mockReturnValue({
      connectionStatus: "online",
      activeConnectionId: "lan",
    } as never);
    useSessionStore.setState({
      sessions: {
        studio: {
          agents: new Map(),
          pendingPermissions: new Map(),
          serverInfo: { permissions: ["daemon.manage"], features: { botSync: false } },
        },
      },
    } as never);
    await mount({}, 390);
    await expect
      .element(
        page.getByText(
          "To see Bots over a password connection, update Studio Mac or pair this device with it.",
        ),
      )
      .toBeVisible();
    expect(
      page.getByText("Connect a computer that keeps Bots to see them here.").query(),
    ).toBeNull();
  });

  it("a Bot's chat opens its panel here", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }), hostId: "desk" }, 1440);
    expect(
      page.getByText("Connect a computer that keeps Bots to see them here.").query(),
    ).toBeNull();
    // The chat's own header opens this Bot's panel in the right pane.
    expect(testId("fake-bot-panel")).toBeNull();
    await page.getByTestId("bots-next-chat-settings").click();
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    expect(testId("bots-next-right")!.contains(testId("fake-bot-panel"))).toBe(true);
    expect(testId("fake-bot-panel-dot")?.textContent).toBe("writer");
    expect(testId("fake-bot-panel-group")?.textContent).toBe("");
  });

  it("1440px: settings opens and closes the Bot panel beside the chat", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }) }, 1440);
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    // Nothing is beside the chat until the panel is asked for.
    expect(testId("bots-next-right")).toBeNull();
    expect(testId("fake-bot-panel")).toBeNull();
    const settings = page.getByTestId("bots-next-chat-settings");
    await expect.element(settings).toHaveAttribute("aria-expanded", "false");
    await settings.click();
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    await expect.element(settings).toHaveAttribute("aria-expanded", "true");
    // The chat stays beside the panel.
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    await settings.click();
    expect(testId("fake-bot-panel")).toBeNull();
    await settings.click();
    await page.getByTestId("fake-bot-panel-close").click();
    expect(testId("fake-bot-panel")).toBeNull();
  });

  it("800px: the Bot panel takes the chat's place, and Back to chat returns to the same chat", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }) }, 800);
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    await page.getByTestId("bots-next-chat-settings").click();
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    expect(testId("bots-next-right")).toBeNull();
    // The chat is kept under the panel, not unmounted, so its draft and caret survive.
    expect(testId("bots-next-chat")).not.toBeNull();
    expect(testId("bots-next-chat")!.checkVisibility()).toBe(false);
    await page.getByTestId("bots-next-bot-panel-back").click();
    expect(testId("fake-bot-panel")).toBeNull();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
  });

  it("390px: a pushed chat's settings open the Bot panel over it, with Back to chat", async () => {
    await mount({ linkedBotId: "writer" }, 390);
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    await page.getByTestId("bots-next-chat-settings").click();
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    expect(document.querySelector('[role="tablist"]')).toBeNull();
    await page.getByTestId("bots-next-bot-panel-back").click();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
  });

  it("390px: a swipe from the right edge opens the pushed chat's Bot panel, and a swipe back closes it", async () => {
    await mount({ linkedBotId: "writer" }, 390);
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    expect(testId("fake-swipe-surface")?.dataset.enabled).toBe("true");
    await act(async () => testId("fake-swipe-open")?.click());
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    expect(testId("fake-bot-panel-group")?.textContent).toBe("");
    expect(testId("fake-swipe-surface")?.dataset.open).toBe("true");
    await act(async () => testId("fake-swipe-close")?.click());
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    expect(testId("fake-swipe-surface")?.dataset.open).toBe("false");
  });

  it("390px: the tabs and the wider layouts have no swipe", async () => {
    await mount({}, 390);
    expect(testId("fake-swipe-surface")).toBeNull();
    await cleanup?.();
    cleanup = null;
    await mount({ linkedBotId: "writer" }, 800);
    expect(testId("fake-swipe-surface")).toBeNull();
  });

  it("Edit settings and a Bot's setup link open that Bot with its panel", async () => {
    await mount(
      {
        data: {
          ...saved(),
          dots: [
            { id: "writer", name: "Writer", instructions: "", spaceId: null },
            { id: "scout", name: "Scout", instructions: "", spaceId: null },
          ],
          selectedDotId: "writer",
        },
      },
      1440,
    );
    await act(async () => router.push({ pathname: "/bot-setup", params: { botId: "scout" } }));
    await expect.element(page.getByRole("heading", { name: "Scout" })).toBeVisible();
    await expect.element(page.getByTestId("fake-bot-panel-dot")).toHaveTextContent("scout");
    expect(sharedNavigation.getState().stack.map((entry) => entry.view)).toEqual(["bots"]);
    // Another Bot's chat does not show this Bot's panel.
    await act(async () => router.push({ pathname: "/bot", params: { botId: "writer" } }));
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    expect(testId("fake-bot-panel")).toBeNull();
  });

  it("the panel's chat list opens a chat beside it and leaves one it deleted", async () => {
    await mount(
      {
        data: saved({
          selectedDotId: "writer",
          chats: [
            {
              draftId: "newer",
              dotId: "writer",
              pageId: null,
              title: "Newer",
              createdAt: 2,
              serverId: "host",
              workspaceId: "workspace",
              agentId: "agent-2",
            },
            {
              draftId: "older",
              dotId: "writer",
              pageId: null,
              title: "Older",
              createdAt: 1,
              serverId: "host",
              workspaceId: "workspace",
              agentId: "agent-1",
            },
          ],
        }),
      },
      1440,
    );
    await expect.element(page.getByTestId("fake-panel-draft")).toHaveTextContent("newer");
    await page.getByTestId("bots-next-chat-settings").click();
    await expect.element(page.getByTestId("fake-bot-panel-shown")).toHaveTextContent("newer");
    await page.getByTestId("fake-bot-panel-open-chat").click();
    await expect.element(page.getByTestId("fake-panel-draft")).toHaveTextContent("older");
    // The panel follows the chat shown, and stays open on a wide window.
    await expect.element(page.getByTestId("fake-bot-panel-shown")).toHaveTextContent("older");
    await page.getByTestId("fake-bot-panel-chat-gone").click();
    await expect.element(page.getByTestId("fake-start-composer")).toBeVisible();
    expect(testId("fake-conversation-panel")).toBeNull();
    await expect.element(page.getByTestId("fake-bot-panel-shown")).toHaveTextContent("");
  });

  it("opens a Bot a shared screen asks for, pushed over the tabs on a phone", async () => {
    await mount({}, 390);
    await act(async () => router.push({ pathname: "/bot", params: { botId: "writer" } }));
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    expect(sharedNavigation.getState().stack.map((entry) => entry.view)).toEqual(["bots"]);
    await page.getByRole("button", { name: "Back" }).click();
    await expect.element(page.getByTestId("bots-next-home-page")).toBeVisible();
  });

  it("says so when a shared screen asks for a place Bots does not have", async () => {
    await mount({}, 1440);
    await act(async () => router.push("/rules"));
    await expect.element(page.getByText("That is not part of Amble's Bots.").first()).toBeVisible();
    expect(sharedNavigation.getState().stack.map((entry) => entry.view)).toEqual(["bots"]);
  });

  for (const width of [1440, 390]) {
    it(`${width}px: Home's Continue opens the chosen Bot's chat with the message, sending nothing`, async () => {
      await mount({}, width);
      const input = page.getByTestId("bot-home-input");
      await expect.element(page.getByTestId("bot-home-continue")).toBeDisabled();
      // Nothing is chosen for the person: a message alone does not go anywhere.
      await input.fill("Draft the launch note");
      await expect.element(page.getByTestId("bot-home-continue")).toBeDisabled();
      await input.fill("@Writer Draft the launch note");
      await expect.element(page.getByTestId("bot-home-continue")).toBeEnabled();
      await page.getByTestId("bot-home-continue").click();
      // The chat opens here, with the message in its composer and nothing sent.
      await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
      await expect
        .element(page.getByTestId("fake-text-request"))
        .toHaveTextContent("Draft the launch note");
      await expect.element(page.getByTestId("fake-start-composer")).toBeVisible();
    });
  }

  it("390px: every place stays under the status bar, and the tabs above the home indicator", async () => {
    const insets = { top: 62, right: 0, bottom: 34, left: 0 };
    await mount({ data: saved({ selectedDotId: "writer" }) }, 390, "dark", insets);
    const below = (node: Element) =>
      expect(node.getBoundingClientRect().top).toBeGreaterThanOrEqual(insets.top);
    below(testId("bot-home-start")!);
    for (const tab of document.querySelectorAll('[role="tab"]')) {
      expect(tab.getBoundingClientRect().bottom).toBeLessThanOrEqual(900 - insets.bottom);
    }
    await page.getByRole("tab", { name: "Chats" }).click();
    await expect.element(page.getByPlaceholder("Search chats")).toBeVisible();
    below(page.getByPlaceholder("Search chats").element());
    await page.getByRole("tab", { name: "Bots" }).click();
    await act(async () => router.push("/approvals"));
    await expect.element(page.getByTestId("bots-next-needs-you-empty")).toBeVisible();
    below(testId("bots-next-needs-you-empty")!);
    await page.getByTestId("bots-next-home").getByRole("button", { name: "Bots" }).click();
    await page.getByTestId("bot-writer").click();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    below(testId("bots-next-chat-back")!);
  });

  it("offers Home at the column's foot only while something waits; a Needs you link still opens it", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }), hostId: "desk" }, 1440);
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    expect(testId("bots-next-home")).toBeNull();
    expect(testId("bot-board-overview")!.textContent).not.toContain("need you");
    await cleanup?.();
    cleanup = null;
    await mount({ data: saved({ selectedDotId: "writer" }) }, 1440);
    await act(async () => router.push("/approvals"));
    // With no computer that keeps Bots, Needs you says so rather than asking one.
    await expect.element(page.getByTestId("bots-next-needs-you-empty")).toBeVisible();
    await page.getByTestId("bots-next-home").getByRole("button", { name: "Bots" }).click();
    await expect.element(page.getByTestId("bot-home-start")).toBeVisible();
    await page.getByRole("button", { name: "Back to chat" }).click();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    expect(testId("bots-next-home")).toBeNull();
  });

  it("opens the Bot a link names, pushed on a phone", async () => {
    await mount({ linkedBotId: "writer" }, 390);
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
  });
});

// The layout in another language, and what a person using only a keyboard or a screen reader meets.
// Words come from the kit's catalogue (`kit/strings`); the app's language sets which one.
describe("the new Bots layout in another language, and without a mouse", () => {
  afterEach(() => setBotsLocale("en"));

  /** What a screen reader says for a control: its label, its words, its title or its placeholder. */
  function nameOf(node: Element): string {
    const labelled = node.getAttribute("aria-labelledby");
    const byReference = labelled
      ? labelled
          .split(" ")
          .map((id) => document.getElementById(id)?.textContent ?? "")
          .join(" ")
      : "";
    return (
      node.getAttribute("aria-label") ||
      byReference.trim() ||
      node.textContent?.trim() ||
      node.getAttribute("title") ||
      node.getAttribute("placeholder") ||
      ""
    );
  }

  function controls(): Element[] {
    return [
      ...document.querySelectorAll(
        'button, [role="button"], [role="tab"], [role="switch"], a[href], input, textarea',
      ),
    ].filter((node) => !node.closest('[aria-hidden="true"]') && node.getClientRects().length > 0);
  }

  const LANGUAGES: Array<[BotsLocale, string, string]> = [
    ["es", "Te necesitan", "Conecta una computadora que guarde Bots para verlos aquí."],
    ["ru", "Ждут вас", "Подключите компьютер, на котором хранятся боты, чтобы увидеть их здесь."],
    ["ja", "対応が必要", "Bot を保持するコンピュータに接続すると、ここに表示されます。"],
    ["ar", "تحتاج إليك", "اربط كمبيوتراً يحتفظ بـ Bots لتراها هنا."],
  ];

  for (const [locale, , noComputer] of LANGUAGES) {
    it(`${locale}: the phone's tabs and notices are in its words`, async () => {
      setBotsLocale(locale);
      await mount({ data: saved({ selectedDotId: "writer" }) }, 390);
      const tabs = [...document.querySelectorAll('[role="tab"]')].map((tab) =>
        tab.getAttribute("aria-label"),
      );
      expect(tabs).toHaveLength(2);
      await expect.element(page.getByText(noComputer)).toBeVisible();
    });
  }

  it("es: a shared screen the layout draws (Chats) is in its words too", async () => {
    setBotsLocale("es");
    await mount({ data: saved({ selectedDotId: "writer" }) }, 390);
    await page.getByRole("tab", { name: "Chats" }).click();
    await expect.element(page.getByPlaceholder("Buscar chats")).toBeVisible();
  });

  for (const width of [1440, 800, 390]) {
    for (const locale of ["en", "ru", "ar"] as const) {
      it(`${locale} ${width}px: nothing runs off the window and every control has a name`, async () => {
        setBotsLocale(locale);
        const showBotsSettings = vi.fn();
        await mount({ data: saved({ selectedDotId: "writer" }), showBotsSettings }, width);
        const root = document.documentElement;
        expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth + 1);
        for (const node of document.querySelectorAll<HTMLElement>('[data-testid^="bots-next-"]')) {
          const box = node.getBoundingClientRect();
          if (box.width === 0) continue;
          expect(box.right, node.dataset.testid).toBeLessThanOrEqual(window.innerWidth + 1);
        }
        const unnamed = controls().filter((node) => nameOf(node) === "");
        expect(unnamed.map((node) => node.outerHTML.slice(0, 120))).toEqual([]);
      });
    }
  }

  it("390px at one and a half times the text size: Home still fits", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }) }, 390);
    const column = testId("bots-next-home-page")!;
    const holder = column.parentElement!;
    holder.style.zoom = "1.5";
    expect(holder.scrollWidth).toBeLessThanOrEqual(holder.clientWidth + 1);
    expect(column.getBoundingClientRect().width).toBeGreaterThan(0);
    holder.style.zoom = "";
  });

  it("1440px: Tab reaches the column's foot, and Enter uses it", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }) }, 1440);
    let reached = false;
    for (let step = 0; step < 40 && !reached; step++) {
      await userEvent.keyboard("{Tab}");
      reached = document.activeElement === testId("bot-footer-chats");
    }
    expect(reached).toBe(true);
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByPlaceholder("Search chats")).toBeVisible();
  });

  it("390px: the tabs are reached by keyboard and name what they hold", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }) }, 390);
    const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs).toHaveLength(2);
    for (const tab of tabs) {
      expect(tab.tabIndex).toBeGreaterThanOrEqual(0);
      expect(nameOf(tab)).not.toBe("");
    }
    tabs[1]!.focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByPlaceholder("Search chats")).toBeVisible();
  });
});
