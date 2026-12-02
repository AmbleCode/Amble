import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import { RemoteDesktopSection } from "./desktop";
import { RemoteAppsSection } from "./launcher";
import { DesktopEntry } from "../whole-desktop/entry.native";

const rendered: Array<{ container: HTMLDivElement; root: Root }> = [];
afterEach(async () => {
  for (const { root, container } of rendered.splice(0)) {
    await act(async () => root.unmount());
    container.remove();
  }
});

const fixture = vi.hoisted(() => {
  const state = {
    supported: true,
    engine: true,
    connected: true,
    connection: { type: "directTcp", endpoint: "192.168.1.9:6767" } as unknown,
    availability: { available: true, protocol: "rdp", reason: null } as StreamDesktopAvailability,
    getStatus: vi.fn() as (input?: unknown) => Promise<unknown>,
    open: vi.fn(),
    push: vi.fn(),
    list: vi.fn(),
    client: undefined as unknown as {
      getDesktopStatus(input?: unknown): Promise<unknown>;
      listStreamApps(): Promise<unknown>;
    },
  };
  // A stable client identity keeps the section's probe effect from looping.
  state.client = {
    getDesktopStatus: (input?: unknown) => state.getStatus(input),
    listStreamApps: () => state.list(),
  };
  return state;
});

vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_serverId: string, feature: string) =>
    feature === "streamRemoteApp" ? fixture.engine : fixture.supported,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeSnapshot: () => ({ activeConnection: fixture.connection }),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: fixture.push }) }));
vi.mock("@/features/remote-desktop/remote-app", async () => import("./desktop"));
// Exercise the actual entry with the individual-app policy enabled, as on iOS.
vi.mock("./policy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./policy")>()),
  REMOTE_APP_LAN_ONLY_ON_APPLE: true,
  REMOTE_APP_IOS_V1_DISABLED: true,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    withUnistyles: (component: unknown) => component,
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});

beforeEach(() => {
  fixture.supported = true;
  fixture.engine = true;
  fixture.connected = true;
  fixture.connection = { type: "directTcp", endpoint: "192.168.1.9:6767" };
  fixture.availability = { available: true, protocol: "rdp", reason: null };
  fixture.getStatus = vi.fn(async () => ({
    requestId: "status-1",
    availability: fixture.availability,
  })) as unknown as typeof fixture.getStatus;
  fixture.open.mockClear();
  fixture.push.mockClear();
  fixture.list.mockClear();
});

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  rendered.push({ container, root });
  await act(async () => {
    root.render(element);
  });
  await act(async () => {});
  return { container, root };
}

