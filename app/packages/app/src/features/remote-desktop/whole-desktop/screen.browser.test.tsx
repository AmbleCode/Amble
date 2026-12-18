import { act, createElement, useEffect, type ElementType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { RemoteDesktopScreen } from "./screen";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
  type StreamDesktopAvailability,
} from "@getpaseo/protocol/whole-desktop";
import { Dimensions } from "react-native";

const fixture = vi.hoisted(() => ({
  route: "relay" as "relay" | "directTcp",
  supported: true,
  hostPlatform: "macos",
  hostName: "WORKSTN-7K2Q9D4 · Design and development workstation",
  client: {
    isConnected: true,
    getConnectionState: () => ({ status: "connected" }),
    getConnectionRoute: () => ({ type: fixture.route, endpoint: "fixture-established-route" }),
    subscribeConnectionStatus: () => () => {},
    getDesktopStatus: vi.fn(),
    listStreamApps: vi.fn(),
    createVirtualDesktop: vi.fn(),
    removeVirtualDesktop: vi.fn(),
  },
  push: vi.fn(),
  viewer: vi.fn(),
  viewerMount: vi.fn(),
  viewerDispose: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
// Host idle preferences keep their defaults; this chooser fixture has no app-root query provider.
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({ config: null }),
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
  useHostRuntimeSnapshot: () => ({
    activeConnection: { type: "directTcp" },
    client: fixture.client,
  }),
}));
vi.mock("@/projects/host-projects", () => ({
  useHostProjects: () => [
    { projectName: "Game", hosts: [{ serverId: "host-1", projectId: "game" }] },
    {
      projectName: "Tools and shared utilities for the game development project",
      hosts: [{ serverId: "host-1", projectId: "tools" }],
    },
    { projectName: "Docs", hosts: [{ serverId: "host-1", projectId: "docs" }] },
  ],
  getHostProjectId: (
    project: { hosts: Array<{ serverId: string; projectId: string }> },
    serverId: string,
  ) => project.hosts.find((host) => host.serverId === serverId)?.projectId ?? null,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: (_serverId: string, feature: string) =>
    feature === "streamWholeDesktop" || fixture.supported,
}));
vi.mock("expo-router", () => ({
  router: { push: fixture.push },
  useRouter: () => ({ push: fixture.push, canGoBack: () => false, replace: vi.fn() }),
}));
vi.mock("@/features/remote-desktop/remote-app/viewer", () => ({ RemoteAppViewer: () => null }));
vi.mock("./viewer", () => ({
  DesktopViewer: (props: unknown) => {
    useEffect(() => {
      fixture.viewerMount();
      return () => fixture.viewerDispose();
    }, []);
    fixture.viewer(props);
    return createElement("div", { "data-testid": "desktop-viewer-resource" });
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
  const [app, folder, terminal, monitor, refresh, projectFolder] = await Promise.all([
    load("app-window"),
    load("folder-open"),
    load("square-terminal"),
    load("monitor"),
    load("refresh-cw"),
    load("folder"),
  ]);
  return {
    ...original,
    AppWindow: app.default,
    FolderOpen: folder.default,
    SquareTerminal: terminal.default,
    Monitor: monitor.default,
    RefreshCw: refresh.default,
    Folder: projectFolder.default,
  };
});
vi.mock("react-native-svg", async () => ({
  ...(await import("../../../../test-stubs/react-native-svg-elements")),
  // Project the real Lucide geometry onto browser SVG primitives in this fixture.
  // Platform marks (the chooser's computer header) import the default export.
  default: (props: Record<string, unknown>) => createElement("svg", props),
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

// The screen reads app-wide queries (the local-daemon check behind virtual screen setup), which
// the app root provides; each render gets a fresh client so no query state crosses tests.
let root: Root | undefined;
let container: HTMLDivElement | undefined;
beforeAll(async () => {
  await i18n.changeLanguage("en");
});
beforeEach(() => {
  fixture.route = "relay";
  vi.clearAllMocks();
  fixture.supported = true;
  fixture.hostPlatform = "macos";
  fixture.confirm.mockResolvedValue(true);
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: false,
      protocol: null,
      reason: "not-configured",
      nativeHostState: "disconnected",
    },
  });
  fixture.client.listStreamApps.mockResolvedValue({ sources: [] });
});
// The screen reads host data through React Query, as under the app root.
let queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function withQuery(node: ReactNode) {
  return <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>;
}

afterEach(async () => {
  await act(async () => root?.unmount());
  queryClient.clear();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container?.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
async function render(embedded = true) {
  document.body.style.margin = "0";
  container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(withQuery(<RemoteDesktopScreen serverId="host-1" embedded={embedded} />)),
  );
}

/** A host with other screens offers creation behind one press; open the creation controls. */
async function addVirtualScreen() {
  await page.getByRole("button", { name: "Add virtual screen" }).click();
}

async function refreshDesktopStatus() {
  await page.getByRole("button", { name: "Remote Desktop options" }).click();
  await page.getByRole("menuitem", { name: "Refresh desktop status" }).click();
}

test.each([390, 1280])(
  "unpaid host hides virtual creation while physical viewing stays available at %s px",
  async (width) => {
    await page.viewport(width, 900);
    fixture.client.getDesktopStatus.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [{ id: "physical", label: "Main screen", width: 1920, height: 1080 }],
      },
    });
    await render();
    await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Custom resolution / refresh rate" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Add virtual screen" }))
      .not.toBeInTheDocument();
    await page.screenshot({
      path: `../../../../../../../output/paid-virtual-screens-20261022/browser-fixture-captures/unpaid-hidden-${width}.png`,
    });
    expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "View Whole Desktop" }).click();
    expect(fixture.viewer).toHaveBeenCalledWith(
      expect.objectContaining({ source: { kind: "screen", id: "physical" } }),
    );
  },
);

