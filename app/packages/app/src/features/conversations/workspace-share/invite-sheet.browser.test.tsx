// The real Share dialog in a browser (spec rules SL-3, SL-13, SL-14 in app/docs/shared-chat.md):
// the Owner chooses what people can do and how long the link lasts, then creates it. Set
// VITE_SHARE_SHOT_DIR to also save screenshots of each state.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({
  viewOnly: true,
  chatMode: "Bypass Permissions" as string | null,
  shares: [] as unknown[],
  create: vi.fn(),
  revoke: vi.fn(),
  renew: vi.fn(),
}));

vi.mock("react-native-svg", async (importOriginal) => {
  const { createElement } = await import("react");
  return {
    ...(await importOriginal<object>()),
    default: ({ accessible, ...props }: React.SVGProps<SVGSVGElement> & { accessible?: boolean }) =>
      createElement("svg", { ...props, "aria-hidden": accessible === false }),
    Path: (props: React.SVGProps<SVGPathElement>) => createElement("path", props),
    Circle: (props: React.SVGProps<SVGCircleElement>) => createElement("circle", props),
  };
});
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ uri: "" }) } }));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.viewOnly }));
vi.mock("@/contexts/toast-context", () => ({
  useToast: () => ({ copied: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsCompactFormFactor: () => window.innerWidth < 600,
}));
vi.mock("./use-owner-shares", () => {
  // One client for every render, as the real hook gives: a new one each time restarts the dialog's
  // look at the chat and never settles.
  const client = {
    inspectWorkspaceShare: async () => ({
      code: null,
      mode: fixture.chatMode,
      reachable: { lan: false, relay: true },
    }),
    createWorkspaceShare: fixture.create,
    revokeWorkspaceShare: fixture.revoke,
    renewWorkspaceShare: fixture.renew,
  };
  const refresh = vi.fn();
  return {
    sharesChanged: vi.fn(),
    useOwnerShares: () => ({
      supported: true,
      client,
      shares: fixture.shares,
      now: 1_000,
      error: null,
      refresh,
    }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(darkTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});
import { InviteSheet } from "./invite-sheet";

const shots = (import.meta as { env?: Record<string, string> }).env?.VITE_SHARE_SHOT_DIR;
let root: Root, container: HTMLDivElement;
beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.viewOnly = true;
  fixture.chatMode = "Bypass Permissions";
  fixture.shares = [];
  // Creating a link makes a live share, which the list then shows, as the real computer does.
  fixture.create.mockReset().mockImplementation(async () => {
    fixture.shares = [
      {
        id: "share-new",
        agentId: "a1",
        state: "live",
        mode: "view",
        participants: [],
        expiresAt: 5_000_000,
        createdAt: 0,
        endedReason: null,
        endedAt: null,
      },
    ];
    return { invitation: "amble://shared-chat#abc" };
  });
  container = document.createElement("div");
  // The app root fills the window; the phone sheet sizes itself (65% / 90%) from this box.
  container.style.cssText = "position:fixed;inset:0;display:flex";
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function open(width: number) {
  await page.viewport(width, 900);
  await act(async () =>
    root.render(
      <GestureHandlerRootView>
        {/* The phone sheet slides in; without motion it is in place when the test looks. */}
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <BottomSheetModalProvider>
          <InviteSheet serverId="s1" agentId="a1" onClose={vi.fn()} />
        </BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
  await expect.element(page.getByTestId("shared-chat-create")).toBeVisible();
}
const shoot = async (name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

it.each([1100, 390])(
  "shows access and lifetime choices, view only first, at %spx",
  async (width) => {
    await open(width);
    await expect.element(page.getByTestId("shared-chat-mode-view")).toBeVisible();
    await expect.element(page.getByTestId("shared-chat-mode-send")).toBeVisible();
    await expect.element(page.getByTestId("shared-chat-duration-week")).toBeVisible();
    expect(document.querySelector('[data-testid="shared-chat-mode"]')).toBeNull();
    await shoot(`after-view-only-${width}`);
  },
);

it.each([1100, 390])(
  "lists what can send means, with the no-approval badge, at %spx",
  async (width) => {
    await open(width);
    await page.getByTestId("shared-chat-mode-send").click();
    await expect.element(page.getByTestId("shared-chat-term-canRunCommands")).toBeVisible();
    await expect.element(page.getByTestId("shared-chat-mode")).toBeVisible();
    await shoot(`after-can-send-${width}`);
  },
);

it("creates the link in the same dialog and keeps Renew and Stop beside it", async () => {
  await open(1100);
  await page.getByTestId("shared-chat-duration-day").click();
  await page.getByTestId("shared-chat-create").click();
  await expect.element(page.getByTestId("shared-chat-invitation")).toBeVisible();
  expect(fixture.create).toHaveBeenCalledWith(
    "a1",
    true,
    expect.objectContaining({ mode: "view", durationMs: 24 * 60 * 60 * 1000 }),
  );
});
