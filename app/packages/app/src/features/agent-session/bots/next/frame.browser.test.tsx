// The new Bots layout at its three widths, light and dark: the Bots column and the chat, with the
// right pane while it has something to show, on a wide window, the column and the chat in between, and the tabs on a phone. Home takes
// the chat's place while no Bot is open; on a phone its message box leads the Bots tab. The Bot
// panel opens in the right pane, or in the chat's place where there is none.
import React, { act } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRoot } from "react-dom/client";
import { Dimensions } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { router, sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { setBotsLocale, type BotsLocale } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import { emptyDotsData, type DotsData } from "../model";
import { BotsFrame } from "./frame";
import { BotsSafeArea } from "./safe-area";
import * as layoutSetting from "./preview-setting";
import { resetBotsLayoutForTests, useBotsLayoutPreference } from "./switch";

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
  }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-conversation-panel" },
      React.createElement("span", { "data-testid": "fake-panel-draft" }, props.selection.draftId),
      props.selection.target?.kind ?? "none",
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
    ),
}));

// The swipe's own gesture is proved by its suite (settings-swipe/index.test.tsx); here only whether
// the frame turns it on and what its open does.
vi.mock("../settings-swipe", () => ({
  BotSettingsSwipeSurface: (props: {
    enabled: boolean;
    onOpen(): void;
    children?: React.ReactNode;
  }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-swipe-surface", "data-enabled": String(props.enabled) },
      React.createElement("button", {
        type: "button",
        "data-testid": "fake-swipe-open",
        onClick: props.onOpen,
      }),
      props.children,
    ),
}));

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  sharedNavigation.reset();
  vi.unstubAllGlobals();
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
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const openInCurrent = vi.fn();
  await act(async () =>
    root.render(
      <CommandCenterProvider>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <SharedScreenTheme>
            <SafeAreaInsetsContext.Provider value={insets}>
              <BotsSafeArea>
                <BotsFrame
                  data={saved()}
                  hostId={null}
                  linkedBotId={null}
                  openInCurrent={openInCurrent}
                  {...props}
                />
              </BotsSafeArea>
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
  return { openInCurrent };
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

    it(`${mode} 390px: the tabs Bots, Chats and Needs you`, async () => {
      await mount({ data: saved({ selectedDotId: "writer" }) }, 390, mode);
      expect(testId("bots-next-frame-compact")).not.toBeNull();
      const tabs = [...document.querySelectorAll('[role="tab"]')].map((tab) =>
        tab.getAttribute("aria-label"),
      );
      expect(tabs).toEqual(["Bots", "Chats", "Needs you"]);
      // A phone opens on the list, not on a chat it was not asked for, with Home's message box
      // leading it; Needs you is its own tab.
      expect(testId("bots-next-column")).not.toBeNull();
      expect(testId("bots-next-chat")).toBeNull();
      const column = testId("bots-next-column")!;
      expect(column.contains(testId("bot-home-start"))).toBe(true);
      expect(column.contains(testId("bot-board-add"))).toBe(true);
      expect(testId("bots-next-home")).toBeNull();
      await page.getByRole("tab", { name: "Chats" }).click();
      // The Chats tab is the shared Chats list (its search field), no longer a placeholder.
      await expect.element(page.getByPlaceholder("Search chats")).toBeVisible();
      expect(testId("bots-next-chats-empty")).toBeNull();
      await page.getByRole("tab", { name: "Needs you" }).click();
      // With no computer that keeps Bots, Needs you says so rather than asking one.
      await expect.element(page.getByTestId("bots-next-needs-you-empty")).toBeVisible();
      await page.getByRole("tab", { name: "Bots" }).click();
      await expect.element(page.getByTestId("bots-next-column")).toBeVisible();
    });
  }

  for (const width of [1440, 390]) {
    it(`${width}px: the column's tools are exactly Chats, Scheduled & activity and Memories & research`, async () => {
      const showBotsSettings = vi.fn();
      await mount({ data: saved({ selectedDotId: "writer" }), showBotsSettings }, width);
      // A phone keeps them beside "+", so only its tab bar is at the bottom.
      const foot = testId(width < 600 ? "bot-navigation-header-tools" : "bot-navigation-footer")!;
      if (width < 600) expect(testId("bot-navigation-footer")).toBeNull();
      const entries = [...foot.querySelectorAll<HTMLElement>("button")];
      expect(entries.map((node) => node.dataset.testid)).toEqual(
        width < 600
          ? ["bot-footer-schedules", "bot-footer-knowledge"]
          : ["bot-footer-chats", "bot-footer-schedules", "bot-footer-knowledge"],
      );
      expect(entries.map((node) => node.getAttribute("aria-label"))).toEqual(
        width < 600
          ? ["Scheduled & activity", "Memories & research"]
          : ["Chats", "Scheduled & activity", "Memories & research"],
      );
      expect(testId("bot-footer-settings")).toBeNull();
      expect(foot.contains(testId("bots-next-open-amble-tools"))).toBe(false);
    });

    it(`${width}px: Amble tools open from the add menu once Bots settings can be opened`, async () => {
      await mount({ data: saved({ selectedDotId: "writer" }) }, width);
      expect(testId("bots-next-open-amble-tools")).toBeNull();
      await cleanup?.();
      cleanup = null;
      const showBotsSettings = vi.fn();
      await mount({ data: saved({ selectedDotId: "writer" }), showBotsSettings }, width);
      await page.getByTestId("bot-board-add").click();
      // The list is a bottom sheet on a phone, which the test runner does not draw; the wide
      // window's list is.
      await page.getByTestId("bots-next-open-amble-tools").click();
      if (width < 600) return;
      await page.getByTestId("bots-next-amble-tool-settings").click();
      expect(showBotsSettings).toHaveBeenCalledTimes(1);
    });
  }

  const rightEdge = (id: string) => testId(id)!.getBoundingClientRect().right;

  it("1440px with no Bots and no chats: no right pane, and Home uses the width", async () => {
    await mount({ data: saved({ dots: [] }), hostId: "desk", showBotsSettings: vi.fn() }, 1440);
    await expect.element(page.getByTestId("bots-next-home")).toBeVisible();
    expect(testId("bots-next-right")).toBeNull();
    expect(rightEdge("bots-next-home")).toBeCloseTo(window.innerWidth, 0);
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

  function LayoutState() {
    return <div data-testid="layout-state">{String(useBotsLayoutPreference().on)}</div>;
  }

  for (const width of [1440, 390]) {
    it(`${width}px: the Settings control goes to Legacy and back to New, New first`, async () => {
      localStorage.clear();
      resetBotsLayoutForTests();
      const Row = layoutSetting.BotsLayoutSettingRow;
      expect(Row).toBeDefined();
      await page.viewport(width, 900);
      const container = document.createElement("div");
      document.body.append(container);
      const root = createRoot(container);
      cleanup = async () => {
        await act(async () => root.unmount());
        container.remove();
        localStorage.clear();
        resetBotsLayoutForTests();
      };
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      await act(async () =>
        root.render(
          <>
            <Row />
            <LayoutState />
          </>,
        ),
      );
      const next = page.getByTestId("settings-bots-layout-next");
      const legacy = page.getByTestId("settings-bots-layout-current");
      await expect.element(page.getByTestId("layout-state")).toHaveTextContent("true");
      await expect.element(next).toHaveAttribute("aria-selected", "true");
      await legacy.click();
      await expect.element(page.getByTestId("layout-state")).toHaveTextContent("false");
      await expect.element(legacy).toHaveAttribute("aria-selected", "true");
      await next.click();
      await expect.element(page.getByTestId("layout-state")).toHaveTextContent("true");
    });
  }

  it("says when no computer that keeps Bots is connected", async () => {
    await mount({}, 1440);
    await expect
      .element(page.getByText("Connect a computer that keeps Bots to see them here."))
      .toBeVisible();
  });

  it("a Bot's chat opens its panel here, and the column's foot has no layout switch", async () => {
    const { openInCurrent } = await mount(
      { data: saved({ selectedDotId: "writer" }), hostId: "desk" },
      1440,
    );
    expect(
      page.getByText("Connect a computer that keeps Bots to see them here.").query(),
    ).toBeNull();
    expect(testId("bots-next-turn-off")).toBeNull();
    expect(page.getByText("Turn off the new layout").query()).toBeNull();
    // The chat's own header opens this Bot's panel in the right pane, not the current layout.
    expect(testId("fake-bot-panel")).toBeNull();
    await page.getByTestId("bots-next-chat-settings").click();
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    expect(testId("bots-next-right")!.contains(testId("fake-bot-panel"))).toBe(true);
    expect(testId("fake-bot-panel-dot")?.textContent).toBe("writer");
    expect(testId("fake-bot-panel-group")?.textContent).toBe("");
    expect(openInCurrent).not.toHaveBeenCalled();
  });

  it("1440px: settings opens and closes the Bot panel beside the chat; computer opens it at Computer", async () => {
    const { openInCurrent } = await mount({ data: saved({ selectedDotId: "writer" }) }, 1440);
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
    await page.getByTestId("bots-next-chat-computer").click();
    await expect.element(page.getByTestId("fake-bot-panel-group")).toHaveTextContent("computer");
    // Asking for Computer again keeps the panel open rather than closing it.
    await page.getByTestId("bots-next-chat-computer").click();
    await expect.element(page.getByTestId("fake-bot-panel-group")).toHaveTextContent("computer");
    await page.getByTestId("fake-bot-panel-close").click();
    expect(testId("fake-bot-panel")).toBeNull();
    expect(openInCurrent).not.toHaveBeenCalled();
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
    await page.getByTestId("bots-next-chat-computer").click();
    await expect.element(page.getByTestId("fake-bot-panel-group")).toHaveTextContent("computer");
    expect(document.querySelector('[role="tablist"]')).toBeNull();
    await page.getByTestId("bots-next-bot-panel-back").click();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
  });

  it("390px: a swipe from the right edge opens the pushed chat's Bot panel, and is off while it is open", async () => {
    await mount({ linkedBotId: "writer" }, 390);
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    expect(testId("fake-swipe-surface")?.dataset.enabled).toBe("true");
    await act(async () => testId("fake-swipe-open")?.click());
    await expect.element(page.getByTestId("fake-bot-panel")).toBeVisible();
    expect(testId("fake-bot-panel-group")?.textContent).toBe("");
    expect(testId("fake-swipe-surface")?.dataset.enabled).toBe("false");
    await page.getByTestId("bots-next-bot-panel-back").click();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    expect(testId("fake-swipe-surface")?.dataset.enabled).toBe("true");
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
    await expect.element(page.getByTestId("bots-next-column")).toBeVisible();
  });

  it("says so when a shared screen asks for a place the layout does not show yet", async () => {
    await mount({}, 1440);
    await act(async () => router.push("/rules"));
    await expect
      .element(page.getByText("This part is not in the new layout yet.").first())
      .toBeVisible();
    expect(sharedNavigation.getState().stack.map((entry) => entry.view)).toEqual(["bots"]);
  });

  for (const width of [1440, 390]) {
    it(`${width}px: Home's Continue opens the chosen Bot's chat with the message, sending nothing`, async () => {
      const { openInCurrent } = await mount({}, width);
      const input = page.getByTestId("bot-home-input");
      await expect.element(page.getByTestId("bot-home-continue")).toBeDisabled();
      // Nothing is chosen for the person: a message alone does not go anywhere.
      await input.fill("Draft the launch note");
      await expect.element(page.getByTestId("bot-home-continue")).toBeDisabled();
      await input.fill("@Writer Draft the launch note");
      await expect.element(page.getByTestId("bot-home-continue")).toBeEnabled();
      await page.getByTestId("bot-home-continue").click();
      // The chat opens here, with the message in its composer and nothing sent.
      expect(openInCurrent).not.toHaveBeenCalled();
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
    below(testId("bot-board-overview")!);
    for (const tab of document.querySelectorAll('[role="tab"]')) {
      expect(tab.getBoundingClientRect().bottom).toBeLessThanOrEqual(900 - insets.bottom);
    }
    await page.getByRole("tab", { name: "Chats" }).click();
    await expect.element(page.getByPlaceholder("Search chats")).toBeVisible();
    below(page.getByPlaceholder("Search chats").element());
    await page.getByRole("tab", { name: "Needs you" }).click();
    await expect.element(page.getByTestId("bots-next-needs-you-empty")).toBeVisible();
    below(testId("bots-next-needs-you-empty")!);
    await page.getByRole("tab", { name: "Bots" }).click();
    await page.getByTestId("bot-board-bot-writer").click();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
    below(testId("bots-next-chat-back")!);
  });

  it("390px: a team and its Bots sit on one rail, and a row is at most three lines", async () => {
    const data = saved({
      dots: [
        { id: "lead", name: "Lead", instructions: "", spaceId: null },
        {
          id: "writer",
          name: "Writer",
          instructions: "",
          spaceId: null,
          identity: "Content & Social",
        },
      ],
      projects: [{ id: "team", name: "Marketing", spaceId: null, dotIds: ["lead", "writer"] }],
    });
    await mount({ data }, 390);
    const faces = ["lead", "writer"].map(
      (id) => testId(`pet-${id}`)!.getBoundingClientRect().width,
    );
    expect(Math.min(...faces)).toBeGreaterThanOrEqual(10);
    const rows = [...document.querySelectorAll('[data-testid^="bot-board-row-"]')].map((row) =>
      row.querySelector('[role="button"]')!.getBoundingClientRect(),
    );
    expect(rows.length).toBeGreaterThan(1);
    expect(new Set(rows.map((row) => Math.round(row.left))).size).toBe(1);
    for (const row of rows) expect(row.height).toBeLessThanOrEqual(80);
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
    await expect.element(page.getByTestId("bot-home-start")).toBeVisible();
    // With no computer that keeps Bots, Home's Needs you says so rather than asking one.
    await expect.element(page.getByTestId("bots-next-needs-you-empty")).toBeVisible();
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

  for (const [locale, needsYou, noComputer] of LANGUAGES) {
    it(`${locale}: the phone's tabs and notices are in its words`, async () => {
      setBotsLocale(locale);
      await mount({ data: saved({ selectedDotId: "writer" }) }, 390);
      const tabs = [...document.querySelectorAll('[role="tab"]')].map((tab) =>
        tab.getAttribute("aria-label"),
      );
      expect(tabs[2]).toBe(needsYou);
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

  it("390px at one and a half times the text size: the column still fits", async () => {
    await mount({ data: saved({ selectedDotId: "writer" }) }, 390);
    const column = testId("bots-next-column")!;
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
    expect(tabs).toHaveLength(3);
    for (const tab of tabs) {
      expect(tab.tabIndex).toBeGreaterThanOrEqual(0);
      expect(nameOf(tab)).not.toBe("");
    }
    tabs[1]!.focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByPlaceholder("Search chats")).toBeVisible();
  });
});
