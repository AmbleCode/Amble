import { act, createElement, type ElementType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DesktopSurfaceEntry } from "./local-entry";
import { setRemoteDesktopHandoff } from "./handoff";
import type { AutoOpenTarget } from "./use-auto-open";
import type { LocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";

const fixture = vi.hoisted(() => ({
  supported: true,
  identity: { status: "resolved", serverId: "host-1" } as LocalDaemonServerIdState,
  projectApps: vi.fn(),
  appViewer: vi.fn(),
  hostPlatform: "macos",
  hostName: "WORKSTN-7K2Q9D4 · Design and development workstation",
  client: {
    getDesktopStatus: vi.fn(),
    listStreamApps: vi.fn(),
    createVirtualDesktop: vi.fn(),
    removeVirtualDesktop: vi.fn(),
  },
  push: vi.fn(),
  back: vi.fn(),
  canGoBack: false,
  viewer: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => [
    { serverId: "host-1", label: fixture.hostName, platform: fixture.hostPlatform },
    { serverId: "host-windows", label: "Windows workstation", platform: "windows" },
    { serverId: "host-linux", label: "Linux workstation", platform: "linux" },
    { serverId: "host-unknown", label: "Older computer" },
  ],
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({ activeConnection: { type: "directTcp" } }),
}));
vi.mock("@/hosts/host-chooser", () => ({ useHostChooser: () => () => undefined }));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: (_serverId: string, feature: string) =>
    feature === "streamWholeDesktop" || fixture.supported,
}));
vi.mock("expo-router", () => ({
  router: { push: fixture.push },
  useRouter: () => ({
    push: fixture.push,
    canGoBack: () => fixture.canGoBack,
    back: fixture.back,
    replace: fixture.push,
  }),
}));
// Ordinary local entry used to replace the source chooser with this project list.
vi.mock("@/features/app-development/app-preview/local-targeted", () => ({
  LocalAppChooser: () => {
    fixture.projectApps();
    return <div>Desktop test · Mobile test · Start app</div>;
  },
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  getIsElectron: () => true,
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLocalDaemonServerIdState: () => fixture.identity,
  useLocalDaemonServerId: () =>
    fixture.identity.status === "resolved" ? fixture.identity.serverId : null,
  useIsLocalDaemon: (serverId: string) =>
    fixture.identity.status === "resolved" && fixture.identity.serverId === serverId,
}));
vi.mock("@/features/remote-desktop/remote-app/viewer", () => ({
  RemoteAppViewer: (props: unknown) => {
    fixture.appViewer(props);
    return null;
  },
}));
vi.mock("./viewer", () => ({
  DesktopViewer: (props: unknown) => {
    fixture.viewer(props);
    return null;
  },
}));
vi.mock("./settings", () => ({
  DesktopSettings: () => <div data-testid="desktop-settings">Desktop settings controls</div>,
}));
// Appearance evidence must draw the shipped icons, not the global null stubs.
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const load = (name: string) =>
    vi.importActual<{ default: ElementType }>(`lucide-react-native/icons/${name}`);
  const [app, folder, terminal, monitor, refresh] = await Promise.all([
    load("app-window"),
    load("folder-open"),
    load("square-terminal"),
    load("monitor"),
    load("refresh-cw"),
  ]);
  return {
    ...original,
    AppWindow: app.default,
    FolderOpen: folder.default,
    SquareTerminal: terminal.default,
    Monitor: monitor.default,
    RefreshCw: refresh.default,
  };
});
vi.mock("react-native-svg", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-svg")>()),
  default: (props: Record<string, unknown>) => createElement("svg", props),
  // Project the real Lucide geometry onto browser SVG primitives in this fixture.
  Svg: (props: Record<string, unknown>) => createElement("svg", props),
  Path: (props: Record<string, unknown>) => createElement("path", props),
  Rect: (props: Record<string, unknown>) => createElement("rect", props),
  Line: (props: Record<string, unknown>) => createElement("line", props),
  Circle: (props: Record<string, unknown>) => createElement("circle", props),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  const original =
    await vi.importActual<typeof import("react-native-unistyles")>("react-native-unistyles");
  return {
    ...original,
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    withUnistyles:
      (component: ElementType, map?: (theme: typeof darkTheme) => object) =>
      (props: Record<string, unknown>) =>
        createElement(component, {
          ...map?.(darkTheme),
          ...(typeof props.uniProps === "function" ? props.uniProps(darkTheme) : {}),
          ...props,
        }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;
const panelInstanceId = "desktop-entry-test";
const screens = [
  { id: "screen-1", label: "Main display", width: 1920, height: 1080 },
  { id: "screen-2", label: "Second display", width: 1280, height: 720 },
];
const savedApp = { sourceId: "notes", title: "Saved Notes", kind: "file", controlAvailable: true };

beforeEach(() => {
  vi.clearAllMocks();
  fixture.canGoBack = false;
  fixture.identity = { status: "resolved", serverId: "host-1" };
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: { available: true, protocol: "native", screens },
  });
  fixture.client.listStreamApps.mockResolvedValue({ sources: [savedApp] });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  vi.restoreAllMocks();
  container?.remove();
  root = undefined;
  setRemoteDesktopHandoff("host-1", panelInstanceId, null);
});
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const withQueries = (node: ReactNode) => (
  <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
);
async function render(props: { serverId?: string; autoOpen?: AutoOpenTarget } = {}) {
  if (!root) {
    document.body.style.margin = "0";
    container = document.createElement("div");
    container.style.cssText = "height:100vh;display:flex;flex-direction:column";
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () =>
    root!.render(
      withQueries(
        <DesktopSurfaceEntry
          serverId={props.serverId ?? "host-1"}
          autoOpen={props.autoOpen}
          panelInstanceId={panelInstanceId}
          embedded
        />,
      ),
    ),
  );
}

for (const width of [390, 1280]) {
  test(`local Remote Desktop shows screens and saved apps directly at ${width}px`, async () => {
    await page.viewport(width, 800);
    const errors = vi.spyOn(console, "error");
    await render();
    await expect.element(page.getByText("Quick Access apps", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Saved Notes", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Main display", { exact: false })).toBeVisible();
    expect(
      errors.mock.calls.filter(
        ([message]) => typeof message === "string" && message.startsWith("Unexpected text node:"),
      ),
    ).toEqual([]);
    expect(fixture.projectApps).not.toHaveBeenCalled();
    expect(container!.textContent).not.toContain("Start app");
    expect(container!.textContent).not.toContain("Show desktop and saved apps");
    expect(fixture.viewer).not.toHaveBeenCalled();
    expect(fixture.appViewer).not.toHaveBeenCalled();
    expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/desktop-entry-sources-${width}.png`,
    });
    await page.getByRole("button", { name: "Open Saved Notes" }).click();
    expect(fixture.appViewer).toHaveBeenCalledWith(
      expect.objectContaining({
        serverId: "host-1",
        sourceId: "notes",
        grant: "control",
      }),
    );
    expect(fixture.viewer).not.toHaveBeenCalled();
  });
}

test.each([
  [390, false],
  [1280, true],
] as const)(
  "standalone desktop keeps one working Back action at %spx",
  async (width, canGoBack) => {
    fixture.canGoBack = canGoBack;
    await page.viewport(width, 800);
    await render();
    await act(async () => root!.render(withQueries(<DesktopSurfaceEntry serverId="host-1" />)));
    await expect.element(page.getByText("Saved Notes", { exact: true })).toBeVisible();
    const back = page.getByRole("button", { name: "Back", exact: true });
    await expect.element(back).toBeVisible();
    expect(page.getByRole("button", { name: /Back/ }).all()).toHaveLength(1);
    expect(container!.textContent).not.toContain("Back to Remote Desktop");
    await page.screenshot({
      path: `../../../../.vitest-screenshots/desktop-single-back-${width}.png`,
    });
    await back.click();
    if (canGoBack) {
      expect(fixture.back).toHaveBeenCalledOnce();
      expect(fixture.push).not.toHaveBeenCalled();
    } else {
      expect(fixture.push).toHaveBeenCalledWith("/open-project");
      expect(fixture.back).not.toHaveBeenCalled();
    }
  },
);

test.each([
  { status: "loading" },
  { status: "error" },
  { status: "resolved", serverId: null },
] as const)(
  "local identity %o does not block the source chooser or start a stream",
  async (identity) => {
    fixture.identity = identity;
    await render();
    await expect.element(page.getByText("Saved Notes", { exact: true })).toBeVisible();
    expect(fixture.viewer).not.toHaveBeenCalled();
    expect(fixture.appViewer).not.toHaveBeenCalled();
    expect(fixture.projectApps).not.toHaveBeenCalled();
  },
);

test("a missing host offers recovery without querying sources", async () => {
  await render({ serverId: " " });
  await expect.element(page.getByTestId("desktop-entry-choose-host")).toBeVisible();
  expect(fixture.client.getDesktopStatus).not.toHaveBeenCalled();
  expect(fixture.client.listStreamApps).not.toHaveBeenCalled();
});

test("an empty saved-app list never falls back to project commands", async () => {
  fixture.client.listStreamApps.mockResolvedValue({ sources: [] });
  await render();
  await expect
    .element(page.getByText("No Quick Access apps are saved on this computer."))
    .toBeVisible();
  expect(fixture.projectApps).not.toHaveBeenCalled();
  expect(fixture.viewer).not.toHaveBeenCalled();
});

test("a saved app intent uses the exact source from a fresh host check", async () => {
  await render({ autoOpen: { kind: "host-app", sourceId: "notes" } });
  await expect.poll(() => fixture.appViewer.mock.calls.length).toBeGreaterThan(0);
  expect(fixture.appViewer).toHaveBeenCalledWith(expect.objectContaining({ sourceId: "notes" }));
  expect(fixture.client.listStreamApps).toHaveBeenCalled();
  expect(fixture.viewer).not.toHaveBeenCalled();
});

test("a removed saved app stays closed without substituting another app", async () => {
  await render({ autoOpen: { kind: "host-app", sourceId: "removed-app" } });
  await expect
    .element(
      page.getByText(
        "The saved Quick Access app is unavailable or no longer shared. Choose another App destination.",
      ),
    )
    .toBeVisible();
  expect(fixture.appViewer).not.toHaveBeenCalled();
  expect(fixture.projectApps).not.toHaveBeenCalled();
});

test("a moved desktop tab reopens its selected screen after a fresh host check", async () => {
  setRemoteDesktopHandoff("host-1", panelInstanceId, { kind: "desktop", screenId: "screen-2" });
  await render();
  await expect.poll(() => fixture.viewer.mock.calls.at(-1)?.[0]?.source?.id).toBe("screen-2");
  expect(fixture.client.getDesktopStatus).toHaveBeenCalled();
});

test("a moved saved gateway checks host status before reopening", async () => {
  setRemoteDesktopHandoff("host-1", panelInstanceId, { kind: "legacy" });
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: { available: true, protocol: "rdp", grant: "desktop-control" },
  });
  await render();
  await expect.poll(() => fixture.viewer.mock.calls.length).toBeGreaterThan(0);
  expect(fixture.viewer.mock.calls.at(-1)?.[0]?.source).toBeNull();
  expect(fixture.client.getDesktopStatus).toHaveBeenCalled();
});

test("a moved saved gateway stays closed when the host no longer offers it", async () => {
  setRemoteDesktopHandoff("host-1", panelInstanceId, { kind: "legacy" });
  await render();
  await expect
    .element(page.getByText("The saved desktop gateway is unavailable", { exact: false }))
    .toBeVisible();
  expect(fixture.viewer).not.toHaveBeenCalled();
});
