/**
 * Appearance and behaviour of the whole left sidebar, mounted from the real `LeftSidebar` with
 * seeded stores. The screenshots (`.vitest-screenshots`) are what the owner compares against the
 * original Amble sidebar; the assertions pin the ordering, grouping and states they show.
 *
 * The phone sidebar carries the header rows and the full footer. A wide window keeps those in the
 * Quick Access Bar and account menu, so its sidebar is New Chat, Projects and Add project.
 */
import { createElement, type ElementType } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WindowLayoutProvider } from "@/window-layout";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import * as pluginRegistry from "@/plugins/registry";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { defaultHostAppearance } from "@/hosts/appearance";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { seedRuntimeWorkspaces } from "@/test/seed-session";
import { LeftSidebar } from "@/components/left-sidebar";
import { QuickAccessBar } from "@/components/quick-access/quick-access-bar";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { ToastProvider } from "@/contexts/toast-context";
import { SidebarModelProvider } from "@/components/sidebar/sidebar-model";
import type { SidebarNavPreference } from "@/sidebar-nav/model";
import { DEFAULT_USAGE_PREFERENCES, type UsagePreferences } from "@/usage/preferences";

const fixture = vi.hoisted(() => ({
  settings: {
    managerViewEnabled: false,
    botEnabled: true,
    sidebarNavItems: [] as SidebarNavPreference[],
    sidebarFooterItems: [] as SidebarNavPreference[],
    usage: {
      displayAs: "used",
      pins: null,
      serverId: null,
      cardOrder: [],
      cardVisibility: {},
    } as UsagePreferences,
  },
  pathname: "/open-project",
  theme: "dark" as "dark" | "light",
  push: vi.fn(),
  activityTotal: 3,
  sharedApps: { available: false, count: 0 },
}));

vi.mock("lucide-react-native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("lucide-react-native")>()),
  ...(await import("lucide-react")),
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const theme = () => (fixture.theme === "dark" ? darkTheme : lightTheme);
  return {
    UnistylesRuntime: {
      themeName: "dark",
      updateTheme: () => {},
      setAdaptiveThemes: () => {},
      setTheme: () => {},
    },
    StyleSheet: {
      ...StyleSheet,
      create: (styles: object | ((theme: Theme) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(theme())[key] })
          : styles,
    },
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "lg" },
    }),
    withUnistyles:
      (Component: ElementType, mapping?: (theme: Theme) => object) =>
      ({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Theme, rt: { breakpoint: string }) => object;
      }) =>
        createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme(), { breakpoint: window.innerWidth < 720 ? "xs" : "lg" }),
        }),
  };
});
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAppSettings: () => ({
    settings: fixture.settings,
    isLoading: false,
    updateSettings: async (
      updates:
        | Partial<typeof fixture.settings>
        | ((current: typeof fixture.settings) => Partial<typeof fixture.settings>),
    ) => {
      const patch = typeof updates === "function" ? updates(fixture.settings) : updates;
      fixture.settings = { ...fixture.settings, ...patch };
    },
  }),
}));
vi.mock("expo-router", () => ({
  Redirect: () => null,
  router: { push: fixture.push },
  useRouter: () => ({ push: fixture.push }),
  usePathname: () => fixture.pathname,
  useLocalSearchParams: () => ({}),
}));
vi.mock("@/mobile-panels/presentation", async () => {
  const { View } = await import("react-native");
  return {
    MobilePanelOverlay: ({ children }: { children: React.ReactNode }) =>
      createElement(View, { style: { flex: 1 } }, children),
  };
});
vi.mock("@/mobile-panels/provider", () => ({
  useLeftPanelWidth: () => (window.innerWidth < 720 ? window.innerWidth : 320),
  useIsMobilePanelActive: () => true,
  useBlockMobilePanelOpenGestures: () => {},
}));
vi.mock("@/mobile-panels/gestures", async () => {
  const { createContext } = await import("react");
  const gesture = () => ({ gesture: {}, gestureRef: { current: null } });
  return {
    useCloseAgentListGesture: gesture,
    useOpenAgentListGesture: gesture,
    useCloseFileExplorerGesture: gesture,
    useOpenFileExplorerGesture: () => ({}),
    usePanelAwareHorizontalScrollGesture: () => ({}),
    useFileExplorerCloseGestureRef: () => null,
    FileExplorerCloseGestureContext: createContext(null),
  };
});
vi.mock("@/components/sidebar-callout-slot", () => ({ SidebarCalloutSlot: () => null }));
vi.mock("@/hosts/add-host", () => ({ useAddHost: () => () => {} }));
vi.mock("@/plugins/registry", { spy: true });
vi.mock("@/plugins/sidebar-items", () => ({ PluginSidebarItem: () => null }));
vi.mock("@/plugins/sidebar-view", () => ({
  SidebarViewSlot: ({ children }: { children: React.ReactNode }) => children,
  SidebarViewPicker: () => null,
}));
vi.mock("@/hooks/use-shortcut-keys", () => ({ useShortcutKeys: () => null }));
vi.mock("@/features/navigation/activity/hooks", async () => ({
  // The hooks module also passes the pure selectors through.
  ...(await import("@/features/navigation/activity/session-selectors")),
  useActivityItems: () => [],
  useActivityCounts: () => ({ total: fixture.activityTotal }),
}));
vi.mock("@/components/sidebar/use-shared-apps-nav", () => ({
  useSharedAppsNavState: () => fixture.sharedApps,
}));

