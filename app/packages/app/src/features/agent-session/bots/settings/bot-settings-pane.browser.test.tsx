/* eslint-disable react-perf/jsx-no-new-object-as-prop, react/jsx-no-constructed-context-values -- A test frame is measured once per render. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { SafeAreaFrameContext, SafeAreaInsetsContext } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import { DotSettings, type BotSettingsTools, type DotsWorkspaceActions } from "../dot-home";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { useSessionStore } from "@/stores/session-store";
import { useBotsRosterPreferences } from "./roster-preferences";

const appearance = vi.hoisted(() => ({ mode: "dark" }));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const names = [
    ..."Svg SvgXml Path Circle G Line Rect Polyline Polygon Ellipse".split(" "),
    ..."Defs LinearGradient RadialGradient Stop".split(" "),
  ];
  const components = Object.fromEntries(
    names.map((name) => [
      name,
      ({ children, ...props }: React.SVGProps<SVGSVGElement>) =>
        react.createElement(name.toLowerCase(), props, children),
    ]),
  );
  return { ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: dark, lightTheme: light } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const breakpoint = () => (window.innerWidth < 576 ? "xs" : "lg");
  const themeFor = () => (appearance.mode === "dark" ? dark : light);
  return {
    useUnistyles: () => ({
      theme: themeFor(),
      rt: { breakpoint: breakpoint() },
    }),
    UnistylesRuntime: { themeName: appearance.mode, setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((value: unknown) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(themeFor())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (value: unknown) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: unknown) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(themeFor()),
          ...uniProps?.(themeFor()),
        });
      },
  };
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      (values.defaultValue ?? key).replace(
        /\{\{(\w+)\}\}/gu,
        (_match, name: string) => values[name] ?? "",
      ),
  }),
}));
vi.mock("../check-ins", () => ({
  useCheckIns: () => ({}),
  CheckInsSection: () => <div style={{ height: 200 }}>Check-ins</div>,
}));
vi.mock("../tracking", () => ({ TrackingSection: () => null }));
vi.mock("../../events-and-schedules/event-triggers", () => ({
  useEventTriggerSlot: () => null,
}));
vi.mock("../bot-dock/use-bot-run-frequency", () => ({
  useBotRunFrequency: () => ({ refresh: () => undefined }),
}));
vi.mock("../bot-dock/run-frequency-section", () => ({
  RunFrequencySection: () => <div style={{ height: 120 }}>Run frequency</div>,
}));
vi.mock("@/components/schedules/schedule-form-sheet", () => ({
  ScheduleFormSheet: () => null,
}));
vi.mock("@/hooks/use-aggregated-agents", () => ({
  useAggregatedAgents: () => ({ agents: [] }),
}));
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  useAppSettings: () => ({
    settings: { botCostHistory: false },
    updateSettings: vi.fn(),
  }),
}));

const dot: Dot = {
  id: "bot",
  name: "Scout",
  instructions: "Watch the launch page",
  identity: "Launch scout",
  spaceId: null,
};
const data: DotsData = {
  ...emptyDotsData(),
  dots: [dot],
  selectedDotId: "bot",
};
const close = () => undefined;

function actions(overrides: Partial<DotsWorkspaceActions> = {}) {
  return {
    change: vi.fn(() => true),
    createId: () => "copy-id",
    confirm: async () => false,
    policyReady: true,
    hosts: [{ serverId: "host", label: "Studio PC", available: true }],
    ...overrides,
  } as unknown as DotsWorkspaceActions;
}

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  useBotsRosterPreferences.setState({ pinned: {}, hidden: {} });
});
afterEach(() => {
  useSessionStore.setState({ sessions: {} });
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount(width = 1200, height = 900, mode: "dark" | "light" = "dark") {
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, height);
  const theme = mode === "dark" ? darkTheme : lightTheme;
  container = document.createElement("div");
  Object.assign(container.style, {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    width: `${width < 576 ? width : 380}px`,
    marginLeft: "auto",
    background: theme.colors.surface0,
  });
  document.body.style.margin = "0";
  document.body.style.background = theme.colors.surface0;
  document.body.append(container);
  root = createRegistriesRoot(container);
}

const insets = { top: 0, left: 0, right: 0, bottom: 0 };
const fill = { flex: 1 };
// The panel reads through shared fetch-query hooks, which need a client, as the app root supplies.
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

function Shell({ children }: { children: React.ReactNode }) {
  const frame = {
    x: 0,
    y: 0,
    width: window.innerWidth,
    height: window.innerHeight,
  };
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaInsetsContext.Provider value={insets}>
        <SafeAreaFrameContext.Provider value={frame}>
          <GestureHandlerRootView style={fill}>
            <BottomSheetModalProvider>
              <ReducedMotionConfig mode={ReduceMotion.Always} />
              {children}
            </BottomSheetModalProvider>
          </GestureHandlerRootView>
        </SafeAreaFrameContext.Provider>
      </SafeAreaInsetsContext.Provider>
    </QueryClientProvider>
  );
}

async function renderPane(
  paneActions: DotsWorkspaceActions,
  options: {
    width?: number;
    mode?: "dark" | "light";
    placement?: "bar" | "sheet";
    height?: number;
    saved?: DotsData;
    shown?: Dot;
    tools?: BotSettingsTools;
  } = {},
) {
  await mount(options.width ?? 1200, options.height ?? 900, options.mode ?? "dark");
  await act(async () => {
    root.render(
      <Shell>
        <DotSettings
          dot={options.shown ?? dot}
          data={options.saved ?? data}
          actions={paneActions}
          close={close}
          placement={options.placement ?? "bar"}
          tools={options.tools}
        />
      </Shell>,
    );
  });
}

const openPage = (name: string) =>
  // A row with a value reads "Name, value".
  act(async () => page.getByRole("button", { name: new RegExp(`^${name}(,|$)`) }).click());

test("the overview names the Bot above one full-width row per page, with Delete apart", async () => {
  await renderPane(actions());
  await expect.element(page.getByText("Launch scout", { exact: true })).toBeVisible();
  const rows = ["Profile", "Abilities", "Sharing and work", "Delete bot"];
  const [profile, abilities, sharing, deleteBot] = rows.map((name) =>
    page
      .getByRole("button", { name: new RegExp(`^${name}(,|$)`) })
      .element()
      .getBoundingClientRect(),
  );
  // One row per line: same left edge and width, each below the one before.
  expect(abilities!.left).toBe(profile!.left);
  expect(abilities!.width).toBe(profile!.width);
  expect(abilities!.top).toBeGreaterThanOrEqual(profile!.bottom);
  expect(sharing!.top).toBeGreaterThanOrEqual(abilities!.bottom);
  expect(deleteBot!.top).toBeGreaterThan(sharing!.bottom);
});

test("Abilities shows the capability switches in their card without another step", async () => {
  await renderPane(actions());
  await openPage("Abilities");
  await expect.element(page.getByText("Learning proposals", { exact: true })).toBeVisible();
  const section = page.getByTestId("bot-settings-permissions").element();
  let node: Element | null = page.getByText("Public research", { exact: true }).element();
  let boxed = false;
  while (node && node !== section) {
    if (getComputedStyle(node).borderTopWidth !== "0px") boxed = true;
    node = node.parentElement;
  }
  expect(boxed).toBe(true);
});

test("Profile holds the voice controls open", async () => {
  await renderPane(actions());
  await openPage("Profile");
  await expect.element(page.getByText("Read answers aloud", { exact: true })).toBeVisible();
});

test("Title edits the stored identity field", async () => {
  const pane = actions();
  await renderPane(pane);
  await openPage("Profile");
  const field = page.getByRole("textbox", { name: "Title", exact: true });
  await act(async () => field.fill("Watches launches"));
  const updater = (pane.change as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as (
    current: DotsData,
  ) => DotsData;
  expect(updater(data).dots[0]).toMatchObject({ identity: "Watches launches" });
});

test("Manage pins and hides this Bot on this device", async () => {
  await renderPane(actions());
  await openPage("Profile");
  await act(async () => page.getByRole("switch", { name: "Pinned", exact: true }).click());
  expect(useBotsRosterPreferences.getState().pinned.bot).toBe(true);
  await act(async () => page.getByRole("switch", { name: "Hidden", exact: true }).click());
  expect(useBotsRosterPreferences.getState().hidden.bot).toBe(true);
});

test("Duplicate adds a copy with no host-owned settings", async () => {
  const pane = actions();
  await renderPane(pane);
  await openPage("Profile");
  await act(async () => page.getByRole("button", { name: "Duplicate", exact: true }).click());
  const updater = (pane.change as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as (
    current: DotsData,
  ) => DotsData;
  const next = updater(data);
  expect(next.dots).toHaveLength(2);
  expect(next.dots[1]).toMatchObject({
    id: "copy-id",
    name: "Scout copy",
    spaceId: null,
  });
  expect(next.dots[1]!.modelBinding).toBeUndefined();
});

test("status rows stay absent until the computer advertises them", async () => {
  await renderPane(actions());
  expect(page.getByTestId("bot-settings-status").query()).toBeNull();
  expect(page.getByText("Notifications", { exact: true }).query()).toBeNull();
});

// The Status card with every row, for the owner to look at. Active and the counts are sample
// values: no computer can pause one Bot yet, so the app itself supplies no pause row.
const STATUS_EVIDENCE = ".vitest-screenshots/bot-status-20261230";
for (const mode of ["dark", "light"] as const) {
  for (const width of [1200, 390]) {
    test(`capture bot status card ${mode} ${width}`, async () => {
      useSessionStore.setState({
        sessions: { host: { serverInfo: { features: { botPause: true } } } } as never,
      });
      const setLevel = vi.fn();
      await renderPane(actions(), {
        width,
        mode,
        height: width >= 900 ? 1200 : 844,
        placement: width >= 900 ? "bar" : "sheet",
        shown: {
          ...dot,
          computerBinding: { serverId: "host", workspaceId: "w", source: null },
        } as Dot,
        tools: {
          settingsHost: {
            pause: { paused: false, pending: false, failure: null, setPaused: vi.fn() },
            notifications: {
              level: "all",
              levels: ["all", "none"],
              hint: "For this Bot's chats on this device. Sidebar badges always show.",
              pending: false,
              failure: null,
              setLevel,
            },
            activity: { running: 1, needsInput: 2, queued: 0, finished: 14, open: vi.fn() },
          },
        },
      });
      // A phone draws one long form; a wide pane keeps the card on its Profile page.
      if (width >= 900) await openPage("Profile");
      const card = page.getByTestId("bot-settings-status");
      await expect.element(card).toBeVisible();
      await expect
        .element(page.getByText("1 running · 2 waiting on you · 14 finished"))
        .toBeVisible();
      card.element().scrollIntoView({ block: width >= 900 ? "center" : "start" });
      await page.screenshot({ path: `${STATUS_EVIDENCE}/bot-status-${width}-${mode}.png` });
    });
  }
}

// Design evidence for the 2026-12-03 redesign: the pane at four widths in both themes. Vite's fs
// allow list keeps writes inside the app; the folder is copied to the evidence root after the run.
const REDESIGN_EVIDENCE = ".vitest-screenshots/bots-cloud-redesign-20261203";
for (const mode of ["dark", "light"] as const) {
  for (const width of [1200, 1024, 800, 390]) {
    test(`capture bot settings ${mode} ${width}`, async () => {
      await renderPane(
        actions(),
        // Tall enough to show every section, so the evidence shows the rows below the fold too.
        { width, mode, height: 2000, placement: width >= 900 ? "bar" : "sheet" },
      );
      await expect
        .element(
          width >= 900
            ? page.getByRole("button", { name: "Profile", exact: true })
            : page.getByTestId("bot-settings-identity"),
        )
        .toBeVisible();
      await page.screenshot({
        path: `${REDESIGN_EVIDENCE}/bot-settings-${width}-${mode}.png`,
        fullPage: true,
      });
    });
  }
}

// The layout rule from `pane-fields.tsx`, checked on every page so a new input cannot drift: each
// one sits in a card as wide as the other cards, and text fields and pickers share its edges. The
// screenshots it leaves are the gallery to look at when the rule passes but something seems off.
const LAYOUT_EVIDENCE = ".vitest-screenshots/bot-settings-pages";
const FIELDS = 'input, textarea, [role="switch"], [role="button"][aria-label*=" ("]';

/** The nearest framed ancestor wider than any field: the card a control belongs to. */
function cardOf(node: Element, paneWidth: number): DOMRect | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const box = parent.getBoundingClientRect();
    if (getComputedStyle(parent).borderLeftWidth !== "0px" && box.width > paneWidth - 40)
      return box;
  }
  return null;
}

