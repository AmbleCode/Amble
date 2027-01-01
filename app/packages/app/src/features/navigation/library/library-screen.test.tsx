/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { LibraryContentProps } from "./library-content";

const fixture = vi.hoisted(() => ({
  loading: false,
  closePair: () => {},
  studio: null as { connect(): void } | null,
  props: null as LibraryContentProps | null,
  hostFilters: [] as readonly string[],
  hosts: [
    { serverId: "a", label: "Computer A" },
    { serverId: "b", label: "Computer B" },
    { serverId: "empty", label: "Empty computer" },
  ],
  statuses: new Map([
    ["a", "offline"],
    ["b", "online"],
    ["empty", "online"],
  ]),
  initialPending: new Set<string>(),
  push: vi.fn(),
  chooseHost: vi.fn(),
  open: vi.fn(),
  create: vi.fn(),
  noProjects: false,
  guided: false,
  compact: false,
  mobileHosts: [] as string[],
  capabilities: new Map<string, boolean>(),
  appCapabilities: new Map<string, boolean>(),
}));
vi.mock("@/features/app-development/vscode-studio/composition/index", () => ({
  useStudioComposition: () => fixture.studio,
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: fixture.push }) }));
vi.mock("@/features/navigation/product-help", () => ({
  FIRST_LOAD_WALKTHROUGH_ROUTE: "/walkthrough",
  FirstLoadWalkthroughButton: ({ onOpen }: { onOpen(): void }) => (
    <button type="button" onClick={onOpen}>
      Need a walkthrough?
    </button>
  ),
}));
vi.mock("@/screens/new-workspace-screen", () => ({ NewWorkspaceScreen: () => null }));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => false,
  useHostFeatureMap: (_serverIds: string[], feature: string) => {
    if (feature === "streamWholeDesktop") return fixture.capabilities;
    if (feature === "streamRemoteApp") return fixture.appCapabilities;
    return new Map();
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRuntimeConnectionStatuses: () => fixture.statuses,
  useHostRuntimeConnectionWarnings: (serverIds: string[]) =>
    new Set(
      serverIds.filter(
        (serverId) =>
          !fixture.initialPending.has(serverId) &&
          ["offline", "error"].includes(fixture.statuses.get(serverId) ?? ""),
      ),
    ),
  getHostRuntimeStore: () => ({
    subscribe: () => () => {},
    getSnapshot: (serverId: string) => fixture.statuses.get(serverId),
  }),
  isHostRuntimeConnected: (snapshot: string) => snapshot === "online",
}));
vi.mock("@/types/host-connection", () => ({
  hostDisplayName: (host: { label: string }) => host.label,
}));
vi.mock("@/components/hosts/host-picker", () => ({ ALL_HOSTS_OPTION_ID: "all" }));
vi.mock("@/hooks/use-open-add-project", () => ({ useOpenAddProject: () => fixture.create }));
vi.mock("@/hooks/use-import-session", () => ({
  useImportSession: () => ({ open: vi.fn(), sheet: null }),
}));
vi.mock("@/hosts/host-chooser", () => ({ useHostChooser: () => fixture.chooseHost }));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useLocalDaemonServerId: () => "a" }));
vi.mock("@/devices", () => ({
  PairDeviceModal: ({ onClose }: { onClose(): void }) => {
    fixture.closePair = onClose;
    return null;
  },
}));
vi.mock("@/features/navigation/product-navigation", () => ({
  MobileHostCard: () => null,
  MobileHostPickerSheet: () => null,
}));
vi.mock("@/components/community-links", () => ({ CommunityLinks: () => null }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("@/stores/mobile-host-selection-store", () => ({
  useMobileHostSelection: () => fixture.mobileHosts,
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  navigateToLastWorkspace: vi.fn(),
  navigateToWorkspace: fixture.open,
}));
vi.mock("@/stores/panel-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/panel-store")>()),
  usePanelStore: () => vi.fn(),
}));
vi.mock("@/features/navigation/start-screen", () => ({
  StartTiles: () => null,
  useHasNoProjects: () => fixture.noProjects,
}));
vi.mock("./library-content", () => ({
  LibraryContent: (props: LibraryContentProps) => {
    fixture.props = props;
    return props.firstLoadHelp ?? null;
  },
}));
vi.mock("./library-connection-notice", () => ({ LibraryConnectionNotices: () => null }));
vi.mock("./library-project-menu", () => ({ LibraryProjectMenu: () => null }));
vi.mock("./no-computer-actions", () => ({ LibraryNoComputerActions: () => null }));
vi.mock("@/hooks/use-sidebar-workspaces-list", () => {
  const projects = [
    {
      viewKey: "shared",
      projectName: "Shared project",
      projectKind: "git" as const,
      iconWorkingDir: "/b",
      hosts: ["b", "a"].map((serverId) => ({
        serverId,
        projectId: serverId,
        iconWorkingDir: `/${serverId}`,
        worktreeSupport: "supported" as const,
      })),
      workspaces: [],
    },
  ];
  const result = {
    projects,
    workspacePlacements: [],
    get isLoading() {
      return fixture.loading;
    },
    refreshAll: vi.fn(),
  };
  return {
    useSidebarWorkspacesList: ({ hostFilters }: { hostFilters: readonly string[] }) => {
      fixture.hostFilters = hostFilters;
      return result;
    },
  };
});
vi.mock("@/hooks/use-sidebar-workspace-entries", () => {
  const entries = new Map();
  return { useSidebarWorkspaceEntries: () => entries };
});
vi.mock("@/stores/session-store", () => {
  const state = { sessions: {} };
  // The draft store's attachment clean-up reads the store outside React.
  return {
    useSessionStore: Object.assign(
      (selector: (value: typeof state) => unknown) => selector(state),
      { getState: () => state },
    ),
  };
});
vi.mock("@/stores/sidebar-order-store", () => {
  const state = { pinnedProjectKeys: [] };
  return { useSidebarOrderStore: (selector: (value: typeof state) => unknown) => selector(state) };
});
vi.mock("@/projects/icons", () => {
  const icons = new Map();
  return { useProjectIcons: () => icons };
});

