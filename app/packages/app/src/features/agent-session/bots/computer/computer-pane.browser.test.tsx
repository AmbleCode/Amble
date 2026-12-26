import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotLiveBrowserResult,
  BotLiveControlState,
  BotLiveFrame,
} from "@getpaseo/protocol/bot-live-browser";
import type { ComputerActivityRow } from "./computer-activity";
import { botsComputerPaneResources } from "../../../../i18n/resources/bots-computer-pane";
import { BotsComputerPane, type BotsComputerPaneProps } from "./computer-pane";
import { registerAgentMessageScroller } from "./message-scroll";
import type { LiveBrowserPorts, LiveFrameUpdate } from "./live-browser";

const activityRows = vi.hoisted(() => ({ current: [] as ComputerActivityRow[] }));
const botTerminal = vi.hoisted(() => ({
  current: {
    list: "ready" as "loading" | "failed" | "ready",
    terminalId: "term1" as string | null,
    workspaceDirectory: "/work/bot" as string | null,
    retry: () => undefined as void,
  },
  preferred: [] as (string | null | undefined)[],
}));

const watching = vi.hoisted(() => ({
  view: null as null | { browserId: string; frame: unknown; paused: "secret" | null },
  wanted: [] as boolean[],
}));
vi.mock("../../agent-browser-preview", () => ({
  useAgentBrowserView: (_serverId: string, _agentId: string, wanted: boolean) => {
    watching.wanted.push(wanted);
    return wanted ? watching.view : null;
  },
}));
vi.mock("./use-computer-activity", () => ({ useComputerActivity: () => activityRows.current }));
vi.mock("./use-bot-terminal", () => ({
  useBotTerminal: (input?: { preferredTerminalId?: string | null }) => {
    botTerminal.preferred.push(input?.preferredTerminalId);
    return botTerminal.current;
  },
}));
// The real terminal renderer needs the whole app stack; here it is a stand-in that shows what it is given.
vi.mock("./bot-terminal-view", () => ({
  BotTerminalView: (props: { terminalId: string; typing: boolean }) => (
    <div
      data-testid="bot-computer-pane-terminal-view"
      data-terminal={props.terminalId}
      data-typing={String(props.typing)}
    >
      terminal
    </div>
  ),
}));
vi.mock("../mascot", () => ({
  DotMascot: () => <span data-testid="bot-mascot" style={{ width: 20, height: 20 }} />,
}));
vi.mock("@/desktop/browser/pane", () => ({
  BrowserPane: () => <div data-testid="real-browser-tab">Browser tab</div>,
}));
const translate = vi.hoisted(() => ({
  t: (key: string, params?: Record<string, unknown>) => key + JSON.stringify(params ?? {}),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => translate }));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});

const catalog = botsComputerPaneResources.en;
translate.t = (key, params) => {
  let value: unknown = { botsComputerPane: catalog };
  for (const part of key.split(".")) {
    value = (value as Record<string, unknown> | undefined)?.[part];
  }
  const text = typeof value === "string" ? value : key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params?.[name] ?? ""));
};

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const frame: BotLiveFrame = {
  frameId: 1,
  dataBase64: PIXEL,
  mimeType: "image/png",
  width: 160,
  height: 100,
};
const botState = (patch: Partial<BotLiveControlState> = {}): BotLiveControlState => ({
  botId: "bot1",
  holder: "bot",
  heldBy: null,
  request: null,
  resumeSnapshotRequired: false,
  recoveryRequired: false,
  ...patch,
});

function fakePorts(initial: Partial<BotLiveBrowserResult> = {}) {
  let current: BotLiveBrowserResult = {
    state: botState(),
    heldByYou: false,
    interactive: true,
    frame: null,
    ...initial,
  };
  let release: () => void = () => undefined;
  const ports = {
    state: vi.fn(async () => current),
    screenshot: vi.fn(async (): Promise<LiveFrameUpdate> => ({ frame, paused: false })),
    take: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = () => {
            current = {
              ...current,
              state: botState({ holder: "human", heldBy: "me" }),
              heldByYou: true,
            };
            resolve();
          };
        }),
    ),
    release: vi.fn(async () => {
      current = { ...current, state: botState(), heldByYou: false };
    }),
    acknowledgeRecovery: vi.fn(async () => undefined),
    nextFrame: vi.fn(async (signal: AbortSignal) => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      if (signal.aborted) throw new Error("aborted");
      return { frame, paused: false };
    }),
    ackFrame: vi.fn(),
    sendInput: vi.fn(async () => undefined),
  } satisfies LiveBrowserPorts;
  return { ports, finishTake: () => release() };
}