test.each([390, 1280])(
  "unpaid creator can remove an active virtual screen without replacement at %s px",
  async (width) => {
    await page.viewport(width, 900);
    const physical = { id: "physical", label: "Main screen", width: 1920, height: 1080 };
    let availability: StreamDesktopAvailability = {
      available: true,
      protocol: "native",
      reason: null,
      screens: [
        physical,
        { id: "owned", label: "Virtual Screen", width: 1280, height: 720, kind: "virtual" },
      ],
      virtualDisplay: {
        state: "unsupported",
        modes: [],
        maxDisplays: 1,
        activeScreenId: "owned",
        canRemove: true,
      },
    };
    fixture.client.getDesktopStatus.mockImplementation(async () => ({ availability }));
    fixture.client.removeVirtualDesktop.mockImplementationOnce(async () => {
      availability = { available: true, protocol: "native", reason: null, screens: [physical] };
      return { result: { status: "removed" } };
    });
    await render();
    await expect
      .element(page.getByRole("button", { name: "View virtual screen Virtual Screen" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Apply display settings" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByText("Display settings are unavailable.", { exact: true }))
      .toBeVisible();
    await expect
      .element(
        page.getByText("This computer chooses the virtual screen size automatically", {
          exact: false,
        }),
      )
      .not.toBeInTheDocument();
    await page.getByRole("button", { name: "Remove virtual screen", exact: true }).click();
    expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../../../../output/paid-virtual-screens-20261022/browser-fixture-captures/unpaid-remove-confirm-${width}.png`,
    });
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Remove virtual screen", exact: true }).click();
    await page.getByRole("button", { name: "Remove screen", exact: true }).click();
    await expect.poll(() => fixture.client.removeVirtualDesktop.mock.calls.length).toBe(1);
    expect(fixture.client.removeVirtualDesktop).toHaveBeenCalledWith("owned");
    await expect
      .element(page.getByRole("button", { name: "View virtual screen Virtual Screen" }))
      .not.toBeInTheDocument();
    expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
  },
);

test("ready automatic host retains its display settings explanation", async () => {
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [
        { id: "automatic", label: "Virtual Screen", width: 1280, height: 720, kind: "virtual" },
      ],
      virtualDisplay: {
        state: "ready",
        modes: [],
        automaticMode: true,
        maxDisplays: 1,
        activeScreenId: "automatic",
        canRemove: true,
      },
    },
  });
  await render();
  await expect
    .element(
      page.getByText("This computer chooses the virtual screen size automatically", {
        exact: false,
      }),
    )
    .toBeVisible();
  await expect
    .element(page.getByText("Display settings are unavailable.", { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Remove virtual screen", exact: true }))
    .toBeVisible();
  expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
  expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
});

test.each([
  {
    width: 1600,
    height: 900,
    scale: 2,
    expected: { kind: "custom", width: 3200, height: 1800, refreshHz: 60 },
  },
  {
    width: 390,
    height: 844,
    scale: 3,
    expected: { kind: "custom", width: 1170, height: 2532, refreshHz: 60 },
  },
  {
    width: 2048,
    height: 1152,
    scale: 1.25,
    expected: { width: 2560, height: 1440, refreshHz: 60 },
  },
])(
  "virtual creation defaults to the requesting screen at $width by $height, scale $scale",
  async ({ width, height, scale, expected }) => {
    const dimensions = Dimensions.get.bind(Dimensions);
    vi.spyOn(Dimensions, "get").mockImplementation((name) =>
      name === "screen" ? { width, height, scale, fontScale: 1 } : dimensions(name),
    );
    fixture.client.getDesktopStatus.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [],
        virtualDisplay: {
          state: "ready",
          modes: [
            { width: 1920, height: 1080, refreshHz: 60 },
            { width: 2560, height: 1440, refreshHz: 60 },
          ],
          maxDisplays: 1,
          customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
        },
      },
    });
    fixture.client.createVirtualDesktop.mockResolvedValue({
      result: { status: "denied", reason: "not-ready" },
    });
    await render();
    const selected = page.getByRole("radio", {
      name: "kind" in expected ? "Match this device's resolution" : "2560 by 1440 at 60 hertz",
    });
    await expect.element(selected).toHaveAttribute("aria-selected", "true");
    expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Create and view virtual screen" }).click();
    expect(fixture.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith(expected);
  },
);

test.each([320, 390, 1280])(
  "device-matched defaults retain manual choices and fit at %s px",
  async (viewportWidth) => {
    await page.viewport(viewportWidth, 900);
    const dimensions = Dimensions.get.bind(Dimensions);
    vi.spyOn(Dimensions, "get").mockImplementation((name) =>
      name === "screen" ? { width: 1600, height: 900, scale: 2, fontScale: 1 } : dimensions(name),
    );
    const preset = { width: 1920, height: 1080, refreshHz: 60 };
    fixture.client.getDesktopStatus.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [],
        virtualDisplay: {
          state: "ready",
          modes: [preset],
          maxDisplays: 1,
          customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
        },
      },
    });
    fixture.client.createVirtualDesktop.mockResolvedValue({
      result: { status: "denied", reason: "not-ready" },
    });
    await render();
    await expect
      .element(page.getByRole("radio", { name: "Match this device's resolution" }))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(page.getByText("This device · 3200 × 1800", { exact: true }))
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewportWidth);
    await page.screenshot({
      path: `../../../../../../../output/desktop-header-resolution-20261022/chooser-${viewportWidth}.png`,
    });
    await page.getByRole("radio", { name: "1920 by 1080 at 60 hertz" }).click();
    await refreshDesktopStatus();
    await expect
      .element(page.getByRole("radio", { name: "1920 by 1080 at 60 hertz" }))
      .toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Create and view virtual screen" }).click();
    expect(fixture.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith(preset);
    await expect
      .element(page.getByText("Virtual Screen setup is not ready. Refresh its status."))
      .toBeVisible();
  },
);

test.each([320, 390, 1280])(
  "custom virtual resolution accepts exact device dimensions at %s px",
  async (width) => {
    await page.viewport(width, 900);
    const mode = { width: 1920, height: 1080, refreshHz: 60 };
    const initial = {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "physical", label: "Main screen", ...mode }],
      virtualDisplay: {
        state: "ready",
        modes: [mode],
        maxDisplays: 1,
        customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
        customRefreshRate: STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
      },
    };
    fixture.client.getDesktopStatus.mockResolvedValue({ availability: initial });
    await render();
    await addVirtualScreen();
    await page
      .getByRole("button", { name: "Custom resolution / refresh rate", exact: true })
      .click();
    const widthField = page.getByRole("textbox", { name: "Virtual Screen width" });
    const heightField = page.getByRole("textbox", { name: "Virtual Screen height" });
    vi.spyOn(Dimensions, "get").mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 1,
    });
    await page.getByRole("button", { name: "Use this device size" }).click();
    await expect.element(widthField).toHaveValue("1170");
    await expect.element(heightField).toHaveValue("2532");
    expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
    const refreshField = page.getByRole("textbox", { name: "Virtual Screen refresh rate" });
    await refreshField.fill("144");
    await widthField.fill("390");
    await heightField.fill("844");
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .toBeEnabled();
    await widthField.fill("39e");
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .toBeDisabled();
    expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
    await widthField.fill("393");
    await refreshField.fill("14e");
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .toBeDisabled();
    await refreshField.fill("144");
    await page.getByRole("radio", { name: "1920 by 1080 at 60 hertz" }).click();
    await page
      .getByRole("button", { name: "Custom resolution / refresh rate", exact: true })
      .click();
    await expect.element(refreshField).toHaveValue("144");
    await expect.element(widthField).toHaveValue("393");
    await refreshDesktopStatus();
    await expect.element(refreshField).toHaveValue("144");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/screen/integrate-owners-20261010/custom-refresh-create-${width}.png`,
    });
    fixture.client.createVirtualDesktop.mockResolvedValue({
      result: { status: "created", screenId: "custom" },
    });
    fixture.client.getDesktopStatus.mockResolvedValue({
      availability: {
        ...initial,
        screens: [
          ...initial.screens,
          { id: "custom", label: "Virtual Screen", width: 393, height: 844, kind: "virtual" },
        ],
        virtualDisplay: { ...initial.virtualDisplay, activeScreenId: "custom", canRemove: true },
      },
    });
    await page.getByRole("button", { name: "Create and view virtual screen" }).click();
    await expect.poll(() => fixture.viewer.mock.calls.length).toBe(1);
    expect(fixture.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith({
      kind: "custom",
      width: 393,
      height: 844,
      refreshHz: 144,
    });
  },
);

test("custom button remains discoverable on older hosts without sending unsupported requests", async () => {
  const mode = { width: 1920, height: 1080, refreshHz: 60 };
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "physical", label: "Main screen", ...mode }],
      virtualDisplay: { state: "ready", modes: [mode], maxDisplays: 1 },
    },
  });
  await render();
  await addVirtualScreen();
  await page.getByRole("button", { name: "Custom resolution / refresh rate", exact: true }).click();
  await expect
    .element(page.getByText("Custom resolution is not available on this computer."))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Create and view virtual screen" }))
    .toBeDisabled();
  expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
  await page.getByRole("radio", { name: "1920 by 1080 at 60 hertz" }).click();
  await expect
    .element(page.getByRole("button", { name: "Create and view virtual screen" }))
    .toBeEnabled();
});