test("explains an unsupported host instead of rendering a dead control", async () => {
  fixture.supported = false;
  const { container, root } = await render(
    <RemoteDesktopSection serverId="srv-local" onOpen={fixture.open} />,
  );
  expect(container.querySelector('[data-testid="remote-desktop-section"]')).not.toBeNull();
  await expect.element(page.getByText(/isn't available on this computer's host/)).toBeVisible();
  expect(page.getByLabelText("Start Remote Desktop").elements()).toHaveLength(0);
  expect(fixture.getStatus).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test("starts the desktop with the host-reported protocol and least-privilege grant", async () => {
  fixture.availability = { available: true, protocol: "rdp", reason: null };
  const { root } = await render(
    <RemoteDesktopSection serverId="srv-local" onOpen={fixture.open} />,
  );
  await expect.element(page.getByText("RDP")).toBeVisible();
  await page.getByLabelText("Start Remote Desktop").click();
  expect(fixture.open).toHaveBeenCalledWith({ protocol: "rdp", grant: "desktop-view" });
  await act(async () => root.unmount());
});

test("re-checks the host once its capture engine registers after the first status", async () => {
  fixture.engine = false;
  fixture.availability = {
    available: false,
    protocol: null,
    reason: null,
    nativeHostState: "disconnected",
  };
  const { root } = await render(
    <RemoteDesktopSection serverId="srv-local" onOpen={fixture.open} />,
  );
  await expect.element(page.getByText(/capture is reconnecting/)).toBeVisible();

  fixture.engine = true;
  fixture.availability = {
    available: true,
    protocol: "native",
    reason: null,
    nativeHostState: "registered",
  };
  await act(async () => {
    root.render(<RemoteDesktopSection serverId="srv-local" onOpen={fixture.open} />);
  });
  await expect.element(page.getByText("NATIVE")).toBeVisible();
  expect(fixture.getStatus).toHaveBeenCalledTimes(2);
  await act(async () => root.unmount());
});

test("reports an absent gateway with its reason", async () => {
  fixture.availability = { available: false, protocol: null, reason: "guacd-missing" };
  const { container, root } = await render(
    <RemoteDesktopSection serverId="srv-local" onOpen={fixture.open} />,
  );
  await expect.element(page.getByText(/remote desktop service is not running/)).toBeVisible();
  expect(container.querySelector('[data-testid="remote-desktop-unavailable"]')).not.toBeNull();
  expect(page.getByLabelText("Start Remote Desktop").elements()).toHaveLength(0);
  await act(async () => root.unmount());
});

test.each([
  { type: "relay", endpoint: "relay.lyrestudio.net" },
  { type: "remoteSsh", endpoint: "host.example.com" },
  { type: "directTcp", endpoint: "203.0.113.7:6767" },
  { type: "directTcp", endpoint: "192.168.1.9:6767" },
])("iOS whole-desktop entry checks host access over $type at $endpoint", async (connection) => {
  fixture.connection = connection;
  fixture.availability = { available: true, protocol: "native", reason: null };
  const { root } = await render(
    <RemoteDesktopSection serverId="srv-local" onOpen={fixture.open} />,
  );
  await expect.element(page.getByText("NATIVE")).toBeVisible();
  expect(fixture.getStatus).toHaveBeenCalledTimes(1);
  expect(page.getByText(/only over your local network/).elements()).toHaveLength(0);
  await page.getByLabelText("Start Remote Desktop").click();
  expect(fixture.open).toHaveBeenCalledWith({ protocol: "native", grant: "desktop-view" });
  await act(async () => root.unmount());
});

test("the native desktop entry opens the protected route from an iOS relay connection", async () => {
  fixture.connection = { type: "relay" };
  fixture.availability = { available: true, protocol: "native", reason: null };
  const { root } = await render(<DesktopEntry serverId="srv-relay" />);
  await page.getByLabelText("Start Remote Desktop").click();
  expect(fixture.push).toHaveBeenCalledWith({
    pathname: "/remote-desktop",
    params: { serverId: "srv-relay" },
  });
  await act(async () => root.unmount());
});

test("an iOS relay desktop still reports host denial without offering Start", async () => {
  fixture.connection = { type: "relay" };
  fixture.availability = { available: false, protocol: null, reason: "access-denied" };
  const { root } = await render(
    <RemoteDesktopSection serverId="srv-relay" onOpen={fixture.open} />,
  );
  await expect
    .element(page.getByText("This device does not have access to this host's desktop."))
    .toBeVisible();
  expect(fixture.getStatus).toHaveBeenCalledTimes(1);
  expect(page.getByLabelText("Start Remote Desktop").elements()).toHaveLength(0);
  expect(fixture.open).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test("iOS relay offers whole desktop while explaining the separate individual-app release limit", async () => {
  await page.viewport(390, 700);
  fixture.connection = { type: "relay" };
  fixture.availability = { available: true, protocol: "native", reason: null };
  const { container } = await render(
    <>
      <RemoteDesktopSection serverId="srv-relay" onOpen={fixture.open} />
      <RemoteAppsSection serverId="srv-relay" onOpen={fixture.open} quickAccess />
    </>,
  );
  container.style.cssText =
    "width:390px;max-width:100%;background:#171717;padding:16px;box-sizing:border-box";
  await expect.element(page.getByLabelText("Start Remote Desktop")).toBeVisible();
  await expect
    .element(page.getByText(/Individual app streaming is unavailable on iPhone and iPad/))
    .toBeVisible();
  expect(container.textContent).toContain("Whole desktop supports local and relay connections.");
  expect(container.textContent).not.toContain("Remote Desktop works only over your local network");
  expect(fixture.list).not.toHaveBeenCalled();
  await page.screenshot({
    path: "../../../../.vitest-screenshots/ios-relay-desktop-and-app-limit-390.png",
  });
});

test.each([390, 1100])("iOS relay desktop entry stays readable at %i px", async (width) => {
  await page.viewport(width, 700);
  fixture.connection = { type: "relay" };
  fixture.availability = { available: true, protocol: "native", reason: null };
  const { container } = await render(
    <RemoteDesktopSection
      serverId="srv-relay"
      computerName="Studio computer with a long name"
      onOpen={fixture.open}
    />,
  );
  container.style.cssText = `width:${width}px;max-width:100%;background:#171717;padding:16px;box-sizing:border-box`;
  await expect.element(page.getByLabelText("Start Remote Desktop")).toBeVisible();
  expect(container.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    path: `../../../../.vitest-screenshots/ios-relay-desktop-entry-${width}.png`,
  });
});

test("shows no start control while no app-side desktop viewer ships", async () => {
  const { root } = await render(<RemoteDesktopSection serverId="srv-local" />);
  await expect.element(page.getByText(/This app build can't open it yet/)).toBeVisible();
  expect(page.getByLabelText("Start Remote Desktop").elements()).toHaveLength(0);
  await act(async () => root.unmount());
});

test.each([
  { name: "unsupported", supported: false, connected: true, reason: null },
  { name: "offline", supported: true, connected: false, reason: null },
  { name: "denied", supported: true, connected: true, reason: "access-denied" },
  { name: "unconfigured", supported: true, connected: true, reason: "not-configured" },
] as const)("Open App omits an $name desktop", async ({ supported, connected, reason }) => {
  fixture.supported = supported;
  fixture.connected = connected;
  if (reason) fixture.availability = { available: false, protocol: null, reason };
  const { container, root } = await render(
    <RemoteDesktopSection
      serverId="srv-local"
      onOpen={fixture.open}
      launcherOnly
      computerName="Studio Mac"
    />,
  );
  expect(container.querySelector('[data-testid="remote-desktop-section"]')).toBeNull();
  expect(page.getByText(/Studio Mac/).elements()).toHaveLength(0);
  await act(async () => root.unmount());
});

test("Open App offers only the host-approved, ready desktop and names its computer", async () => {
  const { root } = await render(
    <RemoteDesktopSection
      serverId="srv-local"
      onOpen={fixture.open}
      launcherOnly
      computerName="Studio Mac"
    />,
  );
  await expect.element(page.getByText("Remote Desktop · Studio Mac")).toBeVisible();
  await page.getByLabelText("Start Remote Desktop").click();
  expect(fixture.open).toHaveBeenCalledWith({ protocol: "rdp", grant: "desktop-view" });
  await act(async () => root.unmount());
});
