/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import type { SidebarNavItem } from "@/sidebar-nav/model";
import { SidebarAccountFooter, SidebarDestinationRows } from "./sidebar-destinations";

const state = vi.hoisted(() => ({ items: [] as unknown[], signedIn: false }));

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
    SidebarHeaderRow: ({ testID, label }: { testID?: string; label?: string }) => (
      <div data-testid={testID}>{label}</div>
    ),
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
    "new-workspace": { id: "new-workspace", label: "New", testID: "sidebar-global-new-workspace" },
    library: { id: "library", label: "Projects", testID: "sidebar-library" },
    search: { id: "search", label: "Search", testID: "sidebar-search" },
    "shared-apps": { id: "shared-apps", label: "Shared", testID: "sidebar-shared-apps" },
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
  usePanelStore: (select: (s: { showMobileAgent: () => void }) => unknown) =>
    select({ showMobileAgent: () => {} }),
}));
vi.mock("@/usage/sidebar-item", () => ({
  useOpenSidebarUsage: () => () => {},
  useSidebarUsageOpen: () => false,
  UsageSidebarRoot: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/utils/desktop-window", () => ({ WindowChromeSafeArea: () => null }));
vi.mock("@/usage/in-sidebar", () => ({ useUsageInSidebar: () => ({ inSidebar: false }) }));
vi.mock("./account-menu", () => ({
  QuickAccessAccountMenu: () => <div data-testid="sidebar-account-menu" />,
}));
vi.mock("./computers-button", () => ({
  QuickAccessComputers: () => <div data-testid="sidebar-hosts-trigger" />,
}));
vi.mock("./usage-button", () => ({ UsageButton: () => <div data-testid="sidebar-usage-icon" /> }));
vi.mock("./use-account-identity", () => ({
  useAccountIdentity: () => ({ signedIn: state.signedIn, email: null }),
}));
vi.mock("@/components/sidebar/sidebar-help-menu", () => ({
  SidebarHelpMenu: () => <div data-testid="sidebar-help" />,
}));
vi.mock("@/keyboard", () => ({ useShortcutKeys: () => null }));
vi.mock("@/navigation/settings-navigation", () => ({ openSettingsFromSidebar: vi.fn() }));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  useActiveWorkspaceSelection: () => null,
}));
vi.mock("lucide-react-native/icons/settings", () => ({ default: () => null }));
vi.mock("./use-new-chat-route", () => ({ useNewChatRoute: () => "/new" }));

afterEach(cleanup);

test("the wide sidebar lists each switched-on destination once, with its label", () => {
  state.items = [
    { kind: "builtin", key: "search", id: "search", visible: true },
    { kind: "builtin", key: "shared-apps", id: "shared-apps", visible: true },
  ] satisfies unknown[] as SidebarNavItem<"header">[];
  render(<SidebarDestinationRows onBeforeNavigate={() => {}} />);
  expect(screen.getAllByTestId("sidebar-search")).toHaveLength(1);
  expect(screen.getByTestId("sidebar-search").textContent).toBe("Search");
  expect(screen.getAllByTestId("sidebar-shared-apps")).toHaveLength(1);
});

test("Projects and New Chat have no row here: the list heading and New Chat row are those destinations", () => {
  state.items = [
    { kind: "builtin", key: "new-workspace", id: "new-workspace", visible: true },
    { kind: "builtin", key: "library", id: "library", visible: true },
  ] satisfies unknown[] as SidebarNavItem<"header">[];
  render(<SidebarDestinationRows onBeforeNavigate={() => {}} />);
  expect(screen.queryByTestId("sidebar-library")).toBeNull();
  expect(screen.queryByTestId("sidebar-global-new-workspace")).toBeNull();
});

test("every visible plugin header item is a row, Design included", () => {
  state.items = [
    {
      kind: "plugin",
      key: "plugin:amble-design:design",
      visible: true,
      group: { pluginId: "amble-design", contributionId: "design" },
    },
    {
      kind: "plugin",
      key: "plugin:notes:inbox",
      visible: true,
      group: { pluginId: "notes", contributionId: "inbox" },
    },
  ] satisfies unknown[] as SidebarNavItem<"header">[];
  render(<SidebarDestinationRows onBeforeNavigate={() => {}} />);
  expect(screen.getAllByTestId("plugin-sidebar-amble-design-design")).toHaveLength(1);
  expect(screen.getAllByTestId("plugin-sidebar-notes-inbox")).toHaveLength(1);
});

test("signed out, the foot line has Settings and Help where the account was", () => {
  state.signedIn = false;
  render(<SidebarAccountFooter onBeforeNavigate={() => {}} />);
  expect(screen.getByTestId("sidebar-settings").textContent).toBe("sidebar.actions.settings");
  expect(screen.getByTestId("sidebar-help")).toBeTruthy();
  expect(screen.queryByTestId("sidebar-account-menu")).toBeNull();
});

test("signed in, the foot line keeps the account and its menu", () => {
  state.signedIn = true;
  render(<SidebarAccountFooter onBeforeNavigate={() => {}} />);
  expect(screen.getByTestId("sidebar-account-menu")).toBeTruthy();
  expect(screen.queryByTestId("sidebar-settings")).toBeNull();
});
