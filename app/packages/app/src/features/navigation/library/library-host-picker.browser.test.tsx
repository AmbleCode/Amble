import { createElement, type ComponentType, type ElementType } from "react";
import { cleanup, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { useMobileHostPickerStore } from "@/features/navigation/product-navigation/mobile-host-picker-store";
import type { LibraryContentProps } from "./library-content";

// The phone Library shows a computer card that opens a checkbox sheet. The card only sets
// `open` in the picker store, so the sheet has to be mounted by the screen that shows the
// card; before it was, tapping the card did nothing on a phone.
const fixture = vi.hoisted(() => ({
  selected: ["mac"] as string[],
  hosts: [
    { serverId: "mac", label: "MacBook Air", connections: [], preferredConnectionId: null },
    { serverId: "pc", label: "Studio computer", connections: [], preferredConnectionId: null },
  ],
  toggle: vi.fn(),
  push: vi.fn(),
}));

vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  isWeb: true,
  isNative: false,
  getIsElectron: () => false,
  getIsElectronMac: () => false,
}));
// Every export is named, so a module in the graph can import any of them from the stub.
vi.mock("@/features/pairing/pair-device", () => ({
  PairDeviceAccessSection: () => null,
  PairedDevicesPage: () => null,
  ConnectionSettingsPanel: () => null,
  useCanAddDevice: vi.fn(),
  usePairDeviceAccessAvailable: vi.fn(),
  ShareAppButton: () => null,
  ShareAppDropdownItem: () => null,
  useShareAppSheet: vi.fn(),
  OwnPhonePairing: () => null,
  JoinHostPairing: () => null,
  NearbyHostRow: () => null,
  ConnectionMethods: () => null,
  nearbyHosts: vi.fn(),
  stopNearbyDiscovery: vi.fn(),
  subscribeNearbyHosts: vi.fn(),
  fetchOwnerInvitationForCode: vi.fn(),
  normalizePairingCode: vi.fn(),
  pairingFailure: vi.fn(),
  pairDirectHost: vi.fn(),
  requestDirectPairing: vi.fn(),
  prepareOwnerLanInvitation: vi.fn(),
  OwnerPinScanner: () => null,
  DirectPairingDialog: () => null,
  BrowserAccountComputers: () => null,
  RemoteAppAccessSection: () => null,
  RemotePairDeviceAccessSection: () => null,
  requestAddDevice: vi.fn(),
  discoverNearbyHosts: vi.fn(async () => []),
}));
vi.mock("@/features/navigation/product-navigation/preview-teardown", () => ({
  closePreviewsForDeselectedHosts: vi.fn(),
}));
vi.mock("@/features/app-development/vscode-studio/composition/index", () => ({
  useStudioComposition: () => null,
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: fixture.push }) }));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => false,
  useHostFeatureMap: () => new Map(),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => fixture.hosts,
  useHostRuntimeSnapshot: () => ({ connectionStatus: "online" }),
  useHostRuntimeConnectionStatuses: () => new Map(),
  useHostRuntimeConnectionWarnings: () => new Set(),
  getHostRuntimeStore: () => ({
    acquireDirectoryDemand: () => () => {},
    refreshConnection: vi.fn(),
    getSnapshot: () => ({ connectionStatus: "online" }),
  }),
}));
vi.mock("@/stores/mobile-host-selection-store", () => ({
  useMobileHostSelection: Object.assign(
    (select: (state: { serverIds: string[]; toggle: typeof fixture.toggle }) => unknown) =>
      select({ serverIds: fixture.selected, toggle: fixture.toggle }),
    { getState: () => ({ serverIds: fixture.selected }) },
  ),
}));
vi.mock("@/screens/new-workspace-screen", () => ({ NewWorkspaceScreen: () => null }));
vi.mock("@/hooks/use-open-add-project", () => ({ useOpenAddProject: () => vi.fn() }));
vi.mock("@/hosts/host-chooser", () => ({ useHostChooser: () => vi.fn() }));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-is-local-daemon")>()),
  useLocalDaemonServerId: () => "mac",
}));
vi.mock("@/devices", () => ({ PairDeviceModal: () => null }));
vi.mock("@/components/community-links", () => ({ CommunityLinks: () => null }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => true,
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  registerBeforeNavigateToWorkspaceListener: () => () => {},
  hydrateLastWorkspaceSelection: async () => {},
  getLastWorkspaceSelection: () => null,
  getIsLastWorkspaceSelectionHydrated: () => true,
  navigateToWorkspace: vi.fn(),
  navigateToFailoverWorkspace: vi.fn(),
  markCloudFallbackHost: vi.fn(),
  clearCloudFallbackHost: vi.fn(),
  navigateToLastWorkspace: () => false,
  useActiveWorkspaceSelection: () => null,
  useActiveWorkspaceRef: () => null,
  useLastWorkspaceSelection: () => null,
  useIsLastWorkspaceSelectionHydrated: () => true,
}));
vi.mock("@/stores/panel-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/panel-store")>()),
  usePanelStore: () => vi.fn(),
}));
vi.mock("./library-content", () => ({
  LibraryContent: (props: LibraryContentProps) => props.hostCard ?? null,
}));
vi.mock("./library-connection-notice", () => ({ LibraryConnectionNotices: () => null }));
vi.mock("./library-project-menu", () => ({ LibraryProjectMenu: () => null }));
vi.mock("./no-computer-actions", () => ({ LibraryNoComputerActions: () => null }));
vi.mock("./use-library-data", () => ({
  useLibraryData: () => ({
    allProjects: [],
    hostNamesByServerId: new Map(),
    iconDataByViewKey: new Map(),
    isLoading: false,
    hasHosts: true,
    refreshAll: vi.fn(),
  }),
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  const runtime = () => ({
    breakpoint: "xs",
    screen: { width: window.innerWidth, height: window.innerHeight },
    insets: { top: 0, bottom: 0, left: 0, right: 0 },
  });
  return {
    StyleSheet: {
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: Theme, runtime: unknown) => Record<string, unknown>),
      ) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(darkTheme, runtime())[key] })
          : styles,
      absoluteFillObject: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
    },
    useUnistyles: () => ({ theme: darkTheme, rt: runtime() }),
    withUnistyles: (
      Component: ComponentType<Record<string, unknown>>,
      mapping?: (theme: Theme) => object,
    ) =>
      function Themed({ uniProps, ...props }: Record<string, unknown>) {
        return createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...(typeof uniProps === "function" ? uniProps(darkTheme) : {}),
        });
      },
  };
});
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const names = {
    Check: "check",
    ChevronDown: "chevron-down",
    Monitor: "monitor",
    Plus: "plus",
    RefreshCw: "refresh-cw",
    Settings: "settings",
    X: "x",
    ArrowLeft: "arrow-left",
    Search: "search",
  };
  const icons = await Promise.all(
    Object.entries(names).map(async ([name, path]) => {
      const icon = await vi.importActual<{ default: ElementType }>(
        `lucide-react-native/icons/${path}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...original, ...Object.fromEntries(icons) };
});
vi.mock("react-native-svg", async () => ({
  ...(await import("../../../../test-stubs/react-native-svg-elements")),
  default: (props: Record<string, unknown>) => createElement("svg", props),
  Svg: (props: Record<string, unknown>) => createElement("svg", props),
  Path: (props: Record<string, unknown>) => createElement("path", props),
  Rect: (props: Record<string, unknown>) => createElement("rect", props),
  Line: (props: Record<string, unknown>) => createElement("line", props),
  Polyline: (props: Record<string, unknown>) => createElement("polyline", props),
  Circle: (props: Record<string, unknown>) => createElement("circle", props),
}));

import { LibraryScreen } from "./library-screen";

beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.toggle.mockClear();
  fixture.push.mockClear();
  useMobileHostPickerStore.setState({ open: false });
  document.body.style.margin = "0";
});
afterEach(() => {
  cleanup();
  useMobileHostPickerStore.setState({ open: false });
});

test("tapping the phone Library computer card opens a sheet that selects a computer", async () => {
  await page.viewport(390, 850);
  const view = render(<LibraryScreen />);
  expect(view.queryByTestId("mobile-host-picker")).toBeNull();
  await page.getByTestId("sidebar-hosts-trigger").click();
  await waitFor(() => expect(view.getByTestId("mobile-host-picker")).toBeTruthy());
  await page.getByTestId("mobile-host-option-pc").click();
  expect(fixture.toggle).toHaveBeenCalledWith("pc");
  await page.getByTestId("mobile-host-settings-pc").click();
  expect(fixture.push).toHaveBeenCalledWith("/settings/hosts/pc");
});
