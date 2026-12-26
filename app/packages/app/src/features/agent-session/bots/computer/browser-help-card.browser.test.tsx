import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotLiveBrowserResult,
  BotLiveFrame,
  BotLiveControlState,
} from "@getpaseo/protocol/bot-live-browser";
import type { LiveBrowserPorts, LiveFrameUpdate } from "./live-browser";
import { BotsComputerActionCard } from "./timeline-card";

vi.mock("react-i18next", async () => {
  const { botsComputerPaneResources } =
    await import("../../../../i18n/resources/bots-computer-pane");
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

function waitingState(): BotLiveControlState {
  return {
    botId: "bot1",
    holder: "bot",
    heldBy: null,
    request: {
      status: "waiting",
      reason: "The checkout page asks for a one-time code. Please enter it, then hand back.",
      requestedAt: 1,
      expiresAt: Date.now() + 600_000,
    },
    resumeSnapshotRequired: false,
    recoveryRequired: false,
  };
}

const frame: BotLiveFrame = {
  frameId: 1,
  dataBase64: PIXEL,
  mimeType: "image/png",
  width: 100,
  height: 100,
};

const noop = () => undefined;
const HELP_DETAIL = {
  type: "unknown" as const,
  input: { reason: "The checkout page asks for a one-time code." },
  output: null,
};

function ports(): LiveBrowserPorts {
  const result: BotLiveBrowserResult = {
    state: waitingState(),
    heldByYou: false,
    interactive: true,
    frame: null,
  };
  return {
    state: vi.fn(async () => result),
    screenshot: vi.fn(async (): Promise<LiveFrameUpdate> => ({ frame, paused: false })),
    take: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    acknowledgeRecovery: vi.fn(async () => undefined),
    nextFrame: vi.fn(async () => ({ frame, paused: false })),
    ackFrame: vi.fn(),
    sendInput: vi.fn(async () => undefined),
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

test("the browser help card keeps its reason and hand-back at wide and compact widths", async () => {
  const shots = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__amble__request_browser_help"
      status="running"
      detail={HELP_DETAIL}
      live={ports()}
      onOpenBrowser={noop}
      onOpenComputer={noop}
    />,
  );
  try {
    for (const [name, width] of [
      ["wide", 1200],
      ["compact", 390],
    ] as const) {
      await page.viewport(width, 800);
      await expect
        .element(page.getByText("Needs you in the browser", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("The checkout page asks for a one-time code.", { exact: true }))
        .toBeVisible();
      await expect.element(page.getByRole("button", { name: "Take control" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Cancel request" })).toBeVisible();
      // While the live view is embedded, its Take control / Cancel request replace Open browser.
      await expect
        .element(page.getByRole("button", { name: "Open browser", exact: true }))
        .not.toBeInTheDocument();
      if (shots) await page.screenshot({ path: `${shots}/browser-help-card-${name}.png` });
    }
    await page.viewport(1200, 800);
  } finally {
    await unmount();
  }
});