import { LibraryScreen } from "./library-screen";

afterEach(() => {
  fixture.loading = false;
  fixture.initialPending.clear();
  fixture.studio = null;
  fixture.guided = false;
  fixture.compact = false;
  fixture.mobileHosts = [];
  fixture.appCapabilities = new Map();
  fixture.capabilities = new Map();
  cleanup();
  vi.clearAllMocks();
});

test.each([false, true])(
  "Pair device stays available and keeps the search (Simplified=%s)",
  (guided) => {
    fixture.guided = guided;
    render(<LibraryScreen />);
    act(() => fixture.props!.onQueryChange("keep this search"));
    act(() => fixture.props!.onPairDevice!());
    act(() => fixture.closePair());
    expect(fixture.props!.query).toBe("keep this search");
    expect(fixture.push).not.toHaveBeenCalled();
    expect(fixture.open).not.toHaveBeenCalled();
  },
);

test.each([
  { guided: false, compact: false },
  { guided: true, compact: false },
  { guided: false, compact: true },
  { guided: true, compact: true },
])(
  "Connect AI opens AI & agents Connections (Simplified=$guided, compact=$compact)",
  ({ guided, compact }) => {
    fixture.guided = guided;
    fixture.compact = compact;
    fixture.mobileHosts = ["b"];
    render(<LibraryScreen />);
    act(() => fixture.props!.onSelectHost!("b"));
    act(() => fixture.props!.onQueryChange("retained search"));
    act(() => fixture.props!.onSetupProviders());
    expect(fixture.push).toHaveBeenCalledExactlyOnceWith("/settings/hosts/b/ai");
    expect(fixture.chooseHost).not.toHaveBeenCalled();
    expect(fixture.props!.query).toBe("retained search");
  },
);

test("Connect AI without a selected computer retains the computer chooser", () => {
  render(<LibraryScreen />);
  act(() => fixture.props!.onSetupProviders());
  expect(fixture.push).not.toHaveBeenCalled();
  expect(fixture.chooseHost).toHaveBeenCalledOnce();
  act(() => fixture.chooseHost.mock.calls[0][0].onChooseHost("b"));
  expect(fixture.push).toHaveBeenCalledExactlyOnceWith("/settings/hosts/b/ai");
});

test("initial connection failures do not enter the Library attention count before grace expires", () => {
  fixture.initialPending.add("a");
  const view = render(<LibraryScreen />);
  act(() => fixture.props!.onSelectHost!("a"));
  expect(fixture.props!.connectedHostCount).toBe(0);
  expect(fixture.props!.attentionHostCount).toBe(0);
  act(() => fixture.props!.onQueryChange("keep this draft"));
  fixture.initialPending.delete("a");
  view.rerender(<LibraryScreen />);
  expect(fixture.props!.attentionHostCount).toBe(1);
  expect(fixture.props!.query).toBe("keep this draft");
});

test("Library Connect invokes the Studio native chooser without replacing the selected view", () => {
  const connect = vi.fn();
  fixture.studio = { connect };
  render(<LibraryScreen />);
  act(() => fixture.props!.onQueryChange("retained search"));
  act(() => fixture.props!.onAddComputer());
  expect(connect).toHaveBeenCalledTimes(1);
  expect(fixture.push).not.toHaveBeenCalled();
  expect(fixture.props!.query).toBe("retained search");
});

test("ordinary Library Connect keeps the existing Settings route", () => {
  render(<LibraryScreen />);
  act(() => fixture.props!.onAddComputer());
  expect(fixture.push).toHaveBeenCalledWith(
    expect.stringMatching(/^\/settings\/general\?addHost=/u),
  );
});

test("computer selection scopes data, connection counts, details and creation while retaining search", () => {
  render(<LibraryScreen />);
  expect(fixture.props!.projects[0]!.hosts).toHaveLength(2);
  act(() => fixture.props!.onSelectHost!("a"));
  expect(fixture.props!.projects[0]!.hosts.map((host) => host.serverId)).toEqual(["a"]);
  expect(fixture.hostFilters).toEqual(["a"]);
  expect(fixture.props!.connectedHostCount).toBe(0);
  expect(fixture.props!.attentionHostCount).toBe(1);
  act(() => fixture.props!.onOpenProjectDetails(fixture.props!.projects[0]!));
  expect(fixture.push).toHaveBeenLastCalledWith("/settings/hosts/a/projects/a");
  act(() => fixture.props!.onCreateProject());
  expect(fixture.create).toHaveBeenLastCalledWith("a");
  act(() => fixture.props!.onQueryChange("saved query"));
  act(() => fixture.props!.onSelectHost!("empty"));
  expect(fixture.props!.totalProjectCount).toBe(0);
  expect(fixture.props!.query).toBe("saved query");
  act(() => fixture.props!.onSelectHost!("all"));

  expect(fixture.hostFilters).toEqual([]);
  expect(fixture.props!.totalProjectCount).toBe(1);
  expect(fixture.props!.connectedHostCount).toBe(2);
});

test("hands the start tiles to the Library only while there are no projects", () => {
  const view = render(<LibraryScreen />);
  expect(fixture.props!.startTiles).toBeUndefined();
  fixture.noProjects = true;
  view.rerender(<LibraryScreen />);
  expect(fixture.props!.startTiles).toBeTruthy();
  fixture.noProjects = false;
});
