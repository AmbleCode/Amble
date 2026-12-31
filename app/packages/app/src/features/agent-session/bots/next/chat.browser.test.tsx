// A Bot's chat in Bots: the header (face, name, status, New chat, computer, Bot panel),
// the canonical start composer before a chat is sent, and the canonical agent panel once one is
// linked. The composer and panel keep their own suites; these cases prove the frame supplies them
// the Bot, its text request and the exact conversation, and that each header action stays here.
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { View } from "react-native";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { useNotificationPreferences } from "@/features/navigation/notifications/preferences";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { BotsChat, type BotsChatRequest } from "./chat";
import { DesktopWindowControls } from "@/components/desktop/window-controls";
import { WindowChromeProvider, WindowChromeRegion } from "@/utils/desktop-window";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const start = vi.hoisted(() => ({ dot: "", text: "", disabled: false, calls: 0 }));
const panel = vi.hoisted(() => ({
  dot: "",
  draftId: "",
  serverId: "",
  workspaceId: "" as string | null,
  target: "" as string,
  retarget: null as null | (() => void),
  close: null as null | (() => void),
}));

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
const voice = vi.hoisted(() => ({
  value: null as null | Record<string, unknown>,
  toasts: [] as string[],
}));
vi.mock("@/contexts/voice-context", () => ({
  useVoiceOptional: () => voice.value,
  useVoiceTelemetryOptional: () => null,
}));
vi.mock("@/contexts/toast-api-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/toast-api-context")>()),
  useOptionalToast: () => ({ show: (text: string) => voice.toasts.push(text), error: vi.fn() }),
}));
vi.mock("@/contexts/toast-context", () => ({
  useOptionalToast: () => ({ show: (text: string) => voice.toasts.push(text), error: vi.fn() }),
  useToast: () => ({ show: vi.fn(), error: vi.fn() }),
}));
vi.mock("../start-composer", () => ({
  BotsStartComposer: (props: {
    dot: Dot;
    textRequest?: { text: string };
    disabled: boolean;
    onDestination(
      dotId: string,
      draftId: string,
      destination: {
        serverId: string;
        workspaceId: string;
        target: { kind: "draft"; draftId: string };
      },
    ): void;
  }) => {
    start.dot = props.dot.id;
    start.text = props.textRequest?.text ?? "";
    start.disabled = props.disabled;
    start.calls += 1;
    return React.createElement(
      "div",
      { "data-testid": "start-composer" },
      React.createElement("span", { "data-testid": "start-dot" }, props.dot.id),
      React.createElement("span", { "data-testid": "start-text" }, start.text),
      React.createElement("span", { "data-testid": "start-disabled" }, String(props.disabled)),
      React.createElement(
        "button",
        {
          "data-testid": "start-send",
          type: "button",
          onClick: () =>
            props.onDestination(props.dot.id, "draft-new", {
              serverId: "host",
              workspaceId: "workspace",
              target: { kind: "draft", draftId: "draft-new" },
            }),
        },
        "Send",
      ),
    );
  },
}));
vi.mock("../conversation-panel", () => ({
  BotsConversationPanel: (props: {
    selection: {
      dotId: string;
      draftId: string;
      serverId: string;
      workspaceId: string | null;
      target: { kind: string; agentId?: string } | null;
    };
    onDestination(destination: {
      serverId: string;
      workspaceId: string;
      target: { kind: "agent"; agentId: string };
    }): void;
    onClose(): void;
    companion?: { kind: string; tab?: string } | null;
    onCloseCompanion?(): void;
  }) => {
    panel.dot = props.selection.dotId;
    panel.draftId = props.selection.draftId;
    panel.serverId = props.selection.serverId;
    panel.workspaceId = props.selection.workspaceId;
    panel.target = props.selection.target?.kind ?? "none";
    panel.retarget = () =>
      props.onDestination({
        serverId: "host",
        workspaceId: "workspace",
        target: { kind: "agent", agentId: "agent-2" },
      });
    panel.close = props.onClose;
    return React.createElement(
      "div",
      { "data-testid": "conversation-panel" },
      React.createElement("span", { "data-testid": "panel-draft" }, panel.draftId),
      React.createElement("span", { "data-testid": "panel-server" }, panel.serverId),
      React.createElement("span", { "data-testid": "panel-workspace" }, panel.workspaceId ?? ""),
      React.createElement("span", { "data-testid": "panel-target" }, panel.target),
      React.createElement(
        "span",
        { "data-testid": "panel-computer" },
        String(props.companion?.kind === "computer"),
      ),
      React.createElement(
        "span",
        { "data-testid": "panel-files" },
        String(props.companion?.kind === "files"),
      ),
      React.createElement(
        "span",
        { "data-testid": "panel-companion-view" },
        JSON.stringify(props.companion ?? null),
      ),
      React.createElement(
        "button",
        { "data-testid": "panel-computer-close", type: "button", onClick: props.onCloseCompanion },
        "Close computer",
      ),
      React.createElement(
        "button",
        { "data-testid": "panel-retarget", type: "button", onClick: panel.retarget },
        "Agent",
      ),
      React.createElement(
        "button",
        { "data-testid": "panel-close", type: "button", onClick: panel.close },
        "Close",
      ),
    );
  },
}));

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  start.dot = "";
  start.text = "";
  start.disabled = false;
  start.calls = 0;
  voice.value = null;
  voice.toasts = [];
  vi.unstubAllGlobals();
});

