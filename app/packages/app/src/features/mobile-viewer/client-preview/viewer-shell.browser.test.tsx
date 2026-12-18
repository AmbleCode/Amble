import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ReceivedAppsScreen } from "./section";
import type { ClientPreviewBridge } from "./contracts";
vi.mock("@/features/account-billing/account", async () => ({
  ...(await import("../../../../test-stubs/account")),
  AccountSection: () => <div>Account sign-in</div>,
}));

const CAPTURE_ROOT = "../../../../../../../output/desktop-role-policy-20261012/viewer-shell";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
// Use Lucide's real web SVGs for captures instead of the harness's null native-icon stub.
vi.mock("lucide-react-native", async () => import("lucide-react"));

// No admitted HostRuntime client belongs to this private viewer fixture.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  useHosts: () => [],
}));
const fixture = vi.hoisted(() => ({
  bridge: null as ClientPreviewBridge | null,
  desktopClose: vi.fn(async () => {}),
  desktopConnect: vi.fn(async () => {}),
  connectionListener: null as ((status: { status: string }) => void) | null,
  mode: "light",
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      create: (styles: object | ((theme: ReturnType<typeof current>) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(current())[String(key)] })
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles:
      (Component: React.ElementType) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, { ...props, ...uniProps?.(current()) }),
  };
});
vi.mock("./platform", () => ({ getClientPreviewBridge: () => fixture.bridge }));
vi.mock("expo-crypto", () => ({
  randomUUID: () => crypto.randomUUID(),
  getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
}));
vi.mock("@/features/diagnostics/error-history", () => ({ ViewerErrorHistorySection: () => null }));
vi.mock("@/features/app-development/app-preview", () => ({
  getStudioPreviewBridge: () => null,
  HostedRenderedViewer: () => null,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
vi.mock("@/desktop/daemon/desktop-daemon-transport", () => ({
  createDesktopDaemonTransportFactory: () => () => ({}),
  buildDesktopDaemonTransportUrl: () => "paseo+desktop://viewerdesktop?connectionId=app",
}));
vi.mock("@getpaseo/client/internal/daemon-client", () => ({
  DaemonRpcError: class DaemonRpcError extends Error {
    userMessage = "";
  },
  DaemonConnectionError: class DaemonConnectionError extends Error {
    code = "DAEMON_CONNECTION_LOST";
  },
  DaemonClient: class {
    getConnectionState = () => ({ status: "connected" });
    getConnectionRoute = () => ({ type: "relay", endpoint: "fixture-admitted-relay" });
    isConnected = true;
    connect = fixture.desktopConnect;
    close = fixture.desktopClose;
    getDesktopStatus = async () => ({
      availability: {
        available: true,
        protocol: "native",
        screens: [{ id: "screen", label: "Display 1" }],
      },
    });
    subscribeConnectionStatus = (listener: (status: { status: string }) => void) => {
      fixture.connectionListener = listener;
      return () => {
        fixture.connectionListener = null;
      };
    };
  },
}));
vi.mock("@/features/remote-desktop/whole-desktop/viewer", () => ({
  DesktopViewer: ({ onStop }: { onStop(): void }) => (
    <button type="button" onClick={onStop}>
      Leave desktop
    </button>
  ),
}));

let root: Root | null = null;
let container: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.clearAllMocks();
  fixture.mode = "light";
  fixture.connectionListener = null;
});

async function mount(allowed: boolean, width = 1440, additionalApp = false) {
  await page.viewport(width, 900);
  // A real raster asset travels through the same byte-only bridge as a host's app icon.
  const iconBytes = new Uint8Array(
    await (
      await fetch(new URL("../../../../assets/images/favicon-light.png", import.meta.url))
    ).arrayBuffer(),
  );
  const appIcon = {
    mimeType: "image/png" as const,
    data: btoa(Array.from(iconBytes, (byte) => String.fromCharCode(byte)).join("")),
  };
  const url = new URL("../../../../test-stubs/viewer-app.html", import.meta.url);
  url.hostname = `${"a".repeat(48)}.localhost`;
  fixture.bridge = {
    appIcon: vi.fn(async () => appIcon),
    connections: vi.fn(async () =>
      additionalApp
        ? [
            { connectionId: "app", label: "Concierge Planner" },
            { connectionId: "second", label: "Reading List" },
          ]
        : [{ connectionId: "app", label: "Concierge Planner" }],
    ),
    desktopEligibility: vi.fn(async ({ connectionId }: { connectionId: string }) => ({
      enabled: allowed && connectionId === "app",
    })),
    open: vi.fn(async () => ({
      viewerId: "viewer",
      url: url.href,
      partition: "amble-private-viewer",
    })),
    close: vi.fn(async () => {}),
    state: vi.fn(async () => ({ state: "ready" })),
  } as unknown as ClientPreviewBridge;
  container = document.createElement("div");
  Object.assign(container.style, {
    position: "fixed",
    inset: "0",
    display: "flex",
    flexDirection: "column",
    background: "#fafafa",
  });
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<ReceivedAppsScreen onManage={vi.fn()} />));
  await expect
    .element(page.getByRole("button", { name: "Open Concierge Planner", exact: true }))
    .toBeVisible();
  await expect
    .poll(
      () =>
        container!.querySelector<HTMLImageElement>('img[src^="data:image/png"]')?.naturalWidth ?? 0,
    )
    .toBeGreaterThan(0);
  return fixture.bridge;
}

