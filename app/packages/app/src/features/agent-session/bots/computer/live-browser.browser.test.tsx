import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  SongLiveBrowserResult,
  SongLiveControlState,
  SongLiveFrame,
} from "@getpaseo/protocol/song-live-browser";
import { BotsLiveBrowserView, type LiveBrowserPorts, type LiveFrameUpdate } from "./live-browser";
import { BotsComputerActionCard } from "./timeline-card";

vi.mock("react-i18next", async () => {
  const { botsComputerPaneResources } =
    await import("../../../../i18n/resources/bots-computer-pane");
  // Catalog keys resolve to the English text; plain fallback strings pass through.
  const resolve = (key: string) =>
    key
      .split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], {
        botsComputerPane: botsComputerPaneResources.en,
      });
  return {
    useTranslation: () => ({
      t: (key: string) => (typeof resolve(key) === "string" ? (resolve(key) as string) : key),
    }),
  };
});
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

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const frame = (frameId: number): SongLiveFrame => ({
  frameId,
  dataBase64: PIXEL,
  mimeType: "image/png",
  width: 100,
  height: 100,
});
const botState = (patch: Partial<SongLiveControlState> = {}): SongLiveControlState => ({
  botId: "bot1",
  holder: "bot",
  heldBy: null,
  request: null,
  resumeSnapshotRequired: false,
  recoveryRequired: false,
  ...patch,
});

function fakePorts(interactive: boolean) {
  let current: SongLiveBrowserResult = {
    state: botState(),
    heldByYou: false,
    interactive,
    frame: null,
  };
  let frames = 0;
  const ports = {
    state: vi.fn(async () => current),
    screenshot: vi.fn(async (): Promise<LiveFrameUpdate> => ({ frame: frame(1), paused: false })),
    take: vi.fn(async () => {
      current = {
        ...current,
        state: botState({ holder: "human", heldBy: "me" }),
        heldByYou: true,
      };
    }),
    release: vi.fn(async () => {
      current = {
        ...current,
        state: botState({ resumeSnapshotRequired: true }),
        heldByYou: false,
      };
    }),
    acknowledgeRecovery: vi.fn(async () => undefined),
    nextFrame: vi.fn(async (signal: AbortSignal) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (signal.aborted) throw new Error("aborted");
      frames += 1;
      return { frame: frame(100 + frames), paused: false };
    }),
    ackFrame: vi.fn(),
    sendInput: vi.fn(async () => undefined),
  } satisfies LiveBrowserPorts;
  return {
    ports,
    revoke: () => {
      current = {
        ...current,
        state: botState({ recoveryRequired: true, request: undefined as never }),
        heldByYou: false,
      };
    },
  };
}

async function mount(node: React.ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

test("idle view polls screenshots; taking control switches to the stream and stops polling", async () => {
  const { ports } = fakePorts(true);
  const unmount = await mount(<BotsLiveBrowserView ports={ports} stateRefreshMs={50} />);
  try {
    await expect.element(page.getByText("Watching", { exact: true })).toBeVisible();
    await expect.poll(() => ports.screenshot.mock.calls.length).toBeGreaterThan(0);
    expect(ports.nextFrame).not.toHaveBeenCalled();

    await page.getByRole("button", { name: "Take control", exact: true }).click();
    await expect.element(page.getByText("You are in control", { exact: true })).toBeVisible();
    await expect.poll(() => ports.nextFrame.mock.calls.length).toBeGreaterThan(1);
    expect(ports.ackFrame).toHaveBeenCalled();
    await expect.element(page.getByRole("textbox", { name: "Type into the page" })).toBeVisible();
    const polledBefore = ports.screenshot.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2300));
    expect(ports.screenshot.mock.calls.length).toBe(polledBefore);

    await page.getByRole("button", { name: "Hand back", exact: true }).click();
    await expect.element(page.getByText("Watching", { exact: true })).toBeVisible();
    expect(ports.release).toHaveBeenCalledOnce();
    await expect
      .element(page.getByRole("textbox", { name: "Type into the page" }))
      .not.toBeInTheDocument();
  } finally {
    await unmount();
  }
});