test("custom display edits use raw dimensions and orientation without losing drafts on refresh", async () => {
  const screen = {
    id: "custom",
    label: "Virtual Screen",
    width: 390,
    height: 844,
    refreshHz: 144,
    kind: "virtual",
  };
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [screen],
      virtualDisplay: {
        state: "ready",
        modes: [{ width: 1920, height: 1080, refreshHz: 60 }],
        maxDisplays: 1,
        activeScreenId: "custom",
        canRemove: true,
        customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
        customRefreshRate: STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
      },
    },
  });
  await render();
  const widthField = page.getByRole("textbox", { name: "Virtual Screen width" });
  const heightField = page.getByRole("textbox", { name: "Virtual Screen height" });
  const refreshField = page.getByRole("textbox", { name: "Virtual Screen refresh rate" });
  await expect.element(refreshField).toHaveValue("144");
  await refreshField.fill("75");
  await expect.element(widthField).toHaveValue("390");
  await expect.element(heightField).toHaveValue("844");
  await expect.element(refreshField).toHaveValue("75");
  await widthField.fill("1080");
  await heightField.fill("2400");
  await refreshDesktopStatus();
  await expect.element(widthField).toHaveValue("1080");
  await expect.element(heightField).toHaveValue("2400");
  await page.getByRole("radio", { name: "Landscape", exact: true }).click();
  await expect.element(widthField).toHaveValue("2400");
  await expect.element(heightField).toHaveValue("1080");
  await widthField.fill("7680");
  await heightField.fill("7680");
  await expect.element(page.getByRole("button", { name: "Apply display settings" })).toBeDisabled();
  await expect.element(page.getByText(/Use a resolution with at most/)).toBeVisible();
  expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
});

