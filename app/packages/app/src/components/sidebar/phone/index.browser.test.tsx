import AsyncStorage from "@react-native-async-storage/async-storage";
import { PortalProvider } from "@gorhom/portal";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { I18nextProvider } from "react-i18next";
import { Dimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { LeftSidebar } from "@/components/left-sidebar";
import { AddHostProvider } from "@/hosts/add-host";
import { SidebarCalloutProvider } from "@/contexts/sidebar-callout-context";
import { SidebarModelProvider } from "@/components/sidebar/workspaces";
import { CoreActionsProvider } from "@/core-actions";
import { ToastProvider } from "@/contexts/toast-context";
import { i18n } from "@/i18n/i18next";
import { MobilePanelsProvider } from "@/mobile-panels/provider";
import { pluginRegistry } from "@/plugins/registry";
import { defaultSidebarViewSelectionStore } from "@/plugins/sidebar-view/selection";
import { getHostRuntimeStore, type HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { defaultHostAppearance } from "@/hosts/appearance";
import {
  createPointerCapabilitiesSource,
  PointerCapabilitiesProvider,
  type PointerCapabilitiesSource,
} from "@/hooks/pointer-capabilities";
import type { HostProfile } from "@/types/host-connection";
import { ShellLayoutProvider } from "@/shell-layout/provider";
import { RegionSlot } from "@/shell-layout/region-slot";
import { useShellLayout } from "@/shell-layout/provider";
import type { ShellIntent } from "@/shell-layout/types";
import { ViewportProvider } from "@/shell-layout/viewport-provider";
import { usePanelStore } from "@/stores/panel-store";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { seedSessionWorkspaces } from "@/test/seed-session";
import { useUsageSummaryLines } from "@/usage/summary-lines";
import { WindowChromeProvider } from "@/utils/desktop-window";

// The sidebar renders without a navigator; the saved shared apps list only asks to reload on focus.
vi.mock("expo-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useFocusEffect: () => undefined,
}));

class FakeMediaQueryList {
  private readonly listeners = new Set<() => void>();

  constructor(
    readonly media: string,
    public matches: boolean,
  ) {}

  addEventListener(_type: "change", listener: () => void) {
    this.listeners.add(listener);
  }

  removeEventListener(_type: "change", listener: () => void) {
    this.listeners.delete(listener);
  }

  setMatches(matches: boolean) {
    this.matches = matches;
    for (const listener of this.listeners) listener();
  }
}

function createControllablePointerSource() {
  const fine = new FakeMediaQueryList("(hover: hover) and (pointer: fine)", true);
  const anyCoarse = new FakeMediaQueryList("(any-pointer: coarse)", false);
  const primaryCoarse = new FakeMediaQueryList("(pointer: coarse)", false);
  const queries = [fine, anyCoarse, primaryCoarse];
  const source = createPointerCapabilitiesSource(
    (query) => queries.find((entry) => entry.media === query) as unknown as MediaQueryList,
  );
  return {
    source,
    setPointerMode(mode: "pointer" | "touch") {
      const isTouch = mode === "touch";
      fine.setMatches(!isTouch);
      anyCoarse.setMatches(isTouch);
      primaryCoarse.setMatches(isTouch);
    },
  };
}

let pointerControl = createControllablePointerSource();

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  pointerControl = createControllablePointerSource();
});

const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const FILL = { flex: 1, width: 390, height: 844 } as const;

const COMPACT_INTENT: ShellIntent = {
  chromeEnabled: true,
  focusMode: false,
  leadingWantedDocked: false,
  trailingWantedOpen: false,
  activeOverlay: "leading",
  leadingPreferredWidth: 320,
  trailingPreferredWidth: 320,
  trailingMinWidth: 240,
  centerMinWidth: 360,
  hasTopLeftWindowControls: false,
  floatingHeaderEligible: false,
};

interface Mounted {
  root: Root;
  container: HTMLDivElement;
}

const mounted: Mounted[] = [];

const PLUGIN_HOST_ID = "phone-top-line-plugin-host";

afterEach(async () => {
  for (const entry of mounted.splice(0)) {
    act(() => entry.root.unmount());
    entry.container.remove();
  }
  await defaultSidebarViewSelectionStore.setSelection("default");
  pluginRegistry.removeHost(PLUGIN_HOST_ID);
  pluginRegistry.removeHost(USAGE_HOST_ID);
  const store = getHostRuntimeStore() as unknown as TestHostRuntimeStore;
  store.hostRegistryLoaded = false;
  store.setHostsAndSync([]);
  act(() => {
    useSessionStore.setState({ sessions: {} });
    useSidebarViewStore.setState({ hostFilters: [], projectFilters: [], groupMode: "project" });
    useSidebarCollapsedSectionsStore.setState({ collapsedWorkspaces: false });
    useUsageSummaryLines.setState({ lines: 1 });
  });
  await AsyncStorage.clear();
});

