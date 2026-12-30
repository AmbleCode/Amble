import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { lightTheme } from "@/styles/theme";
import { AccessibilityInfo, Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import Bot from "lucide-react-native/icons/bot";
import Search from "lucide-react-native/icons/search";
import { RetainedPanelActivity } from "@/components/retained-panel";
import {
  MobileSidebarDock,
  MobileSidebarNavigation,
} from "@/components/sidebar/mobile-sidebar-chrome";
import { SidebarNavRows } from "@/components/sidebar/sidebar-nav-rows";
import { DEFAULT_CLIENT_SETTINGS } from "@/hooks/use-settings/storage";
import { resolveSidebarNavItems } from "@/sidebar-nav/model";
import { sidebarTooltipResources } from "@/i18n/resources/sidebar-tooltips";
import { i18n } from "@/i18n/i18next";

const renderTestTopRow = (row: React.ReactNode) => (
  <div data-testid="test-top-row">
    {row}
    <button type="button">Collapse</button>
  </div>
);

const mocks = vi.hoisted(() => {
  const presses: string[] = [];
  const pushes: string[] = [];
  const StubIcon = () => null;
  const action = (id: string, label: string, testID: string, onPress?: () => void) => ({
    id,
    label,
    icon: StubIcon,
    isActive: false,
    shortcutKeys: null,
    testID,
    onPress: onPress ?? (() => presses.push(id)),
  });
  const builtin = (id: string, visible = true) => ({
    kind: "builtin" as const,
    key: id,
    id: id as never,
    visible,
  });
  return {
    presses,
    pushes,
    pathname: "/",
    // Overwritten per test; the real hook reads the saved app-only list from the bridge.
    sharedApps: { count: 0, available: false },
    glassAvailable: false,
    StubIcon,
    total: 2,
    items: [
      builtin("search"),
      builtin("library"),
      builtin("activity"),
      builtin("artifacts"),
      builtin("shared-apps"),
      builtin("history", false),
      builtin("schedules", false),
      builtin("new-workspace"),
      builtin("dots", false),
    ],
    actions: {
      search: action("search", "Search", "sidebar-search"),
      library: action("library", "Projects", "sidebar-library"),
      "new-workspace": action("new-workspace", "New", "sidebar-global-new-workspace"),
      activity: action("activity", "Activity", "sidebar-activity"),
      artifacts: action("artifacts", "Artifacts", "sidebar-artifacts"),
      "shared-apps": action("shared-apps", "Shared Content", "sidebar-shared-apps"),
      history: action("history", "History", "sidebar-sessions"),
      schedules: action("schedules", "Schedules", "sidebar-schedules"),
      dots: action("dots", "Bots", "sidebar-dots"),
    } as Record<string, ReturnType<typeof action>>,
  };
});

vi.mock("expo-router", () => {
  const routerMock = {
    back: vi.fn(),
    canGoBack: vi.fn(() => false),
    navigate: vi.fn(),
    push: (...args: unknown[]) => mocks.pushes.push(String(args[0])),
    replace: vi.fn(),
    setParams: vi.fn(),
  };
  const Passthrough = ({ children }: { children?: React.ReactNode }) => children;
  return {
    router: routerMock,
    Redirect: () => null,
    useRouter: () => routerMock,
    usePathname: () => mocks.pathname,
    useGlobalSearchParams: () => ({}),
    useLocalSearchParams: () => ({}),
    Stack: Object.assign(Passthrough, { Screen: () => null }),
  };
});

vi.mock("@/plugins/sidebar-items", async () => {
  const ReactModule = await import("react");
  return { PluginSidebarItem: () => ReactModule.createElement("div") };
});

vi.mock("@/sidebar-nav", () => ({
  useSidebarNavItems: () => ({
    items: mocks.items,
    setVisible: () => {},
    move: () => {},
  }),
  useVisibleSidebarNavItems: () => mocks.items.filter((item) => item.visible),
  builtinSidebarNavIcon: () => mocks.StubIcon,
  footerIconKey: (key: string) => key,
}));

vi.mock("@/components/sidebar/use-sidebar-nav-actions", () => ({
  useSidebarNavActions: () => mocks.actions,
}));

vi.mock("@/components/sidebar/use-shared-apps-nav", () => ({
  useSharedAppsNavState: () => mocks.sharedApps,
}));

vi.mock("@/features/navigation/activity/hooks", () => ({
  useActivityCounts: () => ({
    total: mocks.total,
    byHost: {},
    byProject: {},
    byAgent: {},
  }),
}));

vi.mock("expo-blur", () => ({ BlurView: () => null }));
vi.mock("expo-glass-effect", () => ({
  GlassView: () => null,
  isGlassEffectAPIAvailable: () => mocks.glassAvailable,
  isLiquidGlassAvailable: () => mocks.glassAvailable,
}));
vi.mock("./display-preferences/menu", () => ({
  SidebarDisplayPreferencesMenu: () => null,
}));
vi.mock("@/usage/sidebar-item", () => ({
  useOpenSidebarUsage: () => () => {},
  UsageSidebarItem: () => null,
  UsageSidebarRoot: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./sidebar-footer-overflow-menu", () => ({ HostsPage: () => null }));
vi.mock("./sidebar-help-menu", () => ({ SidebarHelpMenuItems: () => null }));

const container = document.createElement("div");
container.style.cssText = "background:#141618; width:280px;";
document.body.append(container);
const root = createRegistriesRoot(container);

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

afterEach(() => {
  flushSync(() => root.render(null));
  mocks.presses.length = 0;
  mocks.pushes.length = 0;
  mocks.pathname = "/";
  mocks.sharedApps = { count: 0, available: false };
});

afterAll(() => {
  root.unmount();
  container.remove();
});

test("every destination explains its purpose on hover without navigating", async () => {
  const originalItems = mocks.items;
  await page.viewport(1440, 900);
  mocks.sharedApps = { count: 3, available: true };
  try {
    for (const item of originalItems) {
      mocks.items = [{ ...item, visible: true }];
      flushSync(() => root.render(null));
      flushSync(() => root.render(<SidebarNavRows />));
      const testID = mocks.actions[item.id].testID;
      await page.getByTestId(testID).hover();
      await expect
        .element(page.getByTestId(`${testID}-tooltip`))
        .toHaveTextContent(sidebarTooltipResources.en[item.id as "search"]);
      expect(mocks.presses).toEqual([]);
      expect(mocks.pushes).toEqual([]);
    }
  } finally {
    mocks.items = originalItems;
  }
});

test("keyboard focus explains a destination without running its action", async () => {
  const originalItems = mocks.items;
  await page.viewport(1440, 900);
  try {
    mocks.items = originalItems.filter((item) => item.id === "search");
    flushSync(() =>
      root.render(
        <>
          <button type="button" data-testid="before-navigation">
            Before navigation
          </button>
          <SidebarNavRows />
        </>,
      ),
    );
    await page.getByTestId("before-navigation").click();
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(page.getByTestId("sidebar-search").element());
    await expect
      .element(page.getByTestId("sidebar-search-tooltip"))
      .toHaveTextContent(sidebarTooltipResources.en.search);
    expect(mocks.presses).toEqual([]);
  } finally {
    mocks.items = originalItems;
  }
});

test("a fresh sidebar follows Amble's default order with Projects after Search", async () => {
  const originalItems = mocks.items;
  try {
    mocks.items = resolveSidebarNavItems({
      section: "header",
      pluginGroups: [],
      preferences: DEFAULT_CLIENT_SETTINGS.sidebarNavItems,
    }).flatMap((item) => {
      const mock = originalItems.find((candidate) => candidate.key === item.key);
      return mock ? [{ ...mock, visible: item.visible }] : [];
    });
    mocks.sharedApps = { count: 1, available: true };
    flushSync(() => root.render(<SidebarNavRows />));
    expect(
      Array.from(container.querySelectorAll('[role="button"]'), (row) =>
        row.getAttribute("data-testid"),
      ),
    ).toEqual([
      // First install leads with the short default set; the rest stay hidden until chosen.
      "sidebar-search",
      "sidebar-global-new-workspace",
      "sidebar-library",
      "sidebar-schedules",
      "sidebar-dots",
    ]);
  } finally {
    mocks.items = originalItems;
  }
});

test("Projects keeps its saved position ahead of Search and the first row stays composable", async () => {
  const originalItems = mocks.items;
  try {
    const order = ["new-workspace", "library", "activity", "search"];
    mocks.items = order.map((id) => originalItems.find((item) => item.id === id)!);
    flushSync(() => root.render(<SidebarNavRows renderFirstRow={renderTestTopRow} />));
    const newWorkspace = page.getByTestId("sidebar-global-new-workspace").element();
    const library = page.getByTestId("sidebar-library").element();
    const search = page.getByTestId("sidebar-search").element();
    expect(page.getByTestId("test-top-row").element().contains(newWorkspace)).toBe(true);
    expect(
      newWorkspace.compareDocumentPosition(library) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(library.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await page.getByTestId("sidebar-global-new-workspace").click();
    expect(mocks.presses).toEqual(["new-workspace"]);
  } finally {
    mocks.items = originalItems;
  }
});

test("the first row hosts the window controls and follows Search visibility", async () => {
  const originalItems = mocks.items;
  const render = () =>
    flushSync(() => root.render(<SidebarNavRows renderFirstRow={renderTestTopRow} />));
  try {
    render();
    const top = page.getByTestId("test-top-row").element();
    expect(top.contains(page.getByTestId("sidebar-search").element())).toBe(true);
    expect(top.contains(page.getByTestId("sidebar-library").element())).toBe(false);
    await page.getByTestId("sidebar-search").click();
    expect(mocks.presses).toEqual(["search"]);
    mocks.items = mocks.items.map((item) =>
      item.id === "search" ? { ...item, visible: false } : item,
    );
    render();
    expect(
      page
        .getByTestId("test-top-row")
        .element()
        .contains(page.getByTestId("sidebar-library").element()),
    ).toBe(true);
    expect(page.getByTestId("sidebar-search").query()).toBeNull();
  } finally {
    mocks.items = originalItems;
  }
});

test("navigation shows the real Activity count and keeps hidden items hidden", async () => {
  await page.viewport(280, 900);
  flushSync(() => root.render(<SidebarNavRows />));

  const activityRow = page.getByTestId("sidebar-activity");
  await expect.element(activityRow).toBeVisible();
  await expect.element(page.getByTestId("sidebar-activity-badge")).toHaveTextContent("2");
  await expect.element(activityRow).toHaveAttribute("aria-label", "Activity. 2");
  // No count on rows that are not Activity, and a saved-hidden row stays hidden.
  await expect.element(page.getByTestId("sidebar-search")).toBeVisible();
  await expect.element(page.getByTestId("sidebar-artifacts")).toBeVisible();
  expect(page.getByTestId("sidebar-search-badge").query()).toBeNull();
  expect(page.getByTestId("sidebar-sessions").query()).toBeNull();
});

test("the Activity row still runs the existing action", async () => {
  flushSync(() => root.render(<SidebarNavRows />));
  await page.getByTestId("sidebar-activity").click();
  expect(mocks.presses).toEqual(["activity"]);
});

test("the Projects row runs its action and is named Projects", async () => {
  flushSync(() => root.render(<SidebarNavRows />));
  await expect.element(page.getByTestId("sidebar-library")).toHaveTextContent("Projects");
  await page.getByTestId("sidebar-library").click();
  expect(mocks.presses).toEqual(["library"]);
});

test("the Shared Content row is absent when this device has saved no app-only connections", async () => {
  await page.viewport(280, 900);
  flushSync(() => root.render(<SidebarNavRows />));

  // Hidden, not disabled: the destination is empty, so there is no row to press.
  expect(page.getByTestId("sidebar-shared-apps").query()).toBeNull();
  expect(page.getByTestId("sidebar-shared-apps-count").query()).toBeNull();
});

test("the Shared Content row shows a quiet trailing count and runs its action", async () => {
  await page.viewport(280, 900);
  mocks.sharedApps = { count: 3, available: true };
  flushSync(() => root.render(<SidebarNavRows />));

  const row = page.getByTestId("sidebar-shared-apps");
  await expect.element(row).toBeVisible();
  await expect.element(page.getByTestId("sidebar-shared-apps-count")).toHaveTextContent("3");
  await expect.element(row).toHaveAttribute("aria-label", "Shared Content. 3");
  // A saved count is not an attention badge: the row owns no accent-filled badge.
  expect(page.getByTestId("sidebar-shared-apps-badge").query()).toBeNull();

  await row.click();
  expect(mocks.presses).toEqual(["shared-apps"]);
});

test("a saved hidden preference keeps the Shared Content row hidden even with saved apps", async () => {
  await page.viewport(280, 900);
  const visible = mocks.items.map((item) => item.visible);
  mocks.sharedApps = { count: 4, available: true };
  try {
    mocks.items = mocks.items.map((item) =>
      item.id === "shared-apps" ? { ...item, visible: false } : item,
    );
    flushSync(() => root.render(<SidebarNavRows />));
    expect(page.getByTestId("sidebar-shared-apps").query()).toBeNull();
    // Activity is unaffected by the other row's saved visibility.
    await expect.element(page.getByTestId("sidebar-activity")).toBeVisible();
  } finally {
    mocks.items = mocks.items.map((item, index) => ({
      ...item,
      visible: visible[index]!,
    }));
  }
});

test("the compact drawer keeps the Shared Content row beside the other builtins", async () => {
  await page.viewport(390, 844);
  mocks.sharedApps = { count: 2, available: true };
  flushSync(() => root.render(<SidebarNavRows />));
  await expect.element(page.getByTestId("sidebar-shared-apps")).toBeVisible();
  await expect.element(page.getByTestId("sidebar-shared-apps-count")).toHaveTextContent("2");
});

test("Artifacts is reachable through the sidebar", async () => {
  flushSync(() => root.render(<SidebarNavRows />));
  await page.getByTestId("sidebar-artifacts").click();
  expect(mocks.presses).toContain("artifacts");
});

const closeSlotPress = vi.fn();
const closeControl = (
  <button type="button" data-testid="trailing-close" onClick={closeSlotPress}>
    Close
  </button>
);

test("a trailing compact action remains reachable when all saved rows are hidden", async () => {
  const originalItems = mocks.items;
  closeSlotPress.mockClear();
  try {
    mocks.items = originalItems.map((item) => ({ ...item, visible: false }));
    flushSync(() => root.render(<SidebarNavRows firstRowTrailing={closeControl} />));
    await page.getByTestId("trailing-close").click();
    expect(closeSlotPress).toHaveBeenCalledTimes(1);
    expect(mocks.presses).toEqual([]);
  } finally {
    mocks.items = originalItems;
  }
});

const mobileMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
};
const mobileFixtureStyle = {
  position: "relative" as const,
  width: 350,
  height: 812,
};
const mobileBlurTarget = { current: null };
const closeMobileSidebar = () => {
  mocks.presses.push("close");
};
const noOp = () => {};

const phoneHosts = { onAddHost: noOp, onManageHosts: noOp, onOpenHostSettings: noOp };

/** The phone sidebar's two halves, as LeftSidebar draws them. */
function MobileNavigationWithDock() {
  return (
    <>
      <MobileSidebarNavigation
        theme={lightTheme}
        closeSidebar={closeMobileSidebar}
        target={mobileBlurTarget}
        handleOpenProject={noOp}
      />
      <MobileSidebarDock
        theme={lightTheme}
        closeSidebar={closeMobileSidebar}
        handleSettings={noOp}
        settingsLabel="Settings"
        target={mobileBlurTarget}
        handleOpenProject={noOp}
        handleImportSession={noOp}
        hosts={phoneHosts}
      />
    </>
  );
}

test("the phone dock keeps what does not fit behind the caret and launches New", async () => {
  await page.viewport(390, 844);
  const initialItems = mocks.items;
  const searchIcon = mocks.actions.search.icon;
  const botsIcon = mocks.actions.dots.icon;
  mocks.items = initialItems.map((item) =>
    item.id === "dots" ? { ...item, visible: true } : item,
  );
  mocks.actions.search.icon = Search as unknown as typeof searchIcon;
  mocks.actions.dots.icon = Bot as unknown as typeof botsIcon;
  try {
    flushSync(() =>
      root.render(
        // The New button's recent projects hold reads app settings through a query.
        <QueryClientProvider client={new QueryClient()}>
          <SafeAreaProvider initialMetrics={mobileMetrics}>
            <BottomSheetModalProvider>
              <ReducedMotionConfig mode={ReduceMotion.Always} />
              <div style={mobileFixtureStyle}>
                <MobileNavigationWithDock />
              </div>
            </BottomSheetModalProvider>
          </SafeAreaProvider>
        </QueryClientProvider>,
      ),
    );
    container.style.cssText = "width:390px;min-height:844px;background:#fff;color:#191a1c;";
    document.body.style.margin = "0";
    await expect.element(page.getByTestId("sidebar-home")).toHaveTextContent("Home");
    // Search is at the top, the first destinations and Settings are on the bottom line.
    await expect.element(page.getByTestId("sidebar-search")).toBeVisible();
    await expect.element(page.getByTestId("sidebar-library")).toBeVisible();
    await expect.element(page.getByTestId("sidebar-settings")).toBeVisible();
    expect(page.getByTestId("sidebar-archived").query()).toBeNull();
    await page.getByTestId("sidebar-more").click();
    await expect.element(page.getByTestId("sidebar-archived")).toBeVisible();
    await expect.element(page.getByTestId("sidebar-more-add-project")).toBeVisible();
    await expect.element(page.getByTestId("sidebar-more-display")).toBeVisible();
    // At this width the menu opens as a bottom sheet, which Escape closes.
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByTestId("sidebar-more-add-project")).not.toBeInTheDocument();
    mocks.presses.length = 0;
    await page.getByTestId("sidebar-global-new-workspace").click();
    expect(mocks.presses).toEqual(["close", "new-workspace"]);
  } finally {
    mocks.items = initialItems;
    mocks.actions.search.icon = searchIcon;
    mocks.actions.dots.icon = botsIcon;
    container.style.cssText = "background:#141618; width:280px;";
    document.body.style.margin = "";
  }
});

test("the phone dock paints the accent pill while its hidden retained sidebar waits to show", async () => {
  await page.viewport(390, 844);
  type AccessibilityInfoWithTransparency = typeof AccessibilityInfo & {
    isReduceTransparencyEnabled?: () => Promise<boolean>;
  };
  const transparencyInfo = AccessibilityInfo as AccessibilityInfoWithTransparency;
  const initialItems = mocks.items;
  const originalOS = Platform.OS;
  const originalAddEventListener = AccessibilityInfo.addEventListener;
  const originalReduceMotion = AccessibilityInfo.isReduceMotionEnabled;
  const originalReduceTransparency = transparencyInfo.isReduceTransparencyEnabled;
  try {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
    AccessibilityInfo.addEventListener = vi.fn(() => ({
      remove: () => {},
    })) as unknown as typeof AccessibilityInfo.addEventListener;
    AccessibilityInfo.isReduceMotionEnabled = vi.fn(async () => true);
    transparencyInfo.isReduceTransparencyEnabled = vi.fn(async () => false);
    mocks.glassAvailable = true;
    flushSync(() =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <SafeAreaProvider initialMetrics={mobileMetrics}>
            <RetainedPanelActivity active={false}>
              <div style={mobileFixtureStyle}>
                <MobileSidebarDock
                  theme={lightTheme}
                  closeSidebar={closeMobileSidebar}
                  handleSettings={noOp}
                  settingsLabel="Settings"
                  target={mobileBlurTarget}
                  handleOpenProject={noOp}
                  handleImportSession={noOp}
                  hosts={phoneHosts}
                />
              </div>
            </RetainedPanelActivity>
          </SafeAreaProvider>
        </QueryClientProvider>,
      ),
    );
    await expect
      .poll(() =>
        Array.from(
          container.querySelectorAll("*"),
          (node) => getComputedStyle(node).backgroundColor,
        ),
      )
      .toContain("rgba(50, 107, 158, 0.96)");
  } finally {
    flushSync(() => root.render(null));
    mocks.glassAvailable = false;
    mocks.items = initialItems;
    AccessibilityInfo.addEventListener = originalAddEventListener;
    AccessibilityInfo.isReduceMotionEnabled = originalReduceMotion;
    if (originalReduceTransparency) {
      transparencyInfo.isReduceTransparencyEnabled = originalReduceTransparency;
    } else {
      Reflect.deleteProperty(transparencyInfo, "isReduceTransparencyEnabled");
    }
    Object.defineProperty(Platform, "OS", { configurable: true, value: originalOS });
  }
});
