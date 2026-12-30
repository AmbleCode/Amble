/* eslint-disable react-perf/jsx-no-new-object-as-prop, react/jsx-no-constructed-context-values -- A test frame is measured once per render. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { SafeAreaFrameContext, SafeAreaInsetsContext } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme } from "@/styles/theme";
import { DotSettings, type DotsWorkspaceActions } from "./dot-home";
import { ConnectedBotPaneSections } from "./bot-dock/pane-sections";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "./model";

const appearance = vi.hoisted(() => ({ mode: "dark" }));
// Stand-ins for the run controls: only their height matters here.
const heights = vi.hoisted(() => ({
  checkIns: { height: 500 },
  frequency: { height: 400 },
}));
// The shared native-only stand-in draws no sheet; a phone width needs the web one.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  // Every name the settings tree imports must exist, drawn or not.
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
  const { darkTheme: theme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  // Phone widths report a phone breakpoint, so the sheet and rows take their compact layout.
  const breakpoint = () => (window.innerWidth < 576 ? "xs" : "lg");
  return {
    useUnistyles: () => ({ theme, rt: { breakpoint: breakpoint() } }),
    UnistylesRuntime: { themeName: appearance.mode, setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((value: unknown) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(theme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (value: unknown) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: unknown) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme),
          ...uniProps?.(theme),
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
// The run controls below the task list have their own tests; here they only take up height.
vi.mock("./check-ins", () => ({
  useCheckIns: () => ({}),
  CheckInsSection: () => <div style={heights.checkIns}>Check-ins</div>,
}));
vi.mock("./tracking", () => ({ TrackingSection: () => null }));
vi.mock("../../events-and-schedules/event-triggers", () => ({
  useEventTriggerSlot: () => null,
}));
vi.mock("./bot-dock/use-bot-run-frequency", () => ({
  useBotRunFrequency: () => ({ refresh: () => undefined }),
}));
vi.mock("./bot-dock/run-frequency-section", () => ({
  RunFrequencySection: () => <div style={heights.frequency}>Run frequency</div>,
}));
vi.mock("@/components/schedules/schedule-form-sheet", () => ({
  ScheduleFormSheet: () => null,
}));

const OUT = "../../../../../../../output/bots-settings-20261129";
const PHASE = (import.meta.env.VITE_REVEAL_PHASE as string | undefined) ?? "after";
const dot: Dot = { id: "bot", name: "Scout", instructions: "", spaceId: null };
const chats: DotChat[] = Array.from({ length: 6 }, (_, index) => ({
  draftId: `task-${index}`,
  dotId: "bot",
  pageId: null,
  title: `Task ${index + 1}`,
  createdAt: 10 - index,
  serverId: "host",
  workspaceId: "work",
  agentId: `agent-${index}`,
}));
const data: DotsData = {
  ...emptyDotsData(),
  dots: [dot],
  chats,
  selectedDotId: "bot",
};
const actions = {
  change: () => true,
  createId: () => "id",
  confirm: async () => false,
  policyReady: true,
} as unknown as DotsWorkspaceActions;
const paneActions = {
  openActivity: () => undefined,
  openChat: () => undefined,
  deleteChat: () => undefined,
  archiveChat: async () => true,
};
const hostLabel = () => "Studio PC";
const renderConnected = (input: object) => (
  <ConnectedBotPaneSections
    {...(input as object)}
    dot={dot}
    data={data}
    chat={chats[0]!}
    hostLabel={hostLabel}
    actions={paneActions}
    serverId="host"
    agentId="agent-0"
    active
    compact={false}
  />
);
const tools = { renderConnected };
const close = () => undefined;

let root: Root;
let container: HTMLDivElement;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
async function mount(width: number, height: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, height);
  container = document.createElement("div");
  Object.assign(container.style, {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    // A phone fills its screen; a desktop bar is a narrow column on the right.
    width: `${width < 576 ? width : 380}px`,
    marginLeft: "auto",
    background: darkTheme.colors.surface0,
  });
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.surface0;
  document.body.append(container);
  root = createRegistriesRoot(container);
}
const insets = { top: 0, left: 0, right: 0, bottom: 0 };
const fill = { flex: 1 };
/** What the app wraps around a sheet. */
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
/**
 * Waits in short steps. React applies queued updates only between them, and a phone sheet mounts its
 * body through one, as it does within a frame in the running app.
 */
async function pause(ms: number) {
  for (let waited = 0; waited < ms; waited += 50)
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
}
const taskList = () => document.querySelector<HTMLElement>('[data-testid="bot-settings-chats"]')!;
function scroller() {
  let node = taskList().parentElement;
  while (node) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight)
      return node;
    node = node.parentElement;
  }
  throw new Error("no scroll container");
}
/** How far below the top of the visible settings the task list starts. */
const taskOffset = () =>
  taskList().getBoundingClientRect().top - scroller().getBoundingClientRect().top;
async function expectTasksRevealed() {
  // The heading sits just above the list, so the list starts within it of the top edge.
  expect(taskOffset()).toBeGreaterThanOrEqual(0);
  expect(taskOffset()).toBeLessThanOrEqual(80);
}

test("See all tasks scrolls the desktop settings bar to this Bot's tasks, every time", async () => {
  await mount(1200, 640);
  const bar = (request: number) => (
    <DotSettings
      dot={dot}
      data={data}
      actions={actions}
      close={close}
      tools={tools}
      placement="bar"
      initialGroup="conversations"
      initialGroupKey={request}
    />
  );
  await act(async () =>
    root.render(<QueryClientProvider client={queryClient}>{bar(1)}</QueryClientProvider>),
  );
  await pause(1600);
  await page.screenshot({ path: `${OUT}/tasks-${PHASE}-desktop.png` });
  await expectTasksRevealed();

  scroller().scrollTop = 0;
  await act(async () =>
    root.render(<QueryClientProvider client={queryClient}>{bar(2)}</QueryClientProvider>),
  );
  await pause(1600);
  await expectTasksRevealed();
});

test("See all tasks scrolls the compact settings sheet to this Bot's tasks", async () => {
  await mount(390, 720);
  await act(async () =>
    root.render(
      <Shell>
        <DotSettings
          dot={dot}
          data={data}
          actions={actions}
          close={close}
          tools={tools}
          initialGroup="conversations"
        />
      </Shell>,
    ),
  );
  await pause(1600);
  await page.screenshot({ path: `${OUT}/tasks-${PHASE}-compact.png` });
  await expectTasksRevealed();
});

test("opening settings for something else leaves the panel at the top", async () => {
  await mount(1200, 640);
  await act(async () =>
    root.render(
      <DotSettings
        dot={dot}
        data={data}
        actions={actions}
        close={close}
        tools={tools}
        placement="bar"
      />,
    ),
  );
  await pause(1600);
  // Nothing was asked for, so the panel opens on its four rows, not on the tasks.
  await expect.element(page.getByRole("button", { name: "Profile", exact: true })).toBeVisible();
  expect(taskList()).toBeNull();
});
