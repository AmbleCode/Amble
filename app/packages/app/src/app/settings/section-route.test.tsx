import { beforeEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  params: {} as Record<string, unknown>,
  hosts: [] as import("@/types/host-connection").HostProfile[],
  local: { status: "resolved", serverId: "local" } as { status: string; serverId: string | null },
  selection: null as { serverId: string } | null,
  isWeb: true,
}));
vi.mock("@/constants/platform", () => ({
  isNative: false,
  get isWeb() {
    return fixture.isWeb;
  },
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useMemo: (factory: () => unknown) => factory(),
}));
vi.mock("expo-router", () => ({
  Redirect: () => null,
  useLocalSearchParams: () => fixture.params,
}));
vi.mock("@/app/_layout", () => ({ useHostRuntimeBootstrapState: () => ({}) }));
vi.mock("@/components/host-route-bootstrap-boundary", () => ({
  HostRouteBootstrapBoundary: () => null,
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerIdState: () => fixture.local,
}));
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => fixture.hosts }));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  useLastWorkspaceSelection: () => fixture.selection,
}));
vi.mock("@/screens/lazy-settings-screen", () => ({ LazySettingsScreen: () => null }));
vi.mock("@/screens/startup-splash-screen", () => ({ StartupSplashScreen: () => null }));
import SettingsSectionRoute from "./[section]";

beforeEach(() => {
  fixture.params = {};
  fixture.hosts = [];
  fixture.local = { status: "resolved", serverId: "local" };
  fixture.selection = null;
  fixture.isWeb = true;
});
test("an Add computer link hands its intent id to Settings", () => {
  fixture.params = { section: "general", addHost: "42" };
  expect(SettingsSectionRoute().props.children.props.openAddHostIntent).toBe("42");
  fixture.params = { section: "general" };
  expect(SettingsSectionRoute().props.children.props.openAddHostIntent).toBeNull();
});

test("the old Shared apps link opens the viewer", () => {
  fixture.params = { section: "shared-apps" };
  expect(SettingsSectionRoute().props.href).toBe("/viewer");
});

test("the old Terminal settings link opens Chat, where terminal scrollback now lives", () => {
  fixture.params = { section: "terminal" };
  expect(SettingsSectionRoute().props.href).toBe("/settings/chat");
});

test.each([
  ["browser", "/settings/chat"],
  ["editor", "/settings/chat"],
  ["files", "/settings/chat"],
  ["layout", "/settings/chat"],
  ["permissions", "/settings/notifications"],
  ["diagnostics", "/settings/about"],
])("the old %s settings link redirects to its grouped destination", (section, href) => {
  fixture.params = { section };
  expect(SettingsSectionRoute().props.children.props.href).toBe(href);
});

test.each([
  ["remote", "/settings/hosts/remote/integrations"],
  ["missing", "/settings/hosts/local/integrations"],
  [null, "/settings/hosts/local/integrations"],
])("old Integrations links use the selected or local computer (%s)", (selected, href) => {
  fixture.params = { section: "integrations" };
  fixture.hosts = ["local", "remote"].map(
    (serverId) => ({ serverId }) as import("@/types/host-connection").HostProfile,
  );
  fixture.selection = selected ? { serverId: selected } : null;
  const route = SettingsSectionRoute();
  const redirect = route.props.children.type(route.props.children.props);
  expect(redirect.props.href).toBe(href);
});

test.each([
  ["remote", "/settings/hosts/remote/voice"],
  [null, "/settings/hosts/local/voice"],
])("the old device Voice link opens the selected computer's Voice (%s)", (selected, href) => {
  fixture.params = { section: "voice" };
  fixture.hosts = ["local", "remote"].map(
    (serverId) => ({ serverId }) as import("@/types/host-connection").HostProfile,
  );
  fixture.selection = selected ? { serverId: selected } : null;
  const route = SettingsSectionRoute();
  const redirect = route.props.children.type(route.props.children.props);
  expect(redirect.props.href).toBe(href);
});

test("an old Integrations link with no computers returns to Settings", () => {
  fixture.params = { section: "integrations" };
  const route = SettingsSectionRoute();
  expect(route.props.children.type(route.props.children.props).props.href).toBe("/settings");
});

test("an old Integrations link waits for local host discovery", () => {
  fixture.params = { section: "integrations" };
  fixture.local = { status: "loading", serverId: null };
  const route = SettingsSectionRoute();
  expect(route.props.children.type(route.props.children.props).props.bootstrapState).toEqual({});
});

test("a native deep link to Amble Cloud opens the section that shows what the account has", () => {
  fixture.isWeb = false;
  fixture.params = { section: "amble-cloud" };
  const content = SettingsSectionRoute().props.children;
  expect(content.props.view).toEqual({ kind: "section", section: "amble-cloud" });
  expect(content.props.href).toBeUndefined();
});

test("the browser and desktop apps still open Amble Cloud", () => {
  fixture.isWeb = true;
  fixture.params = { section: "amble-cloud" };
  const content = SettingsSectionRoute().props.children;
  expect(content.props.view).toEqual({ kind: "section", section: "amble-cloud" });
  expect(content.props.href).toBeUndefined();
});