test.each([320, 390, 1280])(
  "owned virtual display settings fit %s px and apply only after confirmation",
  async (width) => {
    await page.viewport(width, 900);
    const oldMode = { width: 1280, height: 720, refreshHz: 60 };
    const nextMode = { width: 1920, height: 1080, refreshHz: 60 };
    const modes = [oldMode, nextMode];
    const physical = { id: "physical", label: "Main display", width: 1920, height: 1080 };
    const before = {
      available: true,
      protocol: "native",
      reason: null,
      screens: [
        physical,
        { id: "virtual-old", label: "Virtual Screen", ...oldMode, kind: "virtual" },
      ],
      virtualDisplay: {
        state: "ready",
        modes,
        maxDisplays: 1,
        activeScreenId: "virtual-old",
        canRemove: true,
      },
    };
    fixture.client.getDesktopStatus.mockResolvedValue({ availability: before });
    await render();
    await expect
      .element(page.getByRole("radio", { name: "1920 × 1080", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Apply display settings" }))
      .toBeDisabled();
    await page.getByRole("radio", { name: "1920 × 1080", exact: true }).click();
    expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
    expect(fixture.viewer).not.toHaveBeenCalled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/screen/receiving-rd-20261009/virtual-screen-controls-20261008/chooser-${width}.png`,
    });
    fixture.confirm.mockResolvedValueOnce(false);
    await page.getByRole("button", { name: "Apply display settings" }).click();
    await expect
      .element(page.getByRole("button", { name: "Apply display settings" }))
      .toBeEnabled();
    expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
    const empty = {
      ...before,
      screens: [physical],
      virtualDisplay: { state: "ready", modes, maxDisplays: 1 },
    };
    const after = {
      ...before,
      screens: [
        physical,
        { id: "virtual-new", label: "Virtual Screen", ...nextMode, kind: "virtual" },
      ],
      virtualDisplay: { ...before.virtualDisplay, activeScreenId: "virtual-new" },
    };
    fixture.client.getDesktopStatus
      .mockReset()
      .mockResolvedValueOnce({ availability: before })
      .mockResolvedValueOnce({ availability: empty })
      .mockResolvedValue({ availability: after });
    fixture.client.removeVirtualDesktop.mockResolvedValue({ result: { status: "removed" } });
    fixture.client.createVirtualDesktop.mockResolvedValue({
      result: { status: "created", screenId: "virtual-new" },
    });
    await page.getByRole("button", { name: "Apply display settings" }).click();
    await expect.poll(() => fixture.viewer.mock.calls.length).toBe(1);
    expect(fixture.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("windows on it may move"),
        destructive: true,
      }),
    );
    expect(fixture.client.removeVirtualDesktop).toHaveBeenCalledExactlyOnceWith("virtual-old");
    expect(fixture.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith(nextMode);
    expect(fixture.viewer).toHaveBeenCalledWith(
      expect.objectContaining({ source: { kind: "screen", id: "virtual-new" } }),
    );
  },
);

test("a late confirmation cannot change a different selected computer", async () => {
  const mode = { width: 1280, height: 720, refreshHz: 60 };
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "virtual-old", label: "Virtual Screen", ...mode, kind: "virtual" }],
      virtualDisplay: {
        state: "ready",
        modes: [mode, { width: 1920, height: 1080, refreshHz: 60 }],
        maxDisplays: 1,
        activeScreenId: "virtual-old",
        canRemove: true,
      },
    },
  });
  let finish!: (confirmed: boolean) => void;
  fixture.confirm.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  await render();
  await page.getByRole("radio", { name: "1920 × 1080", exact: true }).click();
  await page.getByRole("button", { name: "Apply display settings" }).click();
  await act(async () =>
    root!.render(withQuery(<RemoteDesktopScreen serverId="host-windows" embedded />)),
  );
  await act(async () => finish(true));
  expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
  expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
});

test("virtual display pickers use only the advertised orientation and refresh combinations", async () => {
  const mode = { width: 1920, height: 1080, refreshHz: 60 };
  const portrait = { width: 1080, height: 1920, refreshHz: 60 };
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "virtual", label: "Virtual Screen", ...mode, kind: "virtual" }],
      virtualDisplay: {
        state: "ready",
        modes: [mode, { ...mode, refreshHz: 30 }, portrait],
        maxDisplays: 1,
        activeScreenId: "virtual",
        canRemove: true,
      },
    },
  });
  await render();
  await page.getByRole("radio", { name: "30 Hz", exact: true }).click();
  await expect
    .element(page.getByRole("radio", { name: "30 Hz", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await page.getByRole("radio", { name: "Portrait", exact: true }).click();
  await expect
    .element(page.getByRole("radio", { name: "1080 × 1920", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await expect
    .element(page.getByRole("radio", { name: "60 Hz", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await expect
    .element(page.getByRole("radio", { name: "30 Hz", exact: true }))
    .not.toBeInTheDocument();
  expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
  expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
});

test("another owner connection can view a virtual display but cannot edit its settings", async () => {
  const mode = { width: 1920, height: 1080, refreshHz: 60 };
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "virtual", label: "Virtual Screen", ...mode, kind: "virtual" }],
      virtualDisplay: {
        state: "ready",
        modes: [mode],
        maxDisplays: 1,
        activeScreenId: "virtual",
        canRemove: false,
      },
    },
  });
  await render();
  await expect
    .element(
      page.getByText(
        "Only the connection that created this screen can change its display settings.",
      ),
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Apply display settings" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "View virtual screen Virtual Screen" }))
    .toBeVisible();
  expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
});

test("a confirmed Relay standalone desktop preview stops after thirty minutes without interaction", async () => {
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "screen-1", label: "Main display", width: 1920, height: 1080 }],
    },
  });
  await render(false);
  await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  await act(async () =>
    (page.getByRole("button", { name: "View Whole Desktop" }).element() as HTMLElement).click(),
  );
  expect(fixture.viewer).toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTime(30 * 60_000));
  vi.useRealTimers();
  await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
});

test("the Mac audio note follows the selected computer's platform", async () => {
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "screen-1", label: "Main display", width: 1920, height: 1080 }],
    },
  });
  await render();
  const note = page.getByText("Supported Mac hosts include system audio", { exact: false });
  await expect.element(note).toBeVisible();

  for (const serverId of ["host-windows", "host-linux", "host-unknown", "host-1"]) {
    await act(async () =>
      root!.render(withQuery(<RemoteDesktopScreen serverId={serverId} embedded />)),
    );
    await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
    if (serverId === "host-1") {
      await expect.element(note).toBeVisible();
    } else {
      await expect.element(note).not.toBeInTheDocument();
    }
  }
  expect(fixture.viewer).not.toHaveBeenCalled();
});

test("compact chooser keeps Back, full title and options on one row", async () => {
  await page.viewport(360, 800);
  await render(false);
  const back = page.getByRole("button", { name: "Back" }).element();
  const title = page.getByTestId("remote-desktop-title").element();
  const options = page.getByRole("button", { name: "Remote Desktop options" }).element();
  expect(title.textContent).toBe("Remote Desktop");
  const backBox = back.getBoundingClientRect();
  const titleBox = title.getBoundingClientRect();
  const optionsBox = options.getBoundingClientRect();
  expect(
    Math.abs(backBox.top + backBox.height / 2 - (titleBox.top + titleBox.height / 2)),
  ).toBeLessThan(2);
  expect(
    Math.abs(optionsBox.top + optionsBox.height / 2 - (titleBox.top + titleBox.height / 2)),
  ).toBeLessThan(2);
  expect(titleBox.width).toBeGreaterThan(100);
  expect(container!.textContent).not.toContain("App opens:");
  await page.getByRole("button", { name: "Remote Desktop options" }).click();
  await page.getByRole("menuitem", { name: "Desktop setup" }).click();
  await expect.element(page.getByTestId("desktop-settings")).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`unavailable desktop keeps recovery and app editing reachable at ${width}px`, async () => {
    await page.viewport(width, 800);
    fixture.supported = false;
    await render();
    await expect
      .element(page.getByText("Amble desktop capture is reconnecting", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByText("This computer cannot share Quick Access apps", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "View whole desktop" }))
      .not.toBeInTheDocument();
    expect(fixture.viewer).not.toHaveBeenCalled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/screen/remote-desktop-recovery-${width}.png`,
    });
    await refreshDesktopStatus();
    await expect.poll(() => fixture.client.getDesktopStatus.mock.calls.length).toBe(2);
    await page.getByRole("button", { name: "Edit apps" }).click();
    expect(fixture.push).toHaveBeenCalledTimes(1);
  });
}

