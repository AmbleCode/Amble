import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type {
  BotLiveBrowserResult,
  BotLiveControlState,
  BotLiveFrame,
} from "@getpaseo/protocol/bot-live-browser";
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
const frame = (frameId: number): BotLiveFrame => ({
  frameId,
  dataBase64: PIXEL,
  mimeType: "image/png",
  width: 100,
  height: 100,
});
const botState = (patch: Partial<BotLiveControlState> = {}): BotLiveControlState => ({
  botId: "bot1",
  holder: "bot",
  heldBy: null,
  request: null,
  resumeSnapshotRequired: false,
  recoveryRequired: false,
  ...patch,
});

const noop = () => undefined;
const SIGN_IN_CONTINUE_DETAIL = {
  type: "unknown" as const,
  input: { reason: "Sign in to continue" },
  output: null,
};
const CAPTCHA_DETAIL = {
  type: "unknown" as const,
  input: { reason: "Solve the CAPTCHA" },
  output: null,
};
const SIGN_IN_DETAIL = { type: "unknown" as const, input: { reason: "Sign in" }, output: null };
const completedDetail = (status: string) => ({
  type: "unknown" as const,
  input: { reason: "Sign in" },
  output: { content: [], structuredContent: { status, instruction: "stop" } },
});
const COMPLETED_DETAILS = {
  handed_back: completedDetail("handed_back"),
  expired: completedDetail("expired"),
  cancelled: completedDetail("cancelled"),
  interrupted: completedDetail("interrupted"),
};
let openedBrowser = 0;
let openedComputer = 0;
const handleOpenBrowser = () => {
  openedBrowser += 1;
};
const handleOpenComputer = () => {
  openedComputer += 1;
};

function fakePorts(interactive: boolean) {
  let current: BotLiveBrowserResult = {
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
    cancel: vi.fn(async () => {
      current = {
        ...current,
        state: botState(),
        heldByYou: false,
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
  const root = createRegistriesRoot(container);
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
    await expect.element(page.getByRole("textbox", { name: "Browser page" })).toBeVisible();
    const polledBefore = ports.screenshot.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2300));
    expect(ports.screenshot.mock.calls.length).toBe(polledBefore);

    await page.getByRole("button", { name: "Hand back", exact: true }).click();
    await expect.element(page.getByText("Watching", { exact: true })).toBeVisible();
    expect(ports.release).toHaveBeenCalledOnce();
    await expect
      .element(page.getByRole("textbox", { name: "Browser page" }))
      .not.toBeInTheDocument();
  } finally {
    await unmount();
  }
});

type Sent = Parameters<LiveBrowserPorts["sendInput"]>[0];

test("with control, the picture takes the mouse, the wheel, typing, shortcuts and paste", async () => {
  const { ports } = fakePorts(true);
  const sent: Sent[] = [];
  ports.sendInput.mockImplementation((async (event: Sent) => {
    sent.push(event);
  }) as never);
  const unmount = await mount(<BotsLiveBrowserView ports={ports} stateRefreshMs={50} />);
  try {
    await page.getByRole("button", { name: "Take control", exact: true }).click();
    const picture = page.getByRole("img", { name: "Browser screenshot" });
    await expect.element(picture).toBeVisible();
    await picture.click();
    await expect
      .poll(() =>
        sent.flatMap((e) => (e.type === "mouse" && e.action !== "move" ? [e.action] : [])),
      )
      .toEqual(["down", "up"]);
    // The click put the keyboard on the page: no box to find first.
    await userEvent.keyboard("a{Enter}{Tab}{Escape}{ArrowLeft}{Backspace}{Control>}a{/Control}");
    await expect
      .poll(() => sent.flatMap((e) => (e.type === "key" && e.action === "down" ? [e.key] : [])))
      .toEqual(["a", "Enter", "Tab", "Escape", "ArrowLeft", "Backspace", "Control", "a"]);
    expect(sent.filter((e) => e.type === "key" && e.action === "up")).toHaveLength(8);
    const field = page.getByRole("textbox", { name: "Browser page" }).element();
    expect(document.activeElement).toBe(field);

    // Pasted and composed text arrives in the field and is sent whole.
    const area = field as HTMLTextAreaElement;
    area.value = "こんにちは";
    area.dispatchEvent(new InputEvent("input", { isComposing: true }));
    expect(sent.some((e) => e.type === "text")).toBe(false);
    area.dispatchEvent(new CompositionEvent("compositionend"));
    await expect.poll(() => sent).toContainEqual({ type: "text", text: "こんにちは" });
    expect(area.value).toBe("");

    const surface = page.getByTestId("bot-live-surface").element();
    const box = picture.element().getBoundingClientRect();
    surface.dispatchEvent(
      new WheelEvent("wheel", {
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
        deltaY: 120,
        cancelable: true,
      }),
    );
    await expect.poll(() => sent.some((e) => e.type === "wheel" && e.deltaY === 120)).toBe(true);
    await expect
      .element(page.getByRole("button", { name: "Tab", exact: true }))
      .not.toBeInTheDocument();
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
      .element(page.getByRole("textbox", { name: "Browser page" }))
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
      .element(page.getByRole("textbox", { name: "Browser page" }))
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

test("a waiting help card shows the reason and offers take-over and cancel", async () => {
  const { ports } = fakePorts(true);
  const waiting: BotLiveBrowserResult = {
    state: botState({
      request: {
        status: "waiting",
        reason: "Sign in to continue",
        requestedAt: 1,
        expiresAt: 2,
      },
    }),
    heldByYou: false,
    interactive: true,
    frame: null,
  };
  // Stable objects: a fresh result on every poll would re-render forever in this harness.
  const cancelled: BotLiveBrowserResult = {
    state: botState(),
    heldByYou: false,
    interactive: true,
    frame: null,
  };
  let current = waiting;
  ports.state.mockImplementation(async () => current);
  ports.cancel.mockImplementation(async () => {
    current = cancelled;
  });
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__request_browser_help"
      status="running"
      detail={SIGN_IN_CONTINUE_DETAIL}
      live={ports}
    />,
  );
  try {
    await expect.element(page.getByText("Sign in to continue", { exact: true })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Take control" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel request" }).click();
    await expect.poll(() => ports.cancel.mock.calls.length).toBe(1);
    await expect.element(page.getByText("Watching", { exact: true })).toBeVisible();
  } finally {
    await unmount();
  }
});

test("without a live view the card keeps the reason and says the view is unavailable", async () => {
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__request_browser_help"
      status="running"
      detail={CAPTCHA_DETAIL}
      onOpenComputer={noop}
    />,
  );
  try {
    await expect.element(page.getByText("Solve the CAPTCHA", { exact: true })).toBeVisible();
    await expect.element(page.getByTestId("bot-browser-help-unavailable")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Open computer", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Open browser", exact: true }))
      .not.toBeInTheDocument();
  } finally {
    await unmount();
  }
});