const SERVER_ID = "main-computer";
const NO_PLUGINS: never[] = [];

function workspace(input: {
  id: string;
  projectId: string;
  projectDisplayName: string;
  name: string;
  status?: WorkspaceDescriptor["status"];
}): WorkspaceDescriptor {
  return {
    createdAt: null,
    lastUserMessageAt: null,
    id: input.id,
    projectId: input.projectId,
    projectDisplayName: input.projectDisplayName,
    projectRootPath: `/repo/${input.projectId}`,
    workspaceDirectory: `/repo/${input.projectId}/${input.id}`,
    projectKind: "git",
    workspaceKind: input.name === "main" ? "local_checkout" : "worktree",
    name: input.name,
    status: input.status ?? "done",
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  };
}

function seedFixtureData() {
  const now = "2026-09-01T00:00:00.000Z";
  (
    getHostRuntimeStore() as unknown as {
      setHostsAndSync: (hosts: unknown[]) => void;
    }
  ).setHostsAndSync([
    {
      serverId: SERVER_ID,
      label: "Studio Mac",
      appearance: defaultHostAppearance(),
      lifecycle: {},
      connections: [],
      preferredConnectionId: null,
      createdAt: now,
      updatedAt: now,
    },
  ]);
  useSessionStore.getState().initializeSession(SERVER_ID, null as never);
  const workspaces = [
    workspace({
      id: "harbor-main",
      projectId: "harbor",
      projectDisplayName: "Harbor",
      name: "main",
      status: "running",
    }),
    workspace({
      id: "harbor-nav",
      projectId: "harbor",
      projectDisplayName: "Harbor",
      name: "polish-navigation",
      status: "needs_input",
    }),
    workspace({
      id: "concierge-main",
      projectId: "concierge",
      projectDisplayName: "ConciergePlanner",
      name: "main",
    }),
    workspace({
      id: "field-main",
      projectId: "fieldnote",
      projectDisplayName: "Fieldnote",
      name: "main",
    }),
  ];
  seedRuntimeWorkspaces(SERVER_ID, new Map(workspaces.map((entry) => [entry.id, entry])));
  useSessionStore.getState().setHasHydratedWorkspaces(SERVER_ID, true);
}

const container = document.createElement("div");
document.body.append(container);
const root = createRoot(container);
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

async function render(width: number, theme: "dark" | "light") {
  fixture.theme = theme;
  const background =
    theme === "dark" ? darkTheme.colors.surfaceSidebar : lightTheme.colors.surfaceSidebar;
  const sidebarWidth = width < 720 ? width : 320;
  await page.viewport(width, 900);
  container.style.cssText = `width:${sidebarWidth}px;height:900px;display:flex;flex-direction:column;background:${background};`;
  flushSync(() =>
    root.render(
      <SafeAreaProvider>
        <WindowLayoutProvider>
          <QueryClientProvider client={queryClient}>
            <KeyboardActionDispatcherProvider>
              <ToastProvider>
                <SidebarModelProvider>
                  <LeftSidebar active desktopOverlay={false} />
                </SidebarModelProvider>
              </ToastProvider>
            </KeyboardActionDispatcherProvider>
          </QueryClientProvider>
        </WindowLayoutProvider>
      </SafeAreaProvider>,
    ),
  );
  // Let the list hydrate and fonts settle before a screenshot.
  await new Promise((resolve) => setTimeout(resolve, 400));
}