for (const width of [390, 1024]) {
  test(`app icons render beside a ready screen at ${width}px without starting capture`, async () => {
    await page.viewport(width, 800);
    const iconBytes = new Uint8Array(
      await (
        await fetch(new URL("../../../../assets/images/editor-apps/vscode.png", import.meta.url))
      ).arrayBuffer(),
    );
    const iconPngDataUrl = `data:image/png;base64,${btoa(String.fromCharCode(...iconBytes))}`;
    fixture.client.listStreamApps.mockResolvedValue({
      sources: [
        {
          sourceId: "vscode",
          title: "Visual Studio Code",
          kind: "command",
          detail: "Project workspace",
          iconPngDataUrl,
        },
        { sourceId: "notes", title: "Notes", kind: "file", detail: "App icon unavailable" },
      ],
    });
    await render();
    fixture.client.getDesktopStatus.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [{ id: "screen-1", label: "Main display", width: 2560, height: 1440 }],
      },
    });
    await refreshDesktopStatus();
    await expect.element(page.getByRole("button", { name: "View whole desktop" })).toBeVisible();
    await expect
      .element(page.getByText("Amble desktop capture is reconnecting", { exact: false }))
      .not.toBeInTheDocument();
    expect(fixture.viewer).not.toHaveBeenCalled();
    const icon = container!.querySelector<HTMLImageElement>(
      '[aria-label="Visual Studio Code app icon"] img',
    );
    await expect.poll(() => icon?.naturalWidth).toBeGreaterThan(0);
    await expect.element(page.getByRole("img", { name: "Notes default app icon" })).toBeVisible();
    expect(container!.querySelector('[aria-label="Notes default app icon"] svg')).not.toBeNull();
    const audioNote = page
      .getByText("Supported Mac hosts include system audio", { exact: false })
      .element();
    const cardBox = audioNote.parentElement!.parentElement!.getBoundingClientRect();
    const noteBox = audioNote.getBoundingClientRect();
    expect(noteBox.left).toBeGreaterThan(cardBox.left);
    expect(noteBox.right).toBeLessThan(cardBox.right);
    expect(noteBox.top).toBeGreaterThan(cardBox.top);
    const textRange = document.createRange();
    textRange.selectNodeContents(audioNote);
    const textBox = textRange.getBoundingClientRect();
    expect(textBox.width).toBeGreaterThan(0);
    expect(
      Math.abs(textBox.left + textBox.width / 2 - (cardBox.left + cardBox.width / 2)),
    ).toBeLessThan(2);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/screen/remote-desktop-ready-${width}.png`,
    });
    await page.getByRole("button", { name: "View whole desktop" }).click();
    expect(fixture.viewer).toHaveBeenCalledWith(
      expect.objectContaining({ source: { kind: "screen", id: "screen-1" } }),
    );
  });
}

test("a corrupt app icon falls back to a visible glyph without losing the app", async () => {
  fixture.client.listStreamApps.mockResolvedValue({
    sources: [
      {
        sourceId: "broken",
        kind: "command",
        title: "Broken icon",
        iconPngDataUrl: "data:image/png;base64,aW52YWxpZA==",
      },
    ],
  });
  await render();
  await expect
    .element(page.getByRole("img", { name: "Broken icon default app icon" }))
    .toBeVisible();
  expect(
    container!.querySelector('[aria-label="Broken icon default app icon"] svg'),
  ).not.toBeNull();
  await expect.element(page.getByRole("button", { name: "Open Broken icon" })).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`Quick Access rows name each app's project scope on the computer-wide page at ${width}px`, async () => {
    await page.viewport(width, 800);
    fixture.client.listStreamApps.mockResolvedValue({
      sources: [
        { sourceId: "notes", title: "Notes", kind: "file", detail: "Desktop app" },
        {
          sourceId: "unity",
          title: "Unity Editor for the shared game development workspace",
          kind: "unity-project",
          projectIds: ["game", "tools", "docs"],
        },
        { sourceId: "tools-cli", title: "Build tools", kind: "command", projectIds: ["tools"] },
        { sourceId: "private", title: "Private app", kind: "command", projectIds: [] },
        {
          sourceId: "stale",
          title: "Archived design app",
          kind: "file",
          projectIds: ["missing-project"],
          available: false,
        },
      ],
    });
    await render();
    await expect
      .element(page.getByTestId("stream-app-scope-notes"))
      .toHaveTextContent("All projects");
    await expect
      .element(page.getByTestId("stream-app-scope-tools-cli"))
      .toHaveTextContent("Tools and shared utilities for the game development project");
    await expect
      .element(page.getByTestId("stream-app-scope-private"))
      .toHaveTextContent("Other projects only");
    await expect
      .element(page.getByTestId("stream-app-scope-stale"))
      .toHaveTextContent("1 unavailable project");
    expect(container!.textContent).not.toContain("missing-project");
    for (const id of ["notes", "unity", "tools-cli", "private", "stale"]) {
      await expect.element(page.getByTestId(`quick-access-app-${id}`)).toBeVisible();
    }
    const more = page.getByText("+1 more", { exact: true }).element().getBoundingClientRect();
    const row = page.getByTestId("quick-access-app-unity").element().getBoundingClientRect();
    expect(more.right).toBeLessThanOrEqual(row.right);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/screen/remote-desktop-app-projects-${width}.png`,
    });
    await expect
      .element(
        page.getByRole("button", { name: "Archived design app is not open on this computer" }),
      )
      .toBeDisabled();
  });
}

test("multiple screens and the saved gateway retain their exact launch targets", async () => {
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [
        { id: "left", label: "Left display", width: 1920, height: 1080 },
        { id: "right", label: "Right display", width: 1920, height: 1080 },
      ],
    },
  });
  await render();
  expect(fixture.viewer).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "View desktop screen Right display" }).click();
  expect(fixture.viewer).toHaveBeenCalledWith(
    expect.objectContaining({ source: { kind: "screen", id: "right" } }),
  );
  await act(async () => root!.unmount());
  container!.remove();
  fixture.viewer.mockClear();
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: { available: true, protocol: "rdp", reason: null },
  });
  await render();
  expect(fixture.viewer).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Open saved desktop gateway" }).click();
  expect(fixture.viewer).toHaveBeenCalledWith(expect.objectContaining({ source: null }));
});

test("loading and denied desktop states never offer a screen action", async () => {
  let resolveStatus!: (result: unknown) => void;
  fixture.client.getDesktopStatus.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveStatus = resolve;
      }),
  );
  await render();
  await expect.element(page.getByText("Checking remote desktop…")).toBeVisible();
  await expect
    .element(page.getByText("Supported Mac hosts include system audio", { exact: false }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByText("No desktop screen is ready", { exact: false }))
    .not.toBeInTheDocument();
  await act(async () =>
    resolveStatus({ availability: { available: false, protocol: null, reason: "access-denied" } }),
  );
  await expect
    .element(page.getByText("This device does not have access to this host's desktop."))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "View whole desktop" }))
    .not.toBeInTheDocument();
  expect(fixture.viewer).not.toHaveBeenCalled();
});

test("the virtual screen selection is labelled as unvalidated work in progress", async () => {
  await page.viewport(390, 800);
  const physical = { id: "physical-1", label: "Main display", width: 1920, height: 1080 };
  const modes = [{ width: 1280, height: 720, refreshHz: 60 }];
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [physical],
      virtualDisplay: { state: "ready", modes, maxDisplays: 1 },
    },
  });

  await render();

  // A badge alone would be colour-only state; the wording carries the meaning.
  await expect.element(page.getByText("Preview")).toBeVisible();
  await expect
    .element(page.getByText("Work in progress, so it may fail on some systems.", { exact: false }))
    .toBeVisible();
});

test.each(["windows", "linux"])(
  "an unsupported %s host retains physical desktop",
  async (hostPlatform) => {
    await page.viewport(390, 800);
    fixture.hostPlatform = hostPlatform;
    const physical = { id: "physical-1", label: "Main display", width: 1920, height: 1080 };
    fixture.client.getDesktopStatus.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [physical],
        virtualDisplay: {
          state: "unsupported",
          reason: "platform-unsupported",
          modes: [],
          maxDisplays: 1,
        },
      },
    });

    await render();

    // The physical desktop is untouched and still reachable on an unsupported host.
    await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
    await expect.element(page.getByText("Virtual screen", { exact: true })).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .not.toBeInTheDocument();
    expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
  },
);

test.each(["macos", "windows"])(
  "%s keeps virtual screen setup visible while its adapter is unavailable",
  async (hostPlatform) => {
    fixture.hostPlatform = hostPlatform;
    fixture.client.getDesktopStatus.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [{ id: "physical-1", label: "Main display", width: 1920, height: 1080 }],
        virtualDisplay: {
          state: "setup-required",
          reason: "adapter-unavailable",
          modes: [],
          maxDisplays: 1,
        },
      },
    });

    await render();
    await expect.element(page.getByText("Virtual screen", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .not.toBeInTheDocument();
    if (hostPlatform === "windows") {
      await expect
        .element(
          page.getByText(
            "On the Windows computer, install Amble for all users and approve virtual display setup once, then refresh.",
          ),
        )
        .toBeVisible();
      await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
      expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
      expect(fixture.viewer).not.toHaveBeenCalled();
    }
  },
);

test.each(["macos", "windows", "linux"])(
  "creating an advertised virtual screen on %s opens only its exact registered source",
  async (hostPlatform) => {
    fixture.hostPlatform = hostPlatform;
    await page.viewport(390, 800);
    const physical = { id: "physical-1", label: "Main display", width: 1920, height: 1080 };
    const modes = [
      { width: 1280, height: 720, refreshHz: 60 },
      { width: 1920, height: 1080, refreshHz: 60 },
    ];
    fixture.client.getDesktopStatus
      .mockResolvedValueOnce({
        availability: {
          available: true,
          protocol: "native",
          reason: null,
          screens: [physical],
          virtualDisplay: { state: "ready", modes, maxDisplays: 1 },
        },
      })
      .mockResolvedValueOnce({
        availability: {
          available: true,
          protocol: "native",
          reason: null,
          screens: [
            physical,
            {
              id: "virtual-1",
              label: "Virtual display",
              width: 1920,
              height: 1080,
              kind: "virtual",
            },
          ],
          virtualDisplay: { state: "ready", modes, maxDisplays: 1, activeScreenId: "virtual-1" },
        },
      });
    let finishCreate!: (value: unknown) => void;
    fixture.client.createVirtualDesktop.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishCreate = resolve;
        }),
    );
    await render();
    await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
    await addVirtualScreen();
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .toBeVisible();
    if (hostPlatform === "windows") {
      await expect
        .element(
          page.getByText(
            "Windows permission is approved during setup. Creating this screen does not need another admin prompt.",
          ),
        )
        .not.toBeInTheDocument();
    }
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/screen/virtual-screen-${hostPlatform}-ready-390.png`,
    });
    await page.viewport(320, 700);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/screen/virtual-screen-${hostPlatform}-ready-320.png`,
    });
    await page.viewport(1024, 800);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(1024);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/screen/virtual-screen-${hostPlatform}-ready-1024.png`,
    });
    await page.viewport(390, 800);
    expect(fixture.viewer).not.toHaveBeenCalled();
    await page.getByRole("radio", { name: "1920 by 1080 at 60 hertz" }).click();
    await page.getByRole("button", { name: "Create and view virtual screen" }).click();
    expect(fixture.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith(modes[1]);
    expect(fixture.viewer).not.toHaveBeenCalled();
    await act(async () => finishCreate({ result: { status: "created", screenId: "virtual-1" } }));
    await expect.poll(() => fixture.viewer.mock.calls.length).toBe(1);
    expect(fixture.viewer).toHaveBeenCalledWith(
      expect.objectContaining({ source: { kind: "screen", id: "virtual-1" } }),
    );
  },
);