// A device browser has no live view to embed, so the card offers the Bot's browser pane instead.
test("a waiting help card opens the Bot's browser, not its settings page", async () => {
  openedBrowser = 0;
  openedComputer = 0;
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__request_browser_help"
      status="running"
      detail={SIGN_IN_DETAIL}
      onOpenBrowser={handleOpenBrowser}
      onOpenComputer={handleOpenComputer}
    />,
  );
  try {
    await page.getByRole("button", { name: "Open browser", exact: true }).click();
    expect(openedBrowser).toBe(1);
    expect(openedComputer).toBe(0);
  } finally {
    await unmount();
  }
});

test("finished help cards say how the request ended", async () => {
  for (const [status, label] of [
    ["handed_back", "Browser help finished"],
    ["expired", "Browser help expired"],
    ["cancelled", "Browser help cancelled"],
    ["interrupted", "Browser help interrupted"],
  ] as const) {
    const { ports } = fakePorts(false);
    const unmount = await mount(
      <BotsComputerActionCard
        toolName="mcp__lyre__request_browser_help"
        status="completed"
        detail={COMPLETED_DETAILS[status]}
        live={ports}
      />,
    );
    try {
      await expect.element(page.getByText(label, { exact: true })).toBeVisible();
      // History never polls the host.
      expect(ports.state).not.toHaveBeenCalled();
    } finally {
      await unmount();
    }
  }
});

test("a failed help call names the unavailable outcome and never polls", async () => {
  const { ports } = fakePorts(false);
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__request_browser_help"
      status="failed"
      detail={SIGN_IN_DETAIL}
      live={ports}
    />,
  );
  try {
    await expect
      .element(page.getByText("Browser help needs attention", { exact: true }))
      .toBeVisible();
    await expect.element(page.getByTestId("bot-browser-help-unavailable")).toBeVisible();
    expect(ports.state).not.toHaveBeenCalled();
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
      }) as BotLiveBrowserResult,
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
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

test("says plainly when the Bot is in a browser this view cannot show", async () => {
  const { ports } = fakePorts(false);
  // The host follows the Bot's tab; a target outside the granted workspace is refused with this code.
  ports.screenshot.mockRejectedValue(new Error("BOT_LIVE_OTHER_WORKSPACE"));
  const unmount = await mount(<BotsLiveBrowserView ports={ports} />);
  try {
    await expect.element(page.getByText("A different browser", { exact: true })).toBeVisible();
    await expect
      .element(page.getByText("The Bot is using a browser this view cannot show.", { exact: true }))
      .toBeVisible();
    // No take-over control for a page the person cannot see.
    await expect
      .element(page.getByRole("button", { name: "Take control" }))
      .not.toBeInTheDocument();
  } finally {
    await unmount();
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

test("a device the computer refuses is told so and offered no Take control", async () => {
  const { ports } = fakePorts(true);
  // One object for every read: this file's `t` is new on each render, so fresh objects never settle.
  const refused: BotLiveBrowserResult = {
    state: botState(),
    heldByYou: false,
    interactive: true,
    frame: null,
    takeoverOff: true,
  };
  ports.state.mockImplementation(async () => refused);
  const unmount = await mount(<BotsLiveBrowserView ports={ports} />);
  await expect
    .element(page.getByText("Take-over from other devices is turned off on this computer."))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Take control" })).not.toBeInTheDocument();
  if (import.meta.env.VITE_AMBLE_PANE_SHOTS)
    await page.screenshot({
      path: `${import.meta.env.VITE_AMBLE_PANE_SHOTS}/takeover-off-live-view.png`,
    });
  await unmount();
}, 90_000);
