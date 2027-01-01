/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ViewerRoute from "@/app/viewer";
const state = vi.hoisted(() => ({
  hosts: [] as object[],
  loaded: true,
  params: {} as Record<string, string>,
  desktop: false,
  platform: "android",
  viewerHomeProps: {} as Record<string, unknown>,
  receivedProps: {} as Record<string, unknown>,
  replace: vi.fn(),
  push: vi.fn(),
  exitConfirmation: vi.fn(),
}));
// The route composes only this public hook. Its native listener/disposal behavior
// is verified separately by android-library-exit.test.tsx.
vi.mock("@/features/navigation/product-navigation", () => ({
  useAndroidLibraryExitConfirmation: state.exitConfirmation,
}));
vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native")>();
  return {
    ...actual,
    Platform: {
      ...actual.Platform,
      get OS() {
        return state.platform;
      },
      select: (choices: Record<string, unknown>) =>
        choices.android ?? choices.native ?? choices.default,
    },
  };
});
vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div>Redirect {href}</div>,
  useRouter: () => ({ replace: state.replace, push: state.push }),
  useLocalSearchParams: () => state.params,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => state.hosts,
  useHostRegistryLoaded: () => state.loaded,
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => ({}),
  ViewerHome: (props: Record<string, unknown>) => {
    state.viewerHomeProps = props;
    return <div>Viewer apps</div>;
  },
  ReceivedAppsScreen: (props: Record<string, unknown>) => {
    state.receivedProps = props;
    return <div>Shared apps</div>;
  },
  ViewerDesktopSection: () => <div>Granted desktops</div>,
}));
// The Shared page's own list and sent links have their own tests; this one is about the route.
vi.mock("@/features/mobile-viewer/client-preview/shared-inventory", () => ({
  SharedInventory: () => null,
}));
vi.mock("@/features/mobile-viewer/client-preview/shared-outgoing", () => ({
  SharedOutgoing: () => null,
}));
vi.mock("@/desktop/host", () => ({
  isElectronRuntime: () => false,
  getInstalledDesktopAppVersion: () => null,
  getDesktopHost: () =>
    state.desktop
      ? { clientPreview: { desktopEligibility: () => Promise.resolve({ enabled: true }) } }
      : null,
}));
vi.mock("@/features/remote-desktop/remote-app/viewer", () => ({
  RemoteAppViewer: (props: { serverId: string; sourceId: string }) => (
    <div>
      Remote app {props.serverId} {props.sourceId}
    </div>
  ),
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  state.hosts = [];
  state.loaded = true;
  state.params = {};
  state.desktop = false;
  state.platform = "android";
  state.viewerHomeProps = {};
  state.receivedProps = {};
  vi.clearAllMocks();
});
afterEach(cleanup);
it("renders app-only mode when no owner or developer host is saved", () => {
  expect(render(<ViewerRoute />).getByText("Viewer apps")).toBeTruthy();
});
it("keeps the explicit app-only route available with a saved developer or owner host", () => {
  state.hosts = [{ serverId: "host" }];
  expect(render(<ViewerRoute />).getByText("Viewer apps")).toBeTruthy();
});
it("waits for saved host permissions to load before choosing a mode", () => {
  state.loaded = false;
  expect(render(<ViewerRoute />).container.textContent).toBe("");
});
it("renders the full-screen remote-app viewer when the route carries a target", () => {
  state.params = { serverId: "srv-host", sourceId: "unity-my-game", title: "My Game" };
  expect(render(<ViewerRoute />).getByText(/Remote app srv-host unity-my-game/)).toBeTruthy();
});
it("falls back to the app-only viewer for malformed remote-app params", () => {
  state.params = { serverId: "srv-host" };
  expect(render(<ViewerRoute />).getByText("Viewer apps")).toBeTruthy();
});
it("leaves grant discovery to the received-app feature without exposing a route desktop panel", () => {
  state.desktop = true;
  state.platform = "web";
  const view = render(<ViewerRoute />);
  expect(view.queryByText("Granted desktops")).toBeNull();
  expect(view.getByText("Shared apps")).toBeTruthy();
});

it("passes the open param to the native app-only home", () => {
  state.params = { open: "app-42" };
  expect(render(<ViewerRoute />).getByText("Viewer apps")).toBeTruthy();
  expect(state.viewerHomeProps.initialConnectionId).toBe("app-42");
});

it("passes the open param to the received-app screen on web", () => {
  state.params = { open: "app-42" };
  state.platform = "web";
  expect(render(<ViewerRoute />).getByText("Shared apps")).toBeTruthy();
  expect(state.receivedProps.initialConnectionId).toBe("app-42");
});

it("omits the open request entirely when the route carries no open param", () => {
  render(<ViewerRoute />);
  expect("initialConnectionId" in state.viewerHomeProps).toBe(false);
});

it("offers a Projects back control on a device that also develops projects", () => {
  state.hosts = [{ serverId: "host" }];
  render(<ViewerRoute />);
  expect(typeof state.viewerHomeProps.onBackToProjects).toBe("function");
});

it("offers no Projects back control on a viewer-only device", () => {
  render(<ViewerRoute />);
  expect("onBackToProjects" in state.viewerHomeProps).toBe(false);
});

it("keeps viewer-only web free of workspace and host controls and wires invitations", () => {
  state.platform = "web";
  const view = render(<ViewerRoute />);
  expect(view.queryByTestId("viewer-header")).toBeNull();
  expect(view.queryByRole("button", { name: "Back to workspace" })).toBeNull();
  expect(view.queryByRole("button", { name: "Add Host" })).toBeNull();
  expect(state.receivedProps.onBackToProjects).toBeUndefined();
  expect(state.receivedProps.onAddComputer).toBeUndefined();
  expect(state.receivedProps.onManage).toBeTypeOf("function");
  (state.receivedProps.onManage as () => void)();
  expect(state.replace).toHaveBeenCalledWith("/welcome?manage=1");
  expect(state.push).not.toHaveBeenCalled();
});

it("offers Projects and Add computer only for a mixed web device", () => {
  state.platform = "web";
  state.hosts = [{ serverId: "host" }];
  render(<ViewerRoute />);
  expect(state.receivedProps.onBackToProjects).toBeTypeOf("function");
  expect(state.receivedProps.onAddComputer).toBeTypeOf("function");
  (state.receivedProps.onAddComputer as () => void)();
  expect(state.push).toHaveBeenCalledWith("/settings/general?addHost=viewer");
});

it("preserves native invitation management's restricted destination", () => {
  render(<ViewerRoute />);
  (state.viewerHomeProps.onManage as () => void)();
  expect(state.replace).toHaveBeenCalledWith("/welcome?manage=1");
});