test("Windows can create and view its first screen from an empty desktop", async () => {
  fixture.hostPlatform = "windows";
  await page.viewport(390, 800);
  const mode = { width: 1920, height: 1080, refreshHz: 60 };
  const virtualDisplay = { state: "ready", modes: [mode], maxDisplays: 1 };
  fixture.client.getDesktopStatus
    .mockResolvedValueOnce({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [],
        virtualDisplay,
      },
    })
    .mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [{ id: "headless-virtual", label: "Virtual display", ...mode, kind: "virtual" }],
        virtualDisplay: { ...virtualDisplay, activeScreenId: "headless-virtual" },
      },
    });
  fixture.client.createVirtualDesktop.mockResolvedValue({
    result: { status: "created", screenId: "headless-virtual" },
  });

  await render();
  await expect
    .element(page.getByRole("button", { name: "View Whole Desktop" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Create and view virtual screen" }))
    .toBeVisible();
  expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
  expect(fixture.viewer).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Create and view virtual screen" }).click();
  expect(fixture.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith(mode);
  await expect.poll(() => fixture.viewer.mock.calls.length).toBe(1);
  expect(fixture.viewer).toHaveBeenCalledWith(
    expect.objectContaining({ source: { kind: "screen", id: "headless-virtual" } }),
  );
});

test("automatic virtual size uses the compositor's measured screen after creation", async () => {
  fixture.hostPlatform = "linux";
  const physical = { id: "physical-1", label: "Main display", width: 1920, height: 1080 };
  const virtualDisplay = {
    state: "ready" as const,
    modes: [],
    automaticMode: true as const,
    maxDisplays: 1 as const,
  };
  fixture.client.getDesktopStatus
    .mockResolvedValueOnce({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [physical],
        virtualDisplay,
      },
    })
    .mockResolvedValueOnce({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [
          physical,
          {
            id: "virtual-auto-1",
            label: "Virtual display",
            width: 1600,
            height: 900,
            kind: "virtual",
          },
        ],
        virtualDisplay: { ...virtualDisplay, activeScreenId: "virtual-auto-1" },
      },
    });
  fixture.client.createVirtualDesktop.mockResolvedValue({
    result: { status: "created", screenId: "virtual-auto-1" },
  });

  await render();
  await addVirtualScreen();
  await expect
    .element(page.getByRole("radio", { name: "Automatic virtual screen size" }))
    .toBeVisible();
  await expect
    .element(page.getByText("The screen size will appear after this computer creates it."))
    .toBeVisible();
  await page.getByRole("button", { name: "Create and view virtual screen" }).click();

  expect(fixture.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith({
    kind: "automatic",
  });
  await expect.poll(() => fixture.viewer.mock.calls.length).toBe(1);
  expect(fixture.viewer).toHaveBeenCalledWith(
    expect.objectContaining({ source: { kind: "screen", id: "virtual-auto-1" } }),
  );
});

test.each(["windows", "linux"])(
  "a ready %s adapter can create the first screen without a physical display",
  async (hostPlatform) => {
    fixture.hostPlatform = hostPlatform;
    const automatic = hostPlatform === "linux";
    const fixed = { width: 1280, height: 720, refreshHz: 60 };
    const capability = {
      state: "ready" as const,
      modes: automatic ? [] : [fixed],
      ...(automatic ? { automaticMode: true as const } : {}),
      maxDisplays: 1 as const,
    };
    fixture.client.getDesktopStatus
      .mockResolvedValueOnce({
        availability: {
          available: false,
          protocol: "native",
          reason: "capture-unavailable",
          screens: [],
          virtualDisplay: capability,
        },
      })
      .mockResolvedValueOnce({
        availability: {
          available: true,
          protocol: "native",
          reason: null,
          screens: [
            {
              id: "virtual-first",
              label: "Virtual display",
              width: automatic ? 1600 : fixed.width,
              height: automatic ? 900 : fixed.height,
              kind: "virtual",
            },
          ],
          virtualDisplay: { ...capability, activeScreenId: "virtual-first" },
        },
      });
    fixture.client.createVirtualDesktop.mockResolvedValue({
      result: { status: "created", screenId: "virtual-first" },
    });

    await render();
    await expect
      .element(page.getByRole("button", { name: "View Whole Desktop" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .toBeVisible();
    expect(fixture.viewer).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Create and view virtual screen" }).click();

    expect(fixture.client.createVirtualDesktop).toHaveBeenCalledExactlyOnceWith(
      automatic ? { kind: "automatic" } : fixed,
    );
    await expect.poll(() => fixture.viewer.mock.calls.length).toBe(1);
    expect(fixture.viewer).toHaveBeenCalledWith(
      expect.objectContaining({ source: { kind: "screen", id: "virtual-first" } }),
    );
  },
);

test("virtual setup gaps do not hide physical screens or offer creation", async () => {
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "physical-1", label: "Main display", width: 1920, height: 1080 }],
      virtualDisplay: {
        state: "setup-required",
        reason: "permission-required",
        modes: [],
        maxDisplays: 1,
      },
    },
  });
  await render();
  await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
  await expect
    .element(page.getByText("Finish virtual screen setup on this computer, then refresh."))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Create and view virtual screen" }))
    .not.toBeInTheDocument();
  expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
});

