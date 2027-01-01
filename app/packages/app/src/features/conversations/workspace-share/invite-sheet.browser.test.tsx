// The real Share panel in a browser (spec rules SL-3, SL-13, SL-14 in app/docs/shared-chat.md):
// the Owner chooses what people can do and how long the link lasts, then creates it; who has
// access is listed below. Set VITE_SHARE_SHOT_DIR to also save screenshots of each state, in the
// dark and light themes, as a dialog (phone width) and as the popover's content (desktop width).
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({
  light: false,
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
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.viewOnly }));
// The team row is the account service's to offer; it has its own tests.
vi.mock("@/features/account-billing/organizations/share-entry", () => ({
  useTeamShare: () => null,
}));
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
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.light ? lightTheme : darkTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
import { InviteSheet } from "./invite-sheet";
import { SharePanel } from "./share-panel";

const shots = (import.meta as { env?: Record<string, string> }).env?.VITE_SHARE_SHOT_DIR;
let root: Root, container: HTMLDivElement;
const liveShare = (participants: string[], mode: "view" | "send" = "view") => ({
  id: "share-1",
  agentId: "a1",
  state: "live",
  mode,
  participants,
  expiresAt: 5_000_000,
  createdAt: 0,
  endedReason: null,
  endedAt: null,
});
beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.light = false;
  fixture.viewOnly = true;
  fixture.chatMode = "Bypass Permissions";
  fixture.shares = [];
  // Creating a link makes a live share, which the list then shows, as the real computer does.
  fixture.create.mockReset().mockImplementation(async () => {
    fixture.shares = [liveShare([])];
    return { invitation: "amble://shared-chat#abc" };
  });
  container = document.createElement("div");
  // The app root fills the window; the phone sheet sizes itself (65% / 90%) from this box.
  container.style.cssText = "position:fixed;inset:0;display:flex";
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

type Surface = "sheet" | "popover";
const SURFACES: [Surface, number][] = [
  ["popover", 1100],
  ["sheet", 390],
];

async function open(surface: Surface, width: number) {
  await page.viewport(width, 900);
  const popover = surface === "popover";
  await act(async () =>
    root.render(
      <GestureHandlerRootView>
        {/* The phone sheet slides in; without motion it is in place when the test looks. */}
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <BottomSheetModalProvider>
          {popover ? (
            <div
              style={{
                margin: "56px 24px 0 auto",
                width: 380,
                height: "fit-content",
                borderRadius: 14,
                border: "1px solid rgba(128,128,128,0.35)",
                background: fixture.light ? "#ffffff" : "#1b1b1d",
                boxShadow: "0 12px 40px rgba(0,0,0,0.35)",
              }}
            >
              <SharePanel
                serverId="s1"
                agentId="a1"
                hostName="Studio PC"
                onClose={vi.fn()}
                onOpenContent={vi.fn()}
              />
            </div>
          ) : (
            <InviteSheet
              serverId="s1"
              agentId="a1"
              hostName="Studio PC"
              onClose={vi.fn()}
              onOpenContent={vi.fn()}
            />
          )}
        </BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
  await expect.element(page.getByTestId("shared-chat-owner")).toBeVisible();
}
const shoot = async (name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
/** One screenshot per theme, named `<state>-<surface>-<width>-<theme>`; `setup` replays the clicks. */
async function shootThemes(
  state: string,
  surface: Surface,
  width: number,
  setup: () => Promise<void> = async () => undefined,
) {
  const initial = fixture.shares;
  for (const light of [false, true]) {
    fixture.light = light;
    fixture.shares = initial;
    await act(async () => root.render(<div />));
    await open(surface, width);
    await setup();
    await shoot(`${state}-${surface}-${width}-${light ? "light" : "dark"}`);
  }
}

const levelsSetup = async () => {
  await page.getByTestId("shared-chat-access-row").click();
  await page.getByTestId("shared-chat-mode-send").click();
  await page.getByTestId("shared-chat-terms-toggle").click();
  await expect.element(page.getByTestId("shared-chat-term-canRunCommands")).toBeVisible();
};
const createSetup = async () => {
  await page.getByTestId("shared-chat-create").click();
  await expect.element(page.getByTestId("shared-chat-invitation")).toBeVisible();
};

it.each(SURFACES)(
  "shows the lifetime choice, owner and notice, as a %s at %spx",
  async (surface, width) => {
    await open(surface, width);
    await expect.element(page.getByTestId("shared-chat-duration-week")).toBeVisible();
    await expect.element(page.getByTestId("shared-chat-create")).toBeVisible();
    await expect.element(page.getByTestId("shared-chat-settings")).toBeVisible();
    expect(document.querySelector('[data-testid="shared-chat-mode-view"]')).toBeNull();
    expect(document.querySelector('[data-testid="shared-chat-mode"]')).toBeNull();
    await shootThemes("empty", surface, width);
  },
);

it.each(SURFACES)(
  "lists view only first, and what Can send means with the no-approval badge, as a %s at %spx",
  async (surface, width) => {
    await open(surface, width);
    await page.getByTestId("shared-chat-access-row").click();
    await expect.element(page.getByTestId("shared-chat-mode-view")).toBeVisible();
    await expect.element(page.getByTestId("shared-chat-mode-send")).toBeVisible();
    await page.getByTestId("shared-chat-mode-send").click();
    await page.getByTestId("shared-chat-terms-toggle").click();
    await expect.element(page.getByTestId("shared-chat-term-canRunCommands")).toBeVisible();
    await expect.element(page.getByTestId("shared-chat-mode")).toBeVisible();
    await shootThemes("levels", surface, width, levelsSetup);
  },
);

it("creates the link in the same panel and keeps Renew and Stop with who has access", async () => {
  await open("popover", 1100);
  await page.getByTestId("shared-chat-duration-day").click();
  await page.getByTestId("shared-chat-create").click();
  await expect.element(page.getByTestId("shared-chat-invitation")).toBeVisible();
  await expect.element(page.getByTestId("shared-chat-renew")).toBeVisible();
  await expect.element(page.getByTestId("shared-chat-stop")).toBeVisible();
  expect(fixture.create).toHaveBeenCalledWith(
    "a1",
    true,
    expect.objectContaining({ mode: "view", durationMs: 24 * 60 * 60 * 1000 }),
  );
});

it.each(SURFACES)("shows the new link with Copy link, as a %s at %spx", async (surface, width) => {
  const unshared = fixture.shares;
  await open(surface, width);
  await page.getByTestId("shared-chat-create").click();
  await expect.element(page.getByTestId("shared-chat-invitation")).toBeVisible();
  await expect.element(page.getByTestId("shared-chat-copy")).toBeVisible();
  // The screenshots replay the click, so they start again from a chat that is not shared.
  fixture.shares = unshared;
  await shootThemes("link", surface, width, createSetup);
});

it.each(SURFACES)("lists the guests who joined, as a %s at %spx", async (surface, width) => {
  fixture.shares = [liveShare(["Ada's laptop", "Studio Mac", "Grace"], "send")];
  await open(surface, width);
  await expect.element(page.getByTestId("shared-chat-renew")).toBeVisible();
  expect(document.querySelectorAll('[data-testid="shared-chat-guest"]')).toHaveLength(3);
  await shootThemes("guests", surface, width);
});

it.each(SURFACES)("says nobody has joined yet, as a %s at %spx", async (surface, width) => {
  fixture.shares = [liveShare([])];
  await open(surface, width);
  await expect.element(page.getByTestId("shared-chat-nobody")).toBeVisible();
  await shootThemes("nobody", surface, width);
});