const PHONE = 390;

function navOrder(): string[] {
  return [...container.querySelectorAll('[data-testid^="sidebar-"]')]
    .map((element) => element.getAttribute("data-testid") ?? "")
    .filter((id) =>
      [
        "sidebar-search",
        "sidebar-library",
        "sidebar-activity",
        "sidebar-artifacts",
        "sidebar-shared-apps",
        "sidebar-sessions",
        "sidebar-schedules",
        "sidebar-global-new-workspace",
        "sidebar-dots",
      ].includes(id),
    );
}

beforeEach(async () => {
  vi.mocked(pluginRegistry.useInstalledPlugins).mockImplementation(() => NO_PLUGINS);
  await i18n.changeLanguage("en");
  fixture.settings = {
    managerViewEnabled: false,
    botEnabled: true,
    sidebarNavItems: [],
    sidebarFooterItems: [],
    usage: { ...DEFAULT_USAGE_PREFERENCES },
  };
  fixture.pathname = "/open-project";
  fixture.activityTotal = 3;
  fixture.sharedApps = { available: false, count: 0 };
  fixture.push.mockClear();
  seedFixtureData();
});
afterEach(() => flushSync(() => root.render(null)));
afterAll(() => {
  root.unmount();
  container.remove();
});

test("the sidebar leads with Amble's navigation order and names", async () => {
  await render(PHONE, "dark");
  // First install leads with the short default set; the rest stay hidden until chosen.
  expect(navOrder()).toEqual([
    "sidebar-search",
    "sidebar-global-new-workspace",
    "sidebar-library",
    "sidebar-schedules",
    "sidebar-dots",
  ]);
  await expect.element(page.getByTestId("sidebar-library")).toHaveTextContent("Projects");
  await expect.element(page.getByTestId("sidebar-dots")).toHaveTextContent("Bots");
  // The current destination reads as selected, not only as a colour.
  expect(page.getByTestId("sidebar-library").element().getAttribute("aria-current")).toBe("page");
  expect(page.getByTestId("sidebar-search").element().getAttribute("aria-current")).toBeNull();
});

test("the attention count rides the Activity row only, in the accent pill", async () => {
  fixture.settings.sidebarNavItems = [
    { key: "library", visible: true },
    { key: "activity", visible: true },
  ];
  await render(PHONE, "dark");
  await expect.element(page.getByTestId("sidebar-activity-badge")).toHaveTextContent("3");
  expect(page.getByTestId("sidebar-library-badge").query()).toBeNull();
});

test("footer keeps Add project, the computer card, Settings, More, Usage and Help reachable", async () => {
  await render(PHONE, "dark");
  for (const id of [
    "sidebar-add-project",
    "sidebar-hosts-trigger",
    "sidebar-settings",
    "sidebar-more",
  ]) {
    await expect.element(page.getByTestId(id)).toBeVisible();
  }
  await expect.element(page.getByTestId("sidebar-host-connection-status")).toBeVisible();
  // Usage and Help sit behind the caret at this width.
  await page.getByTestId("sidebar-footer-overflow").click();
  await expect.element(page.getByRole("menuitem", { name: "Usage" })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "Help and support" })).toBeVisible();
});