const USAGE_HOST_ID = "phone-usage-host";

interface TestHostRuntimeController {
  stop: () => Promise<void>;
  updateSnapshot: (
    patch: Partial<Omit<HostRuntimeSnapshot, "serverId" | "clientGeneration">>,
  ) => void;
}

interface TestHostRuntimeStore {
  hostRegistryLoaded: boolean;
  setHostsAndSync: (hosts: HostProfile[]) => void;
  markHostRegistryLoaded: () => void;
  controllers: Map<string, TestHostRuntimeController>;
}

function AppProviders({
  queryClient,
  pointerSource,
  children,
}: {
  queryClient: QueryClient;
  pointerSource: PointerCapabilitiesSource;
  children: ReactNode;
}) {
  return (
    <PointerCapabilitiesProvider value={pointerSource}>
      <GestureHandlerRootView style={FILL}>
        <SafeAreaInsetsContext.Provider value={ZERO_INSETS}>
          <QueryClientProvider client={queryClient}>
            <I18nextProvider i18n={i18n}>
              <CoreActionsProvider>
                <ToastProvider>{children}</ToastProvider>
              </CoreActionsProvider>
            </I18nextProvider>
          </QueryClientProvider>
        </SafeAreaInsetsContext.Provider>
      </GestureHandlerRootView>
    </PointerCapabilitiesProvider>
  );
}

function LayoutProviders({ children }: { children: ReactNode }) {
  return (
    <AddHostProvider>
      <SidebarCalloutProvider>
        <PortalProvider>
          <ViewportProvider>
            <WindowChromeProvider>
              <ShellLayoutProvider intent={COMPACT_INTENT}>{children}</ShellLayoutProvider>
            </WindowChromeProvider>
          </ViewportProvider>
        </PortalProvider>
      </SidebarCalloutProvider>
    </AddHostProvider>
  );
}

function makeColdWorkspace(overrides: Partial<WorkspaceDescriptor> = {}): WorkspaceDescriptor {
  return {
    id: "ws-cold-1",
    projectId: "prj-cold",
    projectDisplayName: "Neutral Repo",
    projectRootPath: "/repo/neutral",
    workspaceDirectory: "/repo/neutral/ws-cold-1",
    projectKind: "git",
    workspaceKind: "worktree",
    name: "Neutral Workspace",
    status: "done",
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
    createdAt: null,
    lastUserMessageAt: null,
    ...overrides,
  };
}