test.each(["macos", "windows", "linux"])(
  "remove on %s requires confirmation and preserves the physical screen",
  async (hostPlatform) => {
    fixture.hostPlatform = hostPlatform;
    const physical = { id: "physical-1", label: "Main display", width: 1920, height: 1080 };
    fixture.client.getDesktopStatus
      .mockResolvedValueOnce({
        availability: {
          available: true,
          protocol: "native",
          reason: null,
          screens: [
            physical,
            {
              id: "virtual-1",
              label: "Virtual display",
              width: 1280,
              height: 720,
              kind: "virtual",
            },
          ],
          virtualDisplay: {
            state: "ready",
            modes: [],
            maxDisplays: 1,
            activeScreenId: "virtual-1",
            canRemove: true,
          },
        },
      })
      .mockResolvedValue({
        availability: {
          available: true,
          protocol: "native",
          reason: null,
          screens: [physical],
          virtualDisplay: { state: "ready", modes: [], maxDisplays: 1 },
        },
      });
    fixture.client.removeVirtualDesktop.mockResolvedValue({ result: { status: "removed" } });
    await render();
    await expect
      .element(page.getByRole("button", { name: "View virtual screen Virtual display" }))
      .toBeVisible();
    await page.getByRole("button", { name: "Remove virtual screen" }).click();
    expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Remove screen" }).click();
    await expect.poll(() => fixture.client.removeVirtualDesktop.mock.calls.length).toBe(1);
    expect(fixture.client.removeVirtualDesktop).toHaveBeenCalledWith("virtual-1");
    await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "View virtual screen Virtual display" }))
      .not.toBeInTheDocument();
  },
);