test("a wide window's sidebar is New Chat, Projects and Add project", async () => {
  fixture.settings.sidebarNavItems = [{ key: "activity", visible: true }];
  await render(1440, "dark");
  expect(navOrder()).toEqual(["sidebar-global-new-workspace", "sidebar-library"]);
  // New sits on the sidebar like its neighbours, with no fill until hovered or pressed.
  const newButton = page.getByTestId("sidebar-global-new-workspace").element();
  for (const layer of [newButton, newButton.parentElement!]) {
    expect(getComputedStyle(layer).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  }
  await expect.element(page.getByTestId("sidebar-library")).toHaveTextContent("Projects");
  expect(page.getByTestId("sidebar-library").element().getAttribute("aria-current")).toBe("page");
  await expect.element(page.getByTestId("sidebar-add-project")).toBeVisible();
  for (const id of ["sidebar-settings", "sidebar-hosts-trigger", "sidebar-more", "sidebar-help"]) {
    expect(page.getByTestId(id).query()).toBeNull();
  }
});

test("shared apps appear only when this device has saved some, with a quiet count", async () => {
  fixture.sharedApps = { available: true, count: 4 };
  fixture.settings.sidebarNavItems = [{ key: "shared-apps", visible: true }];
  await render(PHONE, "dark");
  await expect.element(page.getByTestId("sidebar-shared-apps-count")).toHaveTextContent("4");
  expect(page.getByTestId("sidebar-shared-apps-badge").query()).toBeNull();
});

test("saved order and visibility keep working", async () => {
  fixture.settings.sidebarNavItems = [
    { key: "history", visible: true },
    { key: "search", visible: true },
    { key: "library", visible: false },
    { key: "dots", visible: false },
  ];
  await render(PHONE, "dark");
  const order = navOrder();
  expect(order.slice(0, 2)).toEqual(["sidebar-sessions", "sidebar-search"]);
  expect(order).not.toContain("sidebar-library");
  expect(order).not.toContain("sidebar-dots");
});

async function renderBar() {
  fixture.theme = "dark";
  await page.viewport(1440, 900);
  container.style.cssText = `height:900px;display:flex;background:${darkTheme.colors.surfaceSidebar};`;
  flushSync(() =>
    root.render(
      <SafeAreaProvider>
        <WindowLayoutProvider>
          <QueryClientProvider client={queryClient}>
            <KeyboardActionDispatcherProvider>
              <ToastProvider>
                <QuickAccessBar sidebarDocked={false} />
              </ToastProvider>
            </KeyboardActionDispatcherProvider>
          </QueryClientProvider>
        </WindowLayoutProvider>
      </SafeAreaProvider>,
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 400));
}

async function openBarAccountMenu() {
  await page.getByTestId("sidebar-account-menu").click();
  await expect.element(page.getByTestId("quick-access-account-menu")).toBeVisible();
}

test("a wide window keeps computers, Usage, Settings and Help on the bar", async () => {
  await renderBar();
  await expect.element(page.getByTestId("sidebar-hosts-trigger")).toBeVisible();
  await expect.element(page.getByTestId("sidebar-host-connection-status")).toBeVisible();
  await expect.element(page.getByTestId("sidebar-usage-icon")).toBeVisible();
  await openBarAccountMenu();
  await expect.element(page.getByTestId("sidebar-settings")).toBeVisible();
  await expect.element(page.getByTestId("sidebar-help")).toBeVisible();
});

test("a wide window marks work needing attention on the account button and counts it", async () => {
  fixture.settings.sidebarNavItems = [{ key: "activity", visible: true }];
  await renderBar();
  await expect.element(page.getByTestId("sidebar-account-attention")).toBeVisible();
  await openBarAccountMenu();
  // A visible Activity row has its own button on the bar too; the count is in the account menu.
  await expect
    .element(page.getByTestId("quick-access-account-menu").getByTestId("sidebar-activity"))
    .toHaveTextContent("3");
});

test("a wide window shows no attention mark with the Activity row off", async () => {
  await renderBar();
  expect(page.getByTestId("sidebar-account-attention").query()).toBeNull();
});

test("a wide window lists shared apps with their count only when some are saved", async () => {
  fixture.sharedApps = { available: true, count: 4 };
  await renderBar();
  await openBarAccountMenu();
  await expect.element(page.getByTestId("sidebar-shared-apps")).toHaveTextContent("4");

  flushSync(() => root.render(null));
  fixture.sharedApps = { available: false, count: 0 };
  await renderBar();
  await openBarAccountMenu();
  expect(page.getByTestId("sidebar-shared-apps").query()).toBeNull();
});

for (const theme of ["dark", "light"] as const) {
  for (const width of [1440, 390]) {
    test(`screenshot: sidebar at ${width}px, ${theme}`, async () => {
      fixture.sharedApps = { available: true, count: 2 };
      await render(width, theme);
      await page.screenshot({
        path: `./.vitest-screenshots/sidebar-visual-language-${width}-${theme}.png`,
        element: container,
      });
    });
  }
}
