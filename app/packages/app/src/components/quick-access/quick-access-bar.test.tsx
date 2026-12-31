/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import type { SidebarNavItem } from "@/sidebar-nav/model";
import { QuickAccessBar } from "./quick-access-bar";

const state = vi.hoisted(() => ({ items: [] as unknown[], sidebarOpen: true }));

vi.mock("react-native", () => ({
  ScrollView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  View: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: (styles: unknown) => (typeof styles === "function" ? {} : styles) },
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() }, usePathname: () => "/" }));
vi.mock("@/components/desktop/titlebar-drag-region", () => ({ TitlebarDragRegion: () => null }));
vi.mock("@/components/sidebar/sidebar-header-row", async () => {
  const React = await import("react");
  return {
    SidebarRailContext: React.createContext(false),
    SidebarHeaderRow: ({ testID }: { testID?: string }) => <div data-testid={testID} />,
  };
});
vi.mock("@/features/navigation/activity/hooks", () => ({
  useActivityCounts: () => ({ total: 0 }),
}));
vi.mock("@/components/sidebar/use-shared-apps-nav", () => ({
  useSharedAppsNavState: () => ({ available: true, count: 0 }),
}));
vi.mock("@/components/sidebar/use-sidebar-nav-actions", () => ({
  useSidebarNavActions: () => ({
    "new-workspace": { id: "new-workspace", testID: "sidebar-global-new-workspace" },
    library: { id: "library", testID: "sidebar-library" },
    "shared-apps": { id: "shared-apps", testID: "sidebar-shared-apps" },
  }),
}));
vi.mock("@/sidebar-nav", () => ({
  useVisibleSidebarNavItems: () => state.items,
}));
vi.mock("@/plugins/sidebar-items", () => ({
  PluginSidebarItem: ({ group }: { group: { pluginId: string; contributionId: string } }) => (
    <div data-testid={`plugin-sidebar-${group.pluginId}-${group.contributionId}`} />
  ),
}));
vi.mock("@/stores/panel-store", () => ({
  usePanelStore: (
    select: (s: { showMobileAgent: () => void; desktop: { agentListOpen: boolean } }) => unknown,
  ) => select({ showMobileAgent: () => {}, desktop: { agentListOpen: state.sidebarOpen } }),
}));
vi.mock("./rail-expand-handle", () => ({
  RailExpandHandle: () => <div data-testid="quick-access-expand-handle" />,
}));
vi.mock("@/usage/sidebar-item", () => ({
  useOpenSidebarUsage: () => () => {},
  useSidebarUsageOpen: () => false,
  UsageSidebarRoot: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/utils/desktop-window", () => ({ WindowChromeSafeArea: () => null }));
vi.mock("./account-menu", () => ({ QuickAccessAccountMenu: () => null }));
vi.mock("./computers-button", () => ({
  QuickAccessComputers: () => <div data-testid="sidebar-hosts-trigger" />,
}));
vi.mock("./use-new-chat-route", () => ({ useNewChatRoute: () => "/new" }));

afterEach(() => {
  cleanup();
  state.sidebarOpen = true;
});

test("the rail shows every visible plugin header item exactly once", () => {
  state.items = [
    {
      kind: "plugin",
      key: "plugin:design:home",
      visible: true,
      group: { pluginId: "design", contributionId: "home" },
    },
    {
      kind: "plugin",
      key: "plugin:notes:inbox",
      visible: true,
      group: { pluginId: "notes", contributionId: "inbox" },
    },
  ] satisfies unknown[] as SidebarNavItem<"header">[];
  render(<QuickAccessBar sidebarDocked={false} />);
  expect(screen.getAllByTestId("plugin-sidebar-design-home")).toHaveLength(1);
  expect(screen.getAllByTestId("plugin-sidebar-notes-inbox")).toHaveLength(1);
});

test("the rail leaves plugin items to the docked sidebar's own rows", () => {
  state.items = [
    {
      kind: "plugin",
      key: "plugin:design:home",
      visible: true,
      group: { pluginId: "design", contributionId: "home" },
    },
  ] satisfies unknown[] as SidebarNavItem<"header">[];
  render(<QuickAccessBar sidebarDocked />);
  expect(screen.queryByTestId("plugin-sidebar-design-home")).toBeNull();
});

test("Design stays an icon on the rail while the project sidebar is docked", () => {
  state.items = [
    {
      kind: "plugin",
      key: "plugin:amble-design:design",
      visible: true,
      group: { pluginId: "amble-design", contributionId: "design" },
    },
  ] satisfies unknown[] as SidebarNavItem<"header">[];
  render(<QuickAccessBar sidebarDocked />);
  expect(screen.getAllByTestId("plugin-sidebar-amble-design-design")).toHaveLength(1);
});

test("Home is the rail's only way to New Chat", () => {
  state.items = [
    { kind: "builtin", key: "new-workspace", id: "new-workspace", visible: true },
    { kind: "builtin", key: "library", id: "library", visible: true },
  ] satisfies unknown[] as SidebarNavItem<"header">[];
  render(<QuickAccessBar sidebarDocked />);
  expect(screen.getByTestId("quick-access-home")).toBeTruthy();
  expect(screen.getByTestId("quick-access-library")).toBeTruthy();
  expect(screen.queryByTestId("quick-access-new-workspace")).toBeNull();
  expect(screen.queryByTestId("sidebar-global-new-workspace")).toBeNull();
});

test("Shared Content has its icon while switched on, before anything is shared", () => {
  state.items = [
    { kind: "builtin", key: "shared-apps", id: "shared-apps", visible: true },
  ] satisfies unknown[] as SidebarNavItem<"header">[];
  render(<QuickAccessBar sidebarDocked />);
  expect(screen.getByTestId("sidebar-shared-apps")).toBeTruthy();
});

test("Computers leads the rail", () => {
  state.items = [];
  render(<QuickAccessBar sidebarDocked />);
  const computers = screen.getByTestId("sidebar-hosts-trigger");
  const home = screen.getByTestId("quick-access-home");
  expect(computers.compareDocumentPosition(home)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test("only a collapsed sidebar leaves a drag edge on the rail", () => {
  state.items = [];
  render(<QuickAccessBar sidebarDocked />);
  expect(screen.queryByTestId("quick-access-expand-handle")).toBeNull();
  cleanup();
  state.sidebarOpen = false;
  render(<QuickAccessBar sidebarDocked={false} />);
  expect(screen.getByTestId("quick-access-expand-handle")).toBeTruthy();
});