describe("Cold-start compact sidebar loading states", () => {
  const COLD_HOST_ID = "phone-cold-host";

  function renderColdCompactSidebar(options: { initialActive: boolean }) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const container = document.createElement("div");
    container.style.cssText = "width:390px;height:844px;position:relative";
    document.body.appendChild(container);
    const root = createRegistriesRoot(container);
    let setActive!: (next: boolean) => void;

    function ColdHarness() {
      const [active, updateActive] = React.useState(options.initialActive);
      setActive = updateActive;
      const layout = useShellLayout();
      return (
        <View style={FILL}>
          <RegionSlot geometry={layout.leading} testID="leading-region-slot">
            <SidebarModelProvider active={active} keyboardNavigationActive={false}>
              <LeftSidebar active={active} />
            </SidebarModelProvider>
          </RegionSlot>
        </View>
      );
    }

    act(() => {
      root.render(
        <AppProviders queryClient={queryClient} pointerSource={pointerControl.source}>
          <LayoutProviders>
            <MobilePanelsProvider>
              <ColdHarness />
            </MobilePanelsProvider>
          </LayoutProviders>
        </AppProviders>,
      );
    });
    mounted.push({ root, container });
    return { container, setActive: (next: boolean) => act(() => setActive(next)) };
  }

  it("never flashes Add project / Import session while cold-hidden startup loads hosts and restores cached pinned rows", async () => {
    pointerControl.setPointerMode("touch");
    await page.viewport(390, 844);
    await expect.poll(() => Dimensions.get("window").width).toBe(390);
    usePanelStore.getState().showMobileAgentList();
    useSidebarViewStore.setState({ hostFilters: [], projectFilters: [], groupMode: "project" });
    useSidebarCollapsedSectionsStore.setState({
      collapsedPinned: false,
      collapsedWorkspaces: false,
    });

    const store = getHostRuntimeStore() as unknown as {
      setHostsAndSync: (hosts: HostProfile[]) => void;
      markHostRegistryLoaded: () => void;
      hostRegistryLoaded: boolean;
    };
    store.hostRegistryLoaded = false;
    store.setHostsAndSync([]);

    const { container, setActive } = renderColdCompactSidebar({ initialActive: false });

    // Before AsyncStorage resolves hosts: skeleton shows, NEVER the empty-project CTA.
    await expect
      .poll(() => container.querySelector('[data-testid="sidebar-agent-list-skeleton"]'))
      .not.toBeNull();
    expect(container.querySelector('[data-testid="sidebar-project-empty-state"]')).toBeNull();

    // Host registry loads while SQLite cache read is still pending: still skeleton, never empty CTA.
    act(() => {
      store.setHostsAndSync([
        {
          serverId: COLD_HOST_ID,
          label: "Dev Box",
          appearance: defaultHostAppearance(),
          lifecycle: {},
          connections: [],
          preferredConnectionId: null,
          createdAt: "2026-12-10T00:00:00.000Z",
          updatedAt: "2026-12-10T00:00:00.000Z",
        },
      ]);
      store.markHostRegistryLoaded();
      useSessionStore.getState().initializeSession(COLD_HOST_ID, null, 1);
    });
    expect(container.querySelector('[data-testid="sidebar-agent-list-skeleton"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="sidebar-project-empty-state"]')).toBeNull();

    // Replica cache commits pinned + project rows while drawer is STILL closed (active=false).
    act(() => {
      seedSessionWorkspaces(
        COLD_HOST_ID,
        new Map([
          [
            "ws-pin",
            makeColdWorkspace({
              id: "ws-pin",
              name: "Pinned Alpha",
              pinnedAt: "2026-12-10T09:00:00.000Z",
            }),
          ],
          ["ws-2", makeColdWorkspace({ id: "ws-2", name: "Workspace Beta" })],
        ]),
      );
      useSessionStore.getState().setHasWorkspaceDirectorySnapshot(COLD_HOST_ID, true);
      useSessionStore.getState().markCachedDirectoryRestored(COLD_HOST_ID);
    });

    // Even before active becomes true (during first swipe!), real pinned rows are already mounted.
    await expect
      .poll(() =>
        container.querySelector(`[data-testid="sidebar-workspace-row-${COLD_HOST_ID}:ws-pin"]`),
      )
      .not.toBeNull();
    expect(container.querySelector('[data-testid="sidebar-pinned-section"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="sidebar-project-empty-state"]')).toBeNull();
    expect(container.querySelector('[data-testid="sidebar-agent-list-skeleton"]')).toBeNull();

    // Opening/settling the drawer keeps rows stable with zero empty flash.
    setActive(true);
    expect(
      container.querySelector(`[data-testid="sidebar-workspace-row-${COLD_HOST_ID}:ws-pin"]`),
    ).not.toBeNull();
    expect(container.querySelector('[data-testid="sidebar-project-empty-state"]')).toBeNull();
  });

  it("holds skeleton on a cold empty cache while delayed, then shows Add project / Import session once confirmed genuinely empty", async () => {
    pointerControl.setPointerMode("touch");
    await page.viewport(390, 844);
    await expect.poll(() => Dimensions.get("window").width).toBe(390);
    usePanelStore.getState().showMobileAgentList();
    useSidebarViewStore.setState({ hostFilters: [], projectFilters: [], groupMode: "project" });

    const store = getHostRuntimeStore() as unknown as {
      setHostsAndSync: (hosts: HostProfile[]) => void;
      markHostRegistryLoaded: () => void;
      hostRegistryLoaded: boolean;
    };
    store.hostRegistryLoaded = false;
    store.setHostsAndSync([]);

    const { container } = renderColdCompactSidebar({ initialActive: true });

    act(() => {
      store.setHostsAndSync([
        {
          serverId: COLD_HOST_ID,
          label: "Fresh Host",
          appearance: defaultHostAppearance(),
          lifecycle: {},
          connections: [
            {
              id: "conn-fresh",
              type: "directTcp",
              endpoint: "127.0.0.1:65432",
              useTls: false,
            },
          ],
          preferredConnectionId: "conn-fresh",
          createdAt: "2026-12-10T00:00:00.000Z",
          updatedAt: "2026-12-10T00:00:00.000Z",
        },
      ]);
      store.markHostRegistryLoaded();
      useSessionStore.getState().initializeSession(COLD_HOST_ID, null, 1);
      // Cache miss: local read settled with no snapshot while connection is still pending.
      useSessionStore.getState().markCachedDirectoryRestored(COLD_HOST_ID);
    });

    // While live fetch is delayed: skeleton stays visible, never claims emptiness.
    await expect
      .poll(() => container.querySelector('[data-testid="sidebar-agent-list-skeleton"]'))
      .not.toBeNull();
    expect(container.querySelector('[data-testid="sidebar-project-empty-state"]')).toBeNull();

    // Live fetch settles with genuinely zero projects/workspaces: empty state renders truthfully.
    act(() => {
      useSessionStore.getState().setHasHydratedWorkspaces(COLD_HOST_ID, true);
    });

    await expect
      .poll(() => container.querySelector('[data-testid="sidebar-project-empty-state"]'))
      .not.toBeNull();
    expect(container.querySelector('[data-testid="sidebar-agent-list-skeleton"]')).toBeNull();
  });
});