test.each(["macos", "windows", "linux"])(
  "another owner connection on %s can view but cannot remove the active virtual screen",
  async (hostPlatform) => {
    fixture.hostPlatform = hostPlatform;
    fixture.client.getDesktopStatus.mockResolvedValue({
      availability: {
        available: true,
        protocol: "native",
        reason: null,
        screens: [
          {
            id: "virtual-1",
            label: "Shared virtual display",
            width: 1280,
            height: 720,
            kind: "virtual",
          },
        ],
        virtualDisplay: { state: "ready", modes: [], maxDisplays: 1, activeScreenId: "virtual-1" },
      },
    });
    await render();
    await expect
      .element(page.getByRole("button", { name: "View virtual screen Shared virtual display" }))
      .toBeVisible();
    await expect
      .element(page.getByText("Only the connection that created this screen can remove it."))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Remove virtual screen" }))
      .not.toBeInTheDocument();
    expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
  },
);

test.each(["windows", "linux"])(
  "an owned %s screen still offers confirmed removal when the adapter loses readiness",
  async (hostPlatform) => {
    fixture.hostPlatform = hostPlatform;
    const physical = { id: "physical-1", label: "Main display", width: 1920, height: 1080 };
    const unavailable = {
      state: "setup-required" as const,
      reason: "adapter-unavailable" as const,
      modes: [],
      maxDisplays: 1 as const,
    };
    fixture.client.getDesktopStatus
      .mockResolvedValueOnce({
        availability: {
          available: true,
          protocol: "native",
          reason: null,
          screens: [
            physical,
            {
              id: "virtual-owned",
              label: "Virtual display",
              width: 1280,
              height: 720,
              kind: "virtual",
            },
          ],
          virtualDisplay: { ...unavailable, activeScreenId: "virtual-owned", canRemove: true },
        },
      })
      .mockResolvedValue({
        availability: {
          available: true,
          protocol: "native",
          reason: null,
          screens: [physical],
          virtualDisplay: unavailable,
        },
      });
    fixture.client.removeVirtualDesktop.mockResolvedValue({ result: { status: "removed" } });
    await render();
    await expect
      .element(page.getByRole("button", { name: "Create and view virtual screen" }))
      .not.toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Remove virtual screen" })).toBeVisible();
    await page.getByRole("button", { name: "Remove virtual screen" }).click();
    expect(fixture.client.removeVirtualDesktop).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Remove screen" }).click();
    await expect.poll(() => fixture.client.removeVirtualDesktop.mock.calls.length).toBe(1);
    expect(fixture.client.removeVirtualDesktop).toHaveBeenCalledWith("virtual-owned");
    await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Remove virtual screen" }))
      .not.toBeInTheDocument();
    expect(fixture.client.createVirtualDesktop).not.toHaveBeenCalled();
  },
);

test("a created screen is not viewed until the exact virtual source is registered", async () => {
  const ready = {
    available: true,
    protocol: "native",
    reason: null,
    screens: [{ id: "physical-1", label: "Main display", width: 1920, height: 1080 }],
    virtualDisplay: {
      state: "ready",
      modes: [{ width: 1280, height: 720, refreshHz: 60 }],
      maxDisplays: 1,
    },
  };
  fixture.client.getDesktopStatus.mockResolvedValueOnce({ availability: ready }).mockResolvedValue({
    availability: {
      ...ready,
      virtualDisplay: { ...ready.virtualDisplay, activeScreenId: "virtual-1" },
    },
  });
  fixture.client.createVirtualDesktop.mockResolvedValue({
    result: { status: "created", screenId: "virtual-1" },
  });
  await render();
  await addVirtualScreen();
  await page.getByRole("button", { name: "Create and view virtual screen" }).click();
  await expect
    .element(
      page.getByText(
        "The virtual screen was created but is not ready to view. Refresh its status.",
      ),
    )
    .toBeVisible();
  expect(fixture.viewer).not.toHaveBeenCalled();
});

test("a late create response cannot open after a rapid host switch away and back", async () => {
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "physical-1", label: "Main display", width: 1920, height: 1080 }],
      virtualDisplay: {
        state: "ready",
        modes: [{ width: 1280, height: 720, refreshHz: 60 }],
        maxDisplays: 1,
      },
    },
  });
  let finishCreate!: (value: unknown) => void;
  fixture.client.createVirtualDesktop.mockImplementation(
    () =>
      new Promise((resolve) => {
        finishCreate = resolve;
      }),
  );
  await render();
  await addVirtualScreen();
  await page.getByRole("button", { name: "Create and view virtual screen" }).click();
  await act(async () =>
    root!.render(withQuery(<RemoteDesktopScreen serverId="host-2" embedded />)),
  );
  await act(async () =>
    root!.render(withQuery(<RemoteDesktopScreen serverId="host-1" embedded />)),
  );
  await act(async () => finishCreate({ result: { status: "created", screenId: "virtual-1" } }));
  expect(fixture.viewer).not.toHaveBeenCalled();
  expect(fixture.client.getDesktopStatus).toHaveBeenCalledTimes(3);
});

test("a host switch never renders the previous host's active screen", async () => {
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "host-1-screen", label: "Main display", width: 1920, height: 1080 }],
    },
  });
  await render();
  await page.getByRole("button", { name: "View Whole Desktop" }).click();
  expect(fixture.viewer).toHaveBeenCalledWith(
    expect.objectContaining({
      serverId: "host-1",
      source: { kind: "screen", id: "host-1-screen" },
    }),
  );
  fixture.viewer.mockClear();
  await act(async () =>
    root!.render(withQuery(<RemoteDesktopScreen serverId="host-2" embedded />)),
  );
  expect(fixture.viewer).not.toHaveBeenCalled();
  await expect.element(page.getByText("Open a screen or app")).toBeVisible();
});

test("a confirmed Local standalone desktop preview retains its viewer beyond thirty minutes", async () => {
  fixture.route = "directTcp";
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      reason: null,
      screens: [{ id: "screen-1", label: "Main display", width: 1920, height: 1080 }],
    },
  });
  await render(false);
  await expect.element(page.getByRole("button", { name: "View Whole Desktop" })).toBeVisible();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  await act(async () =>
    (page.getByRole("button", { name: "View Whole Desktop" }).element() as HTMLElement).click(),
  );
  const resource = page.getByTestId("desktop-viewer-resource").element();
  expect(fixture.viewerMount).toHaveBeenCalledOnce();
  expect(fixture.viewerDispose).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTime(31 * 60_000));
  vi.useRealTimers();
  await expect
    .element(page.getByRole("button", { name: "View Whole Desktop" }))
    .not.toBeInTheDocument();
  expect(page.getByTestId("desktop-viewer-resource").element()).toBe(resource);
  expect(fixture.viewerMount).toHaveBeenCalledOnce();
  expect(fixture.viewerDispose).not.toHaveBeenCalled();
});