const base: BotsComputerPaneProps = {
  dotId: "dot1",
  botName: "Research Bot",
  hostName: "Studio Mac",
  serverId: "server1",
  agentId: "agent1",
  hostOnline: true,
  ports: null,
  compact: false,
  onscreen: true,
  focused: true,
};

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  activityRows.current = [];
  watching.view = null;
  watching.wanted = [];
  botTerminal.preferred = [];
  botTerminal.current = { ...botTerminal.current, list: "ready", terminalId: "term1" };
});

async function mount(props: Partial<BotsComputerPaneProps>, width = 420) {
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.height = "720px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<BotsComputerPane {...base} {...props} />));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

async function shot(name: string, width: number) {
  const dir = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
  if (!dir) return;
  await page.viewport(width, 760);
  await page.screenshot({ path: `${dir}/${name}.png` });
}

const row = (over: Partial<ComputerActivityRow>): ComputerActivityRow => ({
  id: String(Math.random()),
  kind: "browser",
  label: "botsComputerPane.activity.label.openPage",
  target: "https://example.com/pricing",
  status: "done",
  exitCode: null,
  at: new Date(2026, 10, 20, 14, 5),
  ...over,
});

test("no chat yet is its own state with an empty Activity and no action", async () => {
  await mount({ agentId: null });
  await expect.element(page.getByText("No chat yet", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("Nothing yet. Start a chat and the Bot’s actions appear here."))
    .toBeVisible();
  expect(document.querySelector('[data-testid="bot-computer-pane-action"]')).toBeNull();
  await shot("empty-desktop", 420);
});

test("an offline computer is named, and nothing is requested", async () => {
  const { ports } = fakePorts();
  await mount({ ports, hostOnline: false });
  await expect.element(page.getByText("Computer offline", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("Studio Mac is offline. The Bot’s screen returns when it reconnects."))
    .toBeVisible();
  expect(ports.state).not.toHaveBeenCalled();
  await shot("offline-desktop", 420);
});

test("a host without the live screen says so", async () => {
  await mount({ ports: null });
  await expect.element(page.getByText("Live screen unavailable", { exact: true })).toBeVisible();
});

test("the Bot has control; Take control shows the finishing state, then You have control", async () => {
  const { ports, finishTake } = fakePorts();
  activityRows.current = [
    row({ target: "https://example.com/pricing" }),
    row({
      kind: "command",
      label: "botsComputerPane.activity.label.command",
      target: "npm run build",
      exitCode: 1,
      status: "failed",
    }),
    row({
      kind: "file",
      label: "botsComputerPane.activity.label.file",
      target: "/Users/me/project/README.md",
    }),
  ];
  await mount({ ports });
  await expect.element(page.getByText("The Bot has control.", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Research Bot", { exact: true })).toBeVisible();
  await expect.poll(() => ports.screenshot.mock.calls.length).toBeGreaterThan(0);
  expect(document.querySelectorAll('[data-testid="bot-computer-pane-activity-row"]')).toHaveLength(
    3,
  );
  await expect.element(page.getByText("Exit 1", { exact: true })).toBeVisible();
  await shot("bot-has-control-desktop", 420);

  await page.getByRole("button", { name: "Take control", exact: true }).click();
  await expect
    .element(page.getByText("Finishing the current action…", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Take control" })).toBeDisabled();
  expect(ports.take).toHaveBeenCalledOnce();
  await act(async () => finishTake());
  await expect.element(page.getByText("You have control.", { exact: true })).toBeVisible();
  await shot("you-have-control-desktop", 420);

  await page.getByRole("button", { name: "Hand back", exact: true }).click();
  await expect.element(page.getByText("The Bot has control.", { exact: true })).toBeVisible();
  expect(ports.release).toHaveBeenCalledOnce();
});

test("a passive channel is honest about screenshots", async () => {
  const { ports } = fakePorts({ interactive: false });
  await mount({ ports });
  await expect.element(page.getByText(/You are viewing screenshots/)).toBeVisible();
});

test("opens on the Terminal tab when asked and prefers the named terminal", async () => {
  const onTabChange = vi.fn();
  await mount({ tab: "terminal", preferredTerminalId: "term-2", onTabChange });
  await expect
    .element(page.getByTestId("bot-computer-pane-terminal-view"))
    .toHaveAttribute("data-terminal", "term1");
  expect(botTerminal.preferred.at(-1)).toBe("term-2");
  await page.getByRole("button", { name: "Screen", exact: true }).click();
  expect(onTabChange).toHaveBeenCalledWith("screen");
});

test("on this computer the real Browser tab replaces frames while you have control", async () => {
  const { ports } = fakePorts({
    state: botState({ holder: "human", heldBy: "me" }),
    heldByYou: true,
    interactive: false,
  });
  await mount({
    ports,
    deviceBrowser: { browserId: "b1", serverId: "server1", workspaceId: "w1" },
  });
  await expect.element(page.getByText("You have control.", { exact: true })).toBeVisible();
  await expect.element(page.getByTestId("real-browser-tab")).toBeVisible();
  expect(ports.nextFrame).not.toHaveBeenCalled();
});

test("a recovery request keeps the one emphasized action", async () => {
  const { ports } = fakePorts({ state: botState({ recoveryRequired: true }) });
  await mount({ ports });
  await expect
    .element(page.getByText("Check the page before the Bot continues.", { exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "I checked the page", exact: true }).click();
  expect(ports.acknowledgeRecovery).toHaveBeenCalledOnce();
});

test("a denied or revoked screen names the problem and offers settings", async () => {
  const denied = fakePorts();
  denied.ports.state.mockRejectedValue(new Error("BOT_LIVE_DENIED"));
  await mount({ ports: denied.ports, onOpenSettings: vi.fn() });
  await expect.element(page.getByText("Screen access denied", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Open Bot computer settings", exact: true }))
    .toBeVisible();
  await cleanup?.();

  const revoked = fakePorts();
  revoked.ports.state.mockRejectedValue(new Error("BOT_LIVE_REVOKED"));
  const onOpenSettings = vi.fn();
  await mount({ ports: revoked.ports, onOpenSettings });
  await expect.element(page.getByText("Browser access is off", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open Bot computer settings", exact: true }).click();
  expect(onOpenSettings).toHaveBeenCalledOnce();
});

test("without a browser grant there is no Take control, only the no access state", async () => {
  const { ports } = fakePorts();
  ports.screenshot.mockRejectedValue(new Error("BOT_LIVE_REVOKED"));
  await mount({ ports, onOpenSettings: vi.fn() });
  await expect.element(page.getByText("Browser access is off", { exact: true })).toBeVisible();
  expect(document.querySelector('[data-testid="bot-computer-pane-action"]')).toBeNull();
  expect(document.querySelector('[data-testid="bot-live-browser-placeholder"]')).toBeNull();
  await expect
    .element(page.getByRole("button", { name: "Open Bot computer settings", exact: true }))
    .toBeVisible();
});

test("without a browser grant the agent's own browsing is shown watch-only", async () => {
  const { ports } = fakePorts();
  ports.screenshot.mockRejectedValue(new Error("BOT_LIVE_REVOKED"));
  watching.view = { browserId: "tab1", frame, paused: null };
  await mount({ ports });
  await expect.element(page.getByRole("img", { name: "Browser screenshot" })).toBeVisible();
  await expect.element(page.getByText(/^You are watching the tab the Bot is using/)).toBeVisible();
  expect(document.querySelector('[data-testid="bot-computer-pane-action"]')).toBeNull();
  expect(ports.take).not.toHaveBeenCalled();
});

test("with a browser grant the watch-only picture is never asked for", async () => {
  const { ports } = fakePorts();
  await mount({ ports });
  await expect.element(page.getByText("The Bot has control.", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("img", { name: "Browser screenshot" })).toBeVisible();
  expect(watching.wanted).not.toContain(true);
});

test("a failed load offers Try again and re-reads the host", async () => {
  const { ports } = fakePorts();
  ports.state.mockRejectedValueOnce(new Error("boom"));
  await mount({ ports });
  await expect.element(page.getByText("The screen did not load", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.element(page.getByText("The Bot has control.", { exact: true })).toBeVisible();
});

const terminalView = () =>
  document.querySelector<HTMLElement>('[data-testid="bot-computer-pane-terminal-view"]');
const openTerminalTab = () => page.getByRole("button", { name: "Terminal", exact: true }).click();

test("the Terminal tab shows the Bot's terminal watch-only while the Bot has control", async () => {
  const { ports } = fakePorts();
  await mount({ ports, workspaceId: "ws1" });
  // The pane opens on Screen, which reads frames; count only what the Terminal tab itself asks for.
  await expect.element(page.getByText("The Bot has control.", { exact: true })).toBeVisible();
  await openTerminalTab();
  await expect.element(page.getByTestId("bot-computer-pane-terminal-view")).toBeVisible();
  ports.state.mockClear();
  ports.screenshot.mockClear();
  await expect.element(page.getByText("The Bot has control.", { exact: true })).toBeVisible();
  await expect
    .element(
      page.getByText("You are watching. Take control to type; the Bot waits until you hand back."),
    )
    .toBeVisible();
  expect(terminalView()?.dataset.terminal).toBe("term1");
  expect(terminalView()?.dataset.typing).toBe("false");
  // Only the control state is read: no screenshots, no frame stream.
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(ports.screenshot).not.toHaveBeenCalled();
  expect(ports.nextFrame).not.toHaveBeenCalled();
  await shot("terminal-bot-has-control-desktop", 420);
});

test("taking control lets the person type; handing back makes it watch-only again", async () => {
  const { ports, finishTake } = fakePorts();
  await mount({ ports });
  await openTerminalTab();
  await page.getByRole("button", { name: "Take control", exact: true }).click();
  await expect.element(page.getByText("Finishing the current action…")).toBeVisible();
  expect(terminalView()?.dataset.typing).toBe("false");
  await act(async () => finishTake());
  await expect.element(page.getByText("You have control.", { exact: true })).toBeVisible();
  await expect
    .element(
      page.getByText(
        "Click the terminal and type. The Bot cannot type or use its browser until you hand back.",
      ),
    )
    .toBeVisible();
  expect(terminalView()?.dataset.typing).toBe("true");
  expect(ports.nextFrame).not.toHaveBeenCalled();
  await shot("terminal-you-have-control-desktop", 420);
  await page.getByRole("button", { name: "Hand back", exact: true }).click();
  await expect.element(page.getByText("The Bot has control.", { exact: true })).toBeVisible();
  expect(terminalView()?.dataset.typing).toBe("false");
});

test("the Terminal tab says when the Bot has no terminal yet, and offers no control", async () => {
  botTerminal.current = { ...botTerminal.current, terminalId: null };
  const { ports } = fakePorts();
  await mount({ ports });
  await openTerminalTab();
  await expect.element(page.getByText("No terminal yet", { exact: true })).toBeVisible();
  expect(terminalView()).toBeNull();
  expect(document.querySelector('[data-testid="bot-computer-pane-action"]')).toBeNull();
  await shot("terminal-none-desktop", 420);
});

test("the Terminal tab names its own loading and failure, and Try again retries the list", async () => {
  const { ports } = fakePorts();
  botTerminal.current = { ...botTerminal.current, list: "loading", terminalId: null };
  await mount({ ports });
  await openTerminalTab();
  await expect.element(page.getByText("Loading the terminal…", { exact: true })).toBeVisible();
  await cleanup?.();
  const retry = vi.fn();
  botTerminal.current = { ...botTerminal.current, list: "failed", retry };
  await mount({ ports });
  await openTerminalTab();
  await expect.element(page.getByText("The terminal did not load", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  expect(retry).toHaveBeenCalledOnce();
});

test("the Terminal tab is honest when the computer is offline, has no chat or has no control service", async () => {
  const { ports } = fakePorts();
  await mount({ ports, hostOnline: false });
  await openTerminalTab();
  await expect.element(page.getByText("Computer offline", { exact: true })).toBeVisible();
  await expect
    .element(
      page.getByText("Studio Mac is offline. The Bot’s terminal returns when it reconnects."),
    )
    .toBeVisible();
  expect(terminalView()).toBeNull();
  expect(ports.state).not.toHaveBeenCalled();
  await cleanup?.();
  await mount({ agentId: null });
  await openTerminalTab();
  await expect
    .element(page.getByText("Start a chat with this Bot and its terminal appears here."))
    .toBeVisible();
  await cleanup?.();
  await mount({ ports: null });
  await openTerminalTab();
  await expect
    .element(page.getByText("Taking control is unavailable", { exact: true }))
    .toBeVisible();
  expect(terminalView()?.dataset.typing).toBe("false");
  expect(document.querySelector('[data-testid="bot-computer-pane-action"]')).toBeNull();
});

test("the Terminal tab keeps the Activity list under it", async () => {
  const { ports } = fakePorts();
  activityRows.current = [
    row({ kind: "command", label: "botsComputerPane.activity.label.command", target: "ls" }),
  ];
  await mount({ ports });
  await openTerminalTab();
  expect(document.querySelectorAll('[data-testid="bot-computer-pane-activity-row"]')).toHaveLength(
    1,
  );
});

test("a long Bot name stays on one line in the chip and keeps its full name for assistive tech", async () => {
  const name =
    "Quarterly competitive research and pricing analysis assistant for the enterprise accounts team";
  const { ports } = fakePorts();
  await mount({ ports, botName: name }, 320);
  const chip = document.querySelector('[data-testid="bot-computer-pane-chip"]') as HTMLElement;
  expect(chip.getAttribute("aria-label")).toBe(`Bot: ${name}`);
  expect(chip.getBoundingClientRect().width).toBeLessThanOrEqual(320);
  await shot("long-name-compact", 320);
});

test("Activity shows five rows and the rest on request", async () => {
  const { ports } = fakePorts();
  activityRows.current = Array.from({ length: 8 }, (_, index) =>
    row({ id: `r${index}`, target: `https://example.com/${index}` }),
  );
  await mount({ ports });
  expect(document.querySelectorAll('[data-testid="bot-computer-pane-activity-row"]')).toHaveLength(
    5,
  );
  await page.getByRole("button", { name: "Show all 8", exact: true }).click();
  expect(document.querySelectorAll('[data-testid="bot-computer-pane-activity-row"]')).toHaveLength(
    8,
  );
});

test("on a phone only the Activity shows: no Computer panel, tabs, screen or Take control", async () => {
  const { ports } = fakePorts();
  await mount({ ports, compact: true }, 360);
  await expect
    .element(page.getByText("Nothing yet. Commands the Bot runs and files it reads appear here."))
    .toBeVisible();
  expect(document.querySelector('[data-testid="bot-computer-pane"]')).toBeNull();
  expect(document.querySelector('[data-testid="bot-computer-pane-tab-screen"]')).toBeNull();
  expect(document.querySelector('[data-testid="bot-computer-pane-action"]')).toBeNull();
  expect(document.querySelector('[data-testid="bot-live-browser"]')).toBeNull();
  expect(ports.state).not.toHaveBeenCalled();
  await shot("activity-only-phone", 360);
});

test("Open Bot computer settings is in the footer in every state, not only when access is off", async () => {
  const onOpenSettings = vi.fn();
  const { ports } = fakePorts();
  await mount({ ports, onOpenSettings });
  await expect.element(page.getByText("The Bot has control.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open Bot computer settings", exact: true }).click();
  expect(onOpenSettings).toHaveBeenCalledOnce();
  await cleanup?.();
  await mount({ agentId: null, onOpenSettings });
  await expect
    .element(page.getByRole("button", { name: "Open Bot computer settings", exact: true }))
    .toBeVisible();
});

test("pressing an Activity row scrolls the conversation to that tool call", async () => {
  const scroll = vi.fn();
  const off = registerAgentMessageScroller("server1", "agent1", scroll);
  try {
    activityRows.current = [row({ id: "tool-7" }), row({ id: "tool-6" })];
    await mount({ ports: null });
    const rows = document.querySelectorAll<HTMLElement>(
      '[data-testid="bot-computer-pane-activity-row"]',
    );
    await act(async () => rows[1]!.click());
    expect(scroll).toHaveBeenCalledWith("tool-6");
  } finally {
    off();
  }
});

function desktopPort() {
  return {
    ensure: vi.fn(async () => ({ state: "running" as const, sessionId: "s1" })),
    status: vi.fn(async () => ({ state: "running" as const, sessionId: "s1" })),
    open: vi.fn(async () => ({ ok: true as const, url: "https://example.test/d" })),
    preview: vi.fn(async () => null),
    stop: vi.fn(async () => ({ state: "unavailable" as const, reason: "NO_RUNTIME" as const })),
  };
}

test("the Screen tab shows the Bot's cloud desktop, even when the Bot has no browser", async () => {
  const port = desktopPort();
  await mount({ ports: null, hasBrowser: false, cloudDesktop: { supported: true, port } });
  await expect.element(page.getByTestId("bot-cloud-desktop")).toBeVisible();
  await expect.element(page.getByTestId("bot-computer-pane-tab-screen")).toBeEnabled();
  expect(port.ensure).toHaveBeenCalledTimes(1);
  await shot("cloud-desktop-compact-pane", 420);
  await cleanup?.();
  await mount({ ports: null, hasBrowser: false, cloudDesktop: { supported: true, port } }, 900);
  await expect.element(page.getByTestId("bot-cloud-desktop")).toBeVisible();
  await shot("cloud-desktop-wide-pane", 960);
});

test("a hidden pane makes no cloud desktop request", async () => {
  const port = desktopPort();
  await mount({ ports: null, onscreen: false, cloudDesktop: { supported: true, port } });
  expect(port.ensure).not.toHaveBeenCalled();
  expect(port.status).not.toHaveBeenCalled();
});

test("a host without the cloud desktop shows no desktop section and requests nothing", async () => {
  const port = desktopPort();
  await mount({ ports: null, cloudDesktop: { supported: false, port } });
  expect(document.querySelector('[data-testid="bot-cloud-desktop"]')).toBeNull();
  expect(port.ensure).not.toHaveBeenCalled();
});

test("from another computer, allowing access grants the Bot's tab and control streams it", async () => {
  const { ports, finishTake } = fakePorts();
  ports.screenshot.mockRejectedValueOnce(new Error("BOT_LIVE_REVOKED"));
  watching.view = { browserId: "bot-tab", frame, paused: null };
  const onAllowBrowser = vi
    .fn<(browserId?: string) => Promise<void>>()
    .mockRejectedValueOnce(new Error("BOT_COMPUTER_SOURCE_UNAVAILABLE"))
    .mockResolvedValue(undefined);
  await mount({ ports, onAllowBrowser, hostName: "Main PC" });
  await expect.element(page.getByText("Browser access is off", { exact: true })).toBeVisible();
  await shot("takeover-1-access-off", 420);

  const allow = page.getByRole("button", { name: "Allow browser access", exact: true });
  await allow.click();
  await expect.element(page.getByText(/browser tab is closed/)).toBeVisible();
  await shot("takeover-2-tab-closed", 420);

  await allow.click();
  expect(onAllowBrowser).toHaveBeenLastCalledWith("bot-tab");
  await page.getByRole("button", { name: "Take control", exact: true }).click();
  await act(async () => finishTake());
  await expect.element(page.getByText("You have control.", { exact: true })).toBeVisible();
  await expect.poll(() => ports.nextFrame.mock.calls.length).toBeGreaterThan(0);
  expect(document.querySelector('[data-testid="real-browser-tab"]')).toBeNull();
  await shot("takeover-3-you-have-control", 420);
});