test("page keys send Backspace and Enter with the same input path as text", async () => {
  const { ports } = fakePorts(true);
  const unmount = await mount(<BotsLiveBrowserView ports={ports} stateRefreshMs={50} />);
  try {
    await page.getByRole("button", { name: "Take control", exact: true }).click();
    await expect.element(page.getByText("You are in control", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Backspace", exact: true }).click();
    await page.getByRole("button", { name: "Enter", exact: true }).click();
    expect(ports.sendInput).toHaveBeenCalledWith({
      type: "key",
      action: "down",
      key: "Backspace",
      code: "Backspace",
    });
    expect(ports.sendInput).toHaveBeenCalledWith({
      type: "key",
      action: "up",
      key: "Enter",
      code: "Enter",
    });
  } finally {
    await unmount();
  }
});

test("revoked control ends the stream and asks for a page check", async () => {
  const fake = fakePorts(true);
  const unmount = await mount(<BotsLiveBrowserView ports={fake.ports} stateRefreshMs={50} />);
  try {
    await page.getByRole("button", { name: "Take control", exact: true }).click();
    await expect.element(page.getByText("You are in control", { exact: true })).toBeVisible();
    fake.revoke();
    await expect
      .element(page.getByText("Check the page before the bot continues", { exact: true }))
      .toBeVisible();
    const pulls = fake.ports.nextFrame.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(fake.ports.nextFrame.mock.calls.length).toBeLessThanOrEqual(pulls + 1);
    await expect
      .element(page.getByRole("textbox", { name: "Type into the page" }))
      .not.toBeInTheDocument();
    await page.getByRole("button", { name: "I checked the page", exact: true }).click();
    expect(fake.ports.acknowledgeRecovery).toHaveBeenCalledOnce();
  } finally {
    await unmount();
  }
});

test("a passive channel takes a hold without a stream or input box", async () => {
  const { ports } = fakePorts(false);
  const unmount = await mount(<BotsLiveBrowserView ports={ports} stateRefreshMs={50} />);
  try {
    await page.getByRole("button", { name: "Take control", exact: true }).click();
    await expect
      .element(
        page.getByText("Work in the browser tab, then hand back. The bot is paused.", {
          exact: true,
        }),
      )
      .toBeVisible();
    expect(ports.nextFrame).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("textbox", { name: "Type into the page" }))
      .not.toBeInTheDocument();
  } finally {
    await unmount();
  }
});

test("older host without the flag keeps the static card; newer host adds Watch live and keeps Open computer", async () => {
  const open = vi.fn();
  const { ports } = fakePorts(false);
  const old = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__computer_snapshot"
      status="completed"
      onOpenComputer={open}
    />,
  );
  try {
    await expect.element(page.getByText("Computer · Inspect browser · Completed")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Watch live", exact: true }))
      .not.toBeInTheDocument();
    await page.getByRole("button", { name: "Open computer", exact: true }).click();
    expect(open).toHaveBeenCalledOnce();
  } finally {
    await old();
  }
  const current = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__computer_snapshot"
      status="completed"
      onOpenComputer={open}
      live={ports}
    />,
  );
  try {
    expect(ports.state).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Watch live", exact: true }).click();
    await expect.element(page.getByText("Watching", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Open computer", exact: true }))
      .toBeVisible();
  } finally {
    await current();
  }
});

test("a browser help request opens the live view by itself", async () => {
  const { ports } = fakePorts(false);
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__request_browser_help"
      status="running"
      live={ports}
    />,
  );
  try {
    await expect.element(page.getByText("Needs you in the browser")).toBeVisible();
    await expect.element(page.getByText("Watching", { exact: true })).toBeVisible();
  } finally {
    await unmount();
  }
});

test("a secret field pauses the view and withholds the page", async () => {
  const { ports } = fakePorts(true);
  let paused = true;
  ports.screenshot.mockImplementation(async () =>
    paused ? { frame: null, paused: true } : { frame: frame(2), paused: false },
  );
  const unmount = await mount(<BotsLiveBrowserView ports={ports} stateRefreshMs={50} />);
  try {
    await expect
      .element(
        page.getByText("Paused while a password or secret field is focused.", { exact: true }),
      )
      .toBeVisible();
    await expect
      .element(page.getByRole("img", { name: "Browser screenshot" }))
      .not.toBeInTheDocument();
    paused = false;
    await expect.element(page.getByRole("img", { name: "Browser screenshot" })).toBeVisible();
  } finally {
    await unmount();
  }
});

test("reusing the view for another bot clears the previous bot's state", async () => {
  const first = fakePorts(false);
  const second = fakePorts(false);
  second.ports.state.mockImplementation(
    async () =>
      ({
        state: botState({
          botId: "bot2",
          request: { status: "waiting", reason: "second bot", requestedAt: 1, expiresAt: 2 },
        }),
        heldByYou: false,
        interactive: false,
        frame: null,
      }) as SongLiveBrowserResult,
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<BotsLiveBrowserView ports={first.ports} stateRefreshMs={50} />),
    );
    await expect.element(page.getByText("Watching", { exact: true })).toBeVisible();
    root.render(<BotsLiveBrowserView ports={second.ports} stateRefreshMs={50} />);
    await expect.element(page.getByText("second bot", { exact: true })).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a finished browser help card stays static and never polls the host", async () => {
  const { ports } = fakePorts(false);
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__request_browser_help"
      status="completed"
      live={ports}
    />,
  );
  try {
    await expect.element(page.getByText("Browser help finished")).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(ports.state).not.toHaveBeenCalled();
    expect(ports.screenshot).not.toHaveBeenCalled();
  } finally {
    await unmount();
  }
});