test.each([320, 390, 1024, 1440])(
  "app-only fills %ipx surface with its menu trigger and no desktop disclosure",
  async (width) => {
    await mount(false, width);
    expect(container!.textContent).not.toMatch(/desktop/i);
    await page.screenshot({ path: `${CAPTURE_ROOT}/library-${width}.png` });
    await page.getByRole("button", { name: "Open Concierge Planner", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "App menu" })).toBeVisible();
    const frame = container!.querySelector("iframe")!;
    expect(frame).not.toBeNull();
    await expect.poll(() => Math.round(frame.getBoundingClientRect().height)).toBe(900);
    expect(Math.round(frame.getBoundingClientRect().width)).toBe(width);
    expect(container!.querySelector('[data-testid="private-client-status"]')).toBeNull();
    expect(container!.textContent).not.toMatch(/desktop|responsive|workspace|add host/i);
    await page.screenshot({
      path: `${CAPTURE_ROOT}/app-${width}.png`,
    });
  },
);

// The repository's browser harness stubs native bottom-sheet presentation. Compact
// layout is checked above; real sheet gestures/presentation require app/device acceptance.
test("app menu exposes reload and closes the lease on return to the library", async () => {
  const bridge = await mount(false);
  await page.getByRole("button", { name: "Open Concierge Planner", exact: true }).click();
  const button = page.getByRole("button", { name: "App menu" });
  await button.click();
  await expect
    .element(page.getByText("Open computer desktop", { exact: true }))
    .not.toBeInTheDocument();
  await expect.element(page.getByText("Reload app", { exact: true })).toBeVisible();
  // The entering animation is scheduled after the menu is measured and placed.
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await Promise.all(document.getAnimations().map((animation) => animation.finished));
  await expect
    .poll(
      () =>
        Array.from(document.querySelectorAll<HTMLImageElement>('img[src^="data:image/png"]')).find(
          (img) => img.getBoundingClientRect().width === 32,
        )?.naturalWidth ?? 0,
    )
    .toBeGreaterThan(0);
  await expect
    .poll(() => document.getAnimations().some((animation) => animation.playState === "running"))
    .toBe(false);
  await page.screenshot({
    path: `${CAPTURE_ROOT}/app-menu-1440.png`,
  });
  await page.getByText("Back to your apps", { exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Open Concierge Planner", exact: true }))
    .toBeVisible();
  expect(bridge.close).toHaveBeenCalledWith({ viewerId: "viewer" });
});

test.each([320, 1440])("legacy Viewer desktop grants stay app-only at %ipx", async (width) => {
  const bridge = await mount(true, width);
  expect(container!.textContent).not.toMatch(/desktop/i);
  expect(bridge.desktopEligibility).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Open Concierge Planner", exact: true }).click();
  const frame = container!.querySelector("iframe");
  expect(fixture.desktopConnect).not.toHaveBeenCalled();
  expect(container!.querySelector("iframe")).toBe(frame);
  // Compact native sheet presentation is stubbed by the shared browser harness.
  if (width >= 1000) {
    await page.getByRole("button", { name: "App menu" }).click();
    await expect
      .element(page.getByText("Open computer desktop", { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(page.getByText("Reload app", { exact: true })).toBeVisible();
    await page.getByText("Back to your apps", { exact: true }).click();
    expect(bridge.close).toHaveBeenCalledWith({ viewerId: "viewer" });
    await expect
      .element(page.getByRole("button", { name: "Open Concierge Planner", exact: true }))
      .toBeVisible();
  }
});

test("Viewer library with legacy desktop grants retains dark compact layout", async () => {
  fixture.mode = "dark";
  const bridge = await mount(true, 390);
  container!.style.background = "#131316";
  expect(container!.textContent).not.toMatch(/desktop/i);
  expect(bridge.desktopEligibility).not.toHaveBeenCalled();
  await page.screenshot({ path: `${CAPTURE_ROOT}/viewer-library-dark-390.png` });
});

test("revocation removes the running app surface and offers a return to the library", async () => {
  const bridge = await mount(false);
  await page.getByRole("button", { name: "Open Concierge Planner", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "App menu" })).toBeVisible();
  vi.mocked(bridge.state).mockResolvedValue({ state: "revoked", code: "PREVIEW_ACCESS_REVOKED" });
  await expect.poll(() => container!.querySelector("iframe")).toBeNull();
  const back = page.getByTestId("viewer-recovery-back");
  await expect.element(back).toBeVisible();
  await back.click();
  await expect
    .element(page.getByRole("button", { name: "Open Concierge Planner", exact: true }))
    .toBeVisible();
});

test("window focus never discovers Viewer desktops from legacy grants", async () => {
  const bridge = await mount(true);
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(bridge.desktopEligibility).not.toHaveBeenCalled();
  expect(fixture.desktopConnect).not.toHaveBeenCalled();
  expect(container!.textContent).not.toMatch(/desktop/i);
});