const writer: Dot = { id: "writer", name: "Writer", instructions: "", spaceId: null };

function device(patch: Partial<DotsData> = {}): DotsData {
  return {
    ...emptyDotsData(),
    dots: [writer, { id: "scout", name: "Scout", instructions: "", spaceId: null }],
    ...patch,
  };
}

async function mount(input: {
  data?: DotsData;
  dot?: Dot;
  hostId?: string | null;
  textRequest?: { key: string; text: string };
  chatRequest?: BotsChatRequest;
  companionRequest?: {
    key: string;
    dotId: string;
    view: { kind: "computer"; tab: "screen" | "terminal"; terminalId?: string } | { kind: "files" };
  };
  onCompanionRequestApplied?: (key: string) => void;
  /** The desktop window around the chat: its button style and whether the chat ends it. */
  desktop?: { mode: "custom-windows" | "native-mac"; rightPane?: boolean };
}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 900);
  const desktop = input.desktop;
  if (desktop) {
    vi.stubGlobal("paseoDesktop", {
      windowChromeMode: desktop.mode,
      window: {
        getCurrentWindow: () => ({
          isFullscreen: async () => false,
          onResized: async () => () => undefined,
        }),
      },
    });
  }
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const showBotPanel = vi.fn();
  const onShownChat = vi.fn();
  const onChatRequestApplied = vi.fn();
  const render = (chatRequest?: BotsChatRequest) => (
    <QueryClientProvider client={client}>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      <SharedScreenTheme>
        <InWindow desktop={desktop}>
          <BotsChat
            data={input.data ?? device()}
            dot={input.dot ?? writer}
            hostId={input.hostId ?? null}
            size="wide"
            showBotPanel={showBotPanel}
            openBot={vi.fn()}
            openBotChat={vi.fn()}
            chatRequest={chatRequest}
            onChatRequestApplied={onChatRequestApplied}
            onShownChat={onShownChat}
            textRequest={input.textRequest}
            companionRequest={input.companionRequest}
            onCompanionRequestApplied={input.onCompanionRequestApplied}
          />
        </InWindow>
      </SharedScreenTheme>
    </QueryClientProvider>
  );
  await act(async () => root.render(render(input.chatRequest)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  const request = async (chatRequest: BotsChatRequest) =>
    act(async () => root.render(render(chatRequest)));
  return { showBotPanel, onShownChat, onChatRequestApplied, request };
}

function InWindow({
  desktop,
  children,
}: {
  desktop?: { rightPane?: boolean };
  children: React.ReactNode;
}) {
  if (!desktop) return children;
  return (
    <WindowChromeProvider>
      <View style={{ flex: 1 }}>
        <WindowChromeRegion corners={desktop.rightPane ? "top-left" : "both"}>
          {children}
        </WindowChromeRegion>
      </View>
      <DesktopWindowControls />
    </WindowChromeProvider>
  );
}

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe("a Bot's chat in the new layout", () => {
  it("R9 starts on the canonical composer and puts Home's message in it, sending nothing", async () => {
    await mount({ textRequest: { key: "writer:1", text: "Draft the launch note" } });
    expect(testId("conversation-panel")).toBeNull();
    await expect.element(page.getByTestId("start-text")).toHaveTextContent("Draft the launch note");
    expect(start.dot).toBe("writer");
    // Nothing is sent: the composer simply holds the text until the person sends it.
    expect(testId("start-send")).not.toBeNull();
  });

  it.each([1440, 390])(
    "keeps the start composer at the bottom of the chat at %ipx",
    async (width) => {
      await page.viewport(width, 900);
      await mount({});
      const chat = testId("bots-next-chat")!.getBoundingClientRect();
      const composer = testId("start-composer")!.getBoundingClientRect();
      // Pinned to the bottom edge, not under the header with empty space below.
      expect(chat.bottom - composer.bottom).toBeLessThan(80);
      expect(composer.top).toBeGreaterThan(chat.top + chat.height / 2);
    },
  );

  it("R9 keeps Send disabled until the Bot is named, and says so", async () => {
    const { showBotPanel } = await mount({
      dot: { id: "writer", name: "   ", instructions: "", spaceId: null },
    });
    await expect.element(page.getByTestId("start-disabled")).toHaveTextContent("true");
    const notice = page.getByTestId("bots-next-chat-name-needed");
    await expect
      .element(notice)
      .toHaveTextContent("Give this Bot a name before sending a message.");
    await notice.getByRole("button", { name: "Bot settings" }).click();
    expect(showBotPanel).toHaveBeenCalledWith("writer");
    await cleanup?.();
    cleanup = null;
    await mount({});
    expect(testId("bots-next-chat-name-needed")).toBeNull();
  });

  it("does not let a source link saved by an earlier version block Send", async () => {
    await mount({ data: device({ taskSources: { writer: "https://" } }) });
    await expect.element(page.getByTestId("start-disabled")).toHaveTextContent("false");
  });

  it("R11 recovers the newest linked chat in the canonical agent panel", async () => {
    await mount({
      data: device({
        chats: [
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
            draftId: "scout-chat",
            dotId: "scout",
            pageId: null,
            title: "Scout",
            createdAt: 3,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-3",
          },
        ],
      }),
    });
    await expect.element(page.getByTestId("conversation-panel")).toBeVisible();
    // Only this Bot's newest linked chat, with its exact host and workspace.
    expect(testId("panel-draft")?.textContent).toBe("newer");
    expect(testId("panel-server")?.textContent).toBe("host");
    expect(testId("panel-workspace")?.textContent).toBe("workspace");
    expect(testId("panel-target")?.textContent).toBe("agent");
    expect(panel.dot).toBe("writer");
  });

  it("R10 each Bot opens its own chat: a linked one shows it, a fresh one its composer", async () => {
    await mount({
      data: device({
        chats: [
          {
            draftId: "writer-chat",
            dotId: "writer",
            pageId: null,
            title: "Writer",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-1",
          },
        ],
      }),
    });
    await expect.element(page.getByTestId("panel-draft")).toHaveTextContent("writer-chat");
    await cleanup?.();
    cleanup = null;
    await mount({
      data: device({
        chats: [
          {
            draftId: "writer-chat",
            dotId: "writer",
            pageId: null,
            title: "Writer",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-1",
          },
        ],
      }),
      dot: { id: "scout", name: "Scout", instructions: "", spaceId: null },
    });
    expect(testId("conversation-panel")).toBeNull();
    expect(start.dot).toBe("scout");
  });

  it("starts the header below the window buttons where the chat ends the window", async () => {
    await mount({ desktop: { mode: "custom-windows" } });
    await expect.element(page.getByTestId("desktop-window-controls")).toBeVisible();
    const buttons = testId("desktop-window-controls")!.getBoundingClientRect();
    const actions = testId("bots-next-chat-actions")!.getBoundingClientRect();
    expect(actions.top).toBeGreaterThanOrEqual(buttons.bottom);
    await page.screenshot({ path: ".vitest-screenshots/window-controls-after.png" });
  });

  it.each([
    ["a right pane holds the corner", { mode: "custom-windows", rightPane: true }],
    ["macOS draws its own buttons on the left", { mode: "native-mac" }],
  ] as const)("adds no strip when %s", async (_name, desktop) => {
    await mount({ desktop });
    await expect.element(page.getByTestId("bots-next-chat-header")).toBeVisible();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(testId("bots-next-chat-window-strip")).toBeNull();
  });

  it("R12 shows the Bot's face, name, status and actions; New chat returns to the composer", async () => {
    const { showBotPanel } = await mount({
      data: device({
        chats: [
          {
            draftId: "writer-chat",
            dotId: "writer",
            pageId: null,
            title: "Writer",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-1",
          },
        ],
      }),
    });
    await expect.element(page.getByRole("heading", { name: "Writer" })).toBeVisible();
    expect(testId("bots-next-chat-status")).not.toBeNull();
    // The panel button is the one way from the header into the panel, computer settings included.
    expect(testId("bots-next-chat-computer")).toBeNull();
    // Mute sits in the header once the chat shown has an agent.
    await page.getByTestId("bots-next-chat-notifications").click();
    await page.getByTestId("agent-notifications-menu").click();
    await page.getByTestId("agent-notifications-off").click();
    expect(useNotificationPreferences.getState().agentMutes.host).toEqual({ "agent-1": null });
    useNotificationPreferences.setState({ agentMutes: {} });
    await page.getByTestId("bots-next-chat-settings").click();
    expect(showBotPanel).toHaveBeenLastCalledWith("writer");
    expect(showBotPanel).toHaveBeenCalledTimes(1);
    // New chat closes the conversation and comes back to the same Bot's composer.
    await page.getByTestId("bots-next-chat-new").click();
    await expect.element(page.getByTestId("start-composer")).toBeVisible();
    expect(testId("conversation-panel")).toBeNull();
  });

  it("shows the Bot's computer beside its chat, and hides it again, once a chat has started", async () => {
    await mount({
      data: device({
        chats: [
          {
            draftId: "writer-chat",
            dotId: "writer",
            pageId: null,
            title: "Writer",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-1",
          },
        ],
      }),
    });
    await expect.element(page.getByTestId("panel-computer")).toHaveTextContent("false");
    await page.getByTestId("bots-next-chat-watch").click();
    await expect.element(page.getByTestId("panel-computer")).toHaveTextContent("true");
    await expect
      .element(page.getByTestId("bots-next-chat-watch"))
      .toHaveAttribute("aria-expanded", "true");
    // The pane's own close hides it; the header button toggles it too.
    await page.getByTestId("panel-computer-close").click();
    await expect.element(page.getByTestId("panel-computer")).toHaveTextContent("false");
    await page.getByTestId("bots-next-chat-watch").click();
    await page.getByTestId("bots-next-chat-watch").click();
    await expect.element(page.getByTestId("panel-computer")).toHaveTextContent("false");
  });

  it("opens the Files sidebar beside the chat, switching from the computer view", async () => {
    await mount({
      data: device({
        chats: [
          {
            draftId: "writer-chat",
            dotId: "writer",
            pageId: null,
            title: "Writer",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-1",
          },
        ],
      }),
    });
    await expect.element(page.getByTestId("panel-files")).toHaveTextContent("false");
    await page.getByTestId("bots-next-chat-files").click();
    await expect.element(page.getByTestId("panel-files")).toHaveTextContent("true");
    await expect
      .element(page.getByTestId("bots-next-chat-files"))
      .toHaveAttribute("aria-expanded", "true");
    await expect.element(page.getByTestId("panel-computer")).toHaveTextContent("false");
    // One companion view at a time: Watch computer replaces Files, and Files replaces it back.
    await page.getByTestId("bots-next-chat-watch").click();
    await expect.element(page.getByTestId("panel-computer")).toHaveTextContent("true");
    await expect.element(page.getByTestId("panel-files")).toHaveTextContent("false");
    await page.getByTestId("bots-next-chat-files").click();
    await expect.element(page.getByTestId("panel-files")).toHaveTextContent("true");
    await expect.element(page.getByTestId("panel-computer")).toHaveTextContent("false");
    await page.getByTestId("bots-next-chat-files").click();
    await expect.element(page.getByTestId("panel-files")).toHaveTextContent("false");
  });

  it("shows the companion view the Bot panel asks for", async () => {
    const applied = vi.fn();
    await mount({
      data: device({
        chats: [
          {
            draftId: "writer-chat",
            dotId: "writer",
            pageId: null,
            title: "Writer",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-1",
          },
        ],
      }),
      companionRequest: {
        key: "companion:1",
        dotId: "writer",
        view: { kind: "computer", tab: "terminal", terminalId: "term-9" },
      },
      onCompanionRequestApplied: applied,
    });
    await expect.element(page.getByTestId("panel-computer")).toHaveTextContent("true");
    await expect
      .element(page.getByTestId("panel-companion-view"))
      .toHaveTextContent('{"kind":"computer","tab":"terminal","terminalId":"term-9"}');
    expect(applied).toHaveBeenCalledWith("companion:1");
  });

  it("offers no computer view before a chat has started", async () => {
    await mount({});
    await expect.element(page.getByTestId("start-composer")).toBeVisible();
    expect(testId("bots-next-chat-watch")).toBeNull();
    expect(testId("bots-next-chat-files")).toBeNull();
  });

  it("R13 hands the panel the exact conversation, follows its retarget and closes back to the composer", async () => {
    await mount({
      data: device({
        chats: [
          {
            draftId: "writer-chat",
            dotId: "writer",
            pageId: null,
            title: "Writer",
            createdAt: 1,
            serverId: "host",
            workspaceId: "workspace",
            agentId: "agent-1",
          },
        ],
      }),
    });
    await expect.element(page.getByTestId("panel-target")).toHaveTextContent("agent");
    expect(panel.workspaceId).toBe("workspace");
    expect(panel.serverId).toBe("host");
    await page.getByTestId("panel-retarget").click();
    // The panel's own destination stays in this chat; the frame never navigates away.
    await expect.element(page.getByTestId("conversation-panel")).toBeVisible();
    await page.getByTestId("panel-close").click();
    await expect.element(page.getByTestId("start-composer")).toBeVisible();
  });

  it("R14 opens the chat the Bot panel asks for, leaves one it removed, and reports the chat shown", async () => {
    const older = {
      draftId: "older",
      dotId: "writer",
      pageId: null,
      title: "Older",
      createdAt: 1,
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent-1",
    };
    const { request, onShownChat, onChatRequestApplied } = await mount({
      data: device({
        chats: [
          older,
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
        ],
      }),
    });
    await expect.element(page.getByTestId("panel-draft")).toHaveTextContent("newer");
    expect(onShownChat).toHaveBeenLastCalledWith("writer", "newer");
    await request({ key: "k1", action: "open", chat: older });
    await expect.element(page.getByTestId("panel-draft")).toHaveTextContent("older");
    expect(onChatRequestApplied).toHaveBeenLastCalledWith("k1");
    expect(onShownChat).toHaveBeenLastCalledWith("writer", "older");
    // Another Bot's chat is never opened in this Bot's place.
    await request({ key: "k2", action: "open", chat: { ...older, dotId: "scout" } });
    await expect.element(page.getByTestId("panel-draft")).toHaveTextContent("older");
    // Leaving a chat that is not shown changes nothing; leaving the shown one returns to the composer.
    await request({ key: "k3", action: "leave", draftId: "newer" });
    await expect.element(page.getByTestId("panel-draft")).toHaveTextContent("older");
    await request({ key: "k4", action: "leave", draftId: "older" });
    await expect.element(page.getByTestId("start-composer")).toBeVisible();
    expect(onShownChat).toHaveBeenLastCalledWith("writer", null);
  });

  it("R9 sends a start composer's draft into the panel with that exact draft", async () => {
    await mount({});
    await expect.element(page.getByTestId("start-composer")).toBeVisible();
    await page.getByTestId("start-send").click();
    await expect.element(page.getByTestId("conversation-panel")).toBeVisible();
    expect(testId("panel-draft")?.textContent).toBe("draft-new");
    expect(testId("panel-target")?.textContent).toBe("draft");
    expect(testId("panel-server")?.textContent).toBe("host");
  });

  it("calls the Bot from its header on the shown chat, and hangs up", async () => {
    const startVoice = vi.fn(async () => undefined);
    const stopVoice = vi.fn(async () => undefined);
    const idle = {
      phase: "disabled",
      activeServerId: null,
      activeAgentId: null,
      callStartedAt: null,
      isVoiceMode: false,
      isVoiceSwitching: false,
      isMuted: false,
      startVoice,
      stopVoice,
    };
    voice.value = idle;
    const chat = {
      draftId: "writer-chat",
      dotId: "writer",
      pageId: null,
      title: "Writer",
      createdAt: 1,
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent-1",
    };
    const { request } = await mount({ data: device({ chats: [chat] }) });
    await page.getByTestId("bots-next-chat-call").click();
    expect(startVoice).toHaveBeenCalledWith("host", "agent-1");
    await expect.element(page.getByTestId("bot-call-panel")).toBeVisible();
    // The call is now live: the next render offers End call, which stops it.
    voice.value = {
      ...idle,
      phase: "listening",
      activeServerId: "host",
      activeAgentId: "agent-1",
      callStartedAt: Date.now(),
      isVoiceMode: true,
    };
    await request({ key: "rerender", action: "open", chat });
    await expect.element(page.getByRole("button", { name: "Mute" })).toBeVisible();
    testId("bots-next-chat-call-end")!.click();
    expect(stopVoice).toHaveBeenCalledTimes(1);
  });

  it("says why a Bot with no chat yet cannot be called, and starts nothing", async () => {
    const startVoice = vi.fn(async () => undefined);
    voice.value = { phase: "disabled", isVoiceMode: false, isVoiceSwitching: false, startVoice };
    await mount({});
    await page.getByTestId("bots-next-chat-call").click();
    expect(voice.toasts).toEqual(["Send a message first, then call this bot."]);
    expect(startVoice).not.toHaveBeenCalled();
    expect(testId("bot-call-panel")).toBeNull();
  });
});