/** A text input is drawn inside a padded frame; the frame is what a person sees. */
function frameOf(node: Element): Element {
  if (!node.matches("input, textarea")) return node;
  let frame = node;
  while (
    frame.parentElement &&
    frame.parentElement.getBoundingClientRect().width - frame.getBoundingClientRect().width < 28
  )
    frame = frame.parentElement;
  return frame;
}

for (const width of [1200, 390]) {
  for (const name of ["Profile", "Abilities", "Sharing and work"]) {
    test(`${name} lines its fields up in cards at ${width}`, async () => {
      // A computer that offers call rules and handoff rules, so their rows are checked too.
      const features = { botCallRules: true, botHandoffRules: true };
      useSessionStore.setState({
        sessions: { host: { serverInfo: { features } } } as never,
      });
      await renderPane(
        actions({
          selectProfileHost: () => undefined,
        }),
        {
          width,
          height: 1400,
          shown: {
            ...dot,
            computerBinding: {
              serverId: "host",
              workspaceId: "w",
              source: null,
            },
          },
          saved: {
            ...data,
            spaces: [{ id: "launch", name: "Launch", pages: [] }] as unknown as DotsData["spaces"],
          },
        },
      );
      await openPage(name);
      const pane = page.getByTestId("bot-settings-pane").element();
      const paneWidth = pane.getBoundingClientRect().width;
      const fields = [...pane.querySelectorAll(FIELDS)].filter(
        (node) => node.getClientRects().length > 0,
      );
      const cards = fields.map((node) => {
        const card = cardOf(node, paneWidth);
        expect(card, `${node.getAttribute("aria-label")} is not in a card`).not.toBeNull();
        return card!;
      });
      const frames = [...new Set(cards.map((card) => `${card.left} ${card.width}`))];
      expect(frames.length, `cards at ${frames.join(", ")}`).toBeLessThanOrEqual(1);
      const stretched = fields.filter((node) => node.getAttribute("role") !== "switch");
      const edges = stretched.map((node) => {
        const card = cardOf(node, paneWidth)!;
        const box = frameOf(node).getBoundingClientRect();
        return {
          left: Math.round(box.left - card.left),
          right: Math.round(card.right - box.right),
        };
      });
      const starts = new Set(edges.map((inset) => inset.left));
      // A field that shares its line with a button stops short of the right edge.
      const ends = new Set(edges.map((inset) => inset.right).filter((right) => right <= 40));
      expect(starts.size, `left insets ${[...starts].join(", ")}`).toBeLessThanOrEqual(1);
      expect(ends.size, `right insets ${[...ends].join(", ")}`).toBeLessThanOrEqual(1);
      expect(pane.scrollWidth).toBeLessThanOrEqual(pane.clientWidth);
      await page.screenshot({
        path: `${LAYOUT_EVIDENCE}/${name.toLowerCase().replaceAll(" ", "-")}-${width}.png`,
      });
    });
  }
}
