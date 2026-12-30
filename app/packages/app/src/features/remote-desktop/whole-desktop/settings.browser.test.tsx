import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DesktopSettings } from "./settings";

const fixture = vi.hoisted(() => ({
  client: {
    getDesktopStatus: vi.fn(),
  },
  connected: true,
  supported: true,
}));

// The voice microphone has its own tests; it needs the app's settings and query providers.
// The elevated-input setting asks which daemon is local; these screens have no query client.
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => false,
  useLocalDaemonServerId: () => null,
}));
vi.mock("@/features/remote-desktop/agent-voice", () => ({
  AgentVoiceOverlay: () => null,
  AgentVoiceSettingRow: () => null,
  useViewerAgentContext: () => null,
}));
// The viewer switches have their own tests; they need the app's settings and query providers.
vi.mock("./viewer-switches", () => ({ DesktopViewerSwitches: () => null }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: () => null,
    subscribe: () => () => {},
    getClient: () => null,
  }),
  isHostRuntimeConnected: () => true,
  useHostRuntimeClient: () => fixture.client,
  useHosts: () => [],
  useHostRuntimeConnectionStatus: () => (fixture.connected ? "online" : "offline"),
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => fixture.supported,
  useHostFeatureAvailability: () => fixture.supported,
}));
vi.mock("@/features/host-presence/update-notices/standing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/host-presence/update-notices/standing")>()),
  // A computer that answered without the feature is outdated; one that is offline is not.
  useHostOutdatedFor: () => fixture.connected && !fixture.supported,
}));

// The card asks whether this computer is the local one, which reads through the app's queries.
const queries = new QueryClient();
function inApp(node: ReactElement) {
  return <QueryClientProvider client={queries}>{node}</QueryClientProvider>;
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.clearAllMocks();
  fixture.connected = true;
  fixture.supported = true;
});

test("native screen leads and no external gateway setup is offered", async () => {
  fixture.client.getDesktopStatus.mockResolvedValue({
    availability: { available: true, protocol: "native", busy: false },
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(inApp(<DesktopSettings serverId="host-1" />)));

  await expect.element(page.getByText("Remote Desktop", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("Ready. View and control this computer's screen."))
    .toBeVisible();
  await expect.element(page.getByText("External RDP/VNC gateway")).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Open Remote Desktop" }))
    .not.toBeInTheDocument();
});

test("readiness covers permission, missing source, offline, and older host states", async () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  for (const [reason, message] of [
    ["access-denied", "Ask someone with Full Access for desktop access"],
    ["platform-unsupported", "Screen sharing is unavailable"],
    ["host-offline", "This computer is offline"],
  ]) {
    fixture.client.getDesktopStatus.mockResolvedValueOnce({
      availability: { available: false, protocol: null, reason },
    });
    await act(async () => root!.render(inApp(<DesktopSettings key={reason} serverId="host-1" />)));
    await expect.element(page.getByText(message, { exact: false })).toBeVisible();
  }
  for (const [nativeHostState, message] of [
    ["disconnected", "Screen sharing is off on this computer"],
    ["no-screens", "No screen is available to share"],
  ]) {
    fixture.client.getDesktopStatus.mockResolvedValueOnce({
      availability: { available: false, protocol: null, reason: "not-configured", nativeHostState },
    });
    await act(async () =>
      root!.render(inApp(<DesktopSettings key={nativeHostState} serverId="host-1" />)),
    );
    await expect.element(page.getByText(message, { exact: false })).toBeVisible();
  }
  fixture.client.getDesktopStatus.mockResolvedValueOnce({
    availability: {
      available: false,
      protocol: null,
      reason: "not-configured",
      virtualDisplay: {
        state: "setup-required",
        reason: "permission-required",
        modes: [],
        maxDisplays: 1,
      },
    },
  });
  await act(async () =>
    root!.render(inApp(<DesktopSettings key="permission" serverId="host-1" />)),
  );
  await expect
    .element(page.getByText("Screen Recording permission is needed", { exact: false }))
    .toBeVisible();
  fixture.supported = false;
  await act(async () => root!.render(inApp(<DesktopSettings key="older" serverId="host-1" />)));
  await expect
    .element(page.getByText("This computer uses an older version", { exact: false }))
    .toBeVisible();
  fixture.supported = true;
  fixture.connected = false;
  await act(async () => root!.render(inApp(<DesktopSettings key="offline" serverId="host-1" />)));
  await expect
    .element(page.getByText("Connect to this computer to check its screen."))
    .toBeVisible();
});
