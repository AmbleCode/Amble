import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ViewerDesktopSection } from "./viewer-desktop";

// No admitted HostRuntime client belongs to this private viewer fixture.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  useHosts: () => [],
}));
const fixture = vi.hoisted(() => ({
  connectionListener: null as null | ((status: { status: string }) => void),
  connect: vi.fn(async () => undefined),
  close: vi.fn(async () => undefined),
  status: vi.fn(async () => ({
    availability: {
      available: true,
      protocol: "native",
      screens: [{ id: "screen", label: "Display 1" }],
    },
  })),
}));
vi.mock("@getpaseo/client/internal/daemon-client", () => ({
  DictationStreamError: class DictationStreamError extends Error {},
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
    connect = fixture.connect;
    close = fixture.close;
    getDesktopStatus = fixture.status;
    subscribeConnectionStatus = (listener: (status: { status: string }) => void) => {
      fixture.connectionListener = listener;
      listener({ status: "connected" });
      return () => {
        fixture.connectionListener = null;
      };
    };
  },
}));
vi.mock("@/desktop/daemon/desktop-daemon-transport", () => ({
  createDesktopDaemonTransportFactory: () => () => ({}),
  buildDesktopDaemonTransportUrl: () => "paseo+desktop://viewerdesktop?connectionId=allowed",
}));
vi.mock("@/features/remote-desktop/whole-desktop/viewer", () => ({
  DesktopViewer: ({ title, onStop }: { title: string; onStop(): void }) => (
    <div>
      Viewing {title}
      <button type="button" onClick={onStop}>
        Stop
      </button>
    </div>
  ),
}));

let root: Root | null = null;
let mount: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  mount?.remove();
  root = null;
  mount = null;
  fixture.connect.mockClear();
  fixture.close.mockClear();
  fixture.status.mockClear();
  fixture.connect.mockResolvedValue(undefined);
  fixture.status.mockResolvedValue({
    availability: {
      available: true,
      protocol: "native",
      screens: [{ id: "screen", label: "Display 1" }],
    },
  });
});

test("shows only explicitly granted desktops and closes the isolated client", async () => {
  mount = document.createElement("div");
  document.body.append(mount);
  root = createRoot(mount);
  const bridge = {
    connections: vi.fn(async () => [
      { connectionId: "allowed", label: "Studio" },
      { connectionId: "app-only", label: "Shared app" },
    ]),
    desktopEligibility: vi.fn(async ({ connectionId }: { connectionId: string }) => ({
      enabled: connectionId === "allowed",
    })),
  };
  await act(async () => renderDesktop(bridge));
  await expect
    .element(page.getByRole("button", { name: "Open Studio remote desktop" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Open Shared app remote desktop" }))
    .not.toBeInTheDocument();
  for (const width of [1180, 390]) {
    await page.viewport(width, 844);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/viewer-desktop/viewer-desktop-${width}.png`,
    });
  }
  await page.getByRole("button", { name: "Open Studio remote desktop" }).click();
  await expect.element(page.getByText("Viewing Studio")).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();
  expect(fixture.close).toHaveBeenCalled();
});

test("names a denied host policy instead of treating it as an offline computer", async () => {
  fixture.connect.mockRejectedValueOnce(new Error("DESKTOP_ACCESS_DENIED"));
  mount = document.createElement("div");
  document.body.append(mount);
  root = createRoot(mount);
  const bridge = {
    connections: async () => [{ connectionId: "allowed", label: "Studio" }],
    desktopEligibility: async () => ({ enabled: true }),
  };
  await act(async () => renderDesktop(bridge));
  await page.getByRole("button", { name: "Open Studio remote desktop" }).click();
  await expect.element(page.getByText(/host has turned off viewer desktop access/)).toBeVisible();
});

test("explains when a granted host has no native screen", async () => {
  fixture.status.mockResolvedValueOnce({
    availability: { available: false, protocol: null, screens: [] },
  } as never);
  mount = document.createElement("div");
  document.body.append(mount);
  root = createRoot(mount);
  const bridge = {
    connections: async () => [{ connectionId: "allowed", label: "Studio" }],
    desktopEligibility: async () => ({ enabled: true }),
  };
  await act(async () => renderDesktop(bridge));
  await page.getByRole("button", { name: "Open Studio remote desktop" }).click();
  await expect.element(page.getByText(/no native desktop screen available/)).toBeVisible();
});

test.each(["checking", "denied", "failed", "list-failed", "unsupported"])(
  "does not disclose desktop sharing when access is %s",
  async (mode) => {
    mount = document.createElement("div");
    document.body.append(mount);
    root = createRoot(mount);
    const bridge = {
      connections: vi.fn(async () => {
        if (mode === "list-failed") throw new Error("offline");
        return [{ connectionId: "app", label: "Concierge Planner" }];
      }),
      ...(mode === "unsupported"
        ? {}
        : {
            desktopEligibility: vi.fn(async () => {
              if (mode === "checking") return new Promise<{ enabled: boolean }>(() => {});
              if (mode === "failed") throw new Error("offline");
              return { enabled: false };
            }),
          }),
    };
    await act(async () => renderDesktop(bridge));
    expect(mount.textContent).toBe("");
    expect(mount.querySelector('[aria-label*="desktop"]')).toBeNull();
    expect(fixture.connect).not.toHaveBeenCalled();
  },
);

test("removes a revoked desktop after its connection ends", async () => {
  mount = document.createElement("div");
  document.body.append(mount);
  root = createRoot(mount);
  let allowed = true;
  const bridge = {
    connections: async () => [{ connectionId: "app", label: "Concierge Planner" }],
    desktopEligibility: vi.fn(async () => ({ enabled: allowed })),
  };
  await act(async () => renderDesktop(bridge));
  await page.getByRole("button", { name: "Open Concierge Planner remote desktop" }).click();
  await expect.element(page.getByText("Viewing Concierge Planner")).toBeVisible();
  allowed = false;
  await act(async () => fixture.connectionListener?.({ status: "disconnected" }));
  await expect.element(page.getByText("Viewing Concierge Planner")).not.toBeInTheDocument();
  expect(mount.textContent).toBe("");
  expect(fixture.close).toHaveBeenCalled();
});

function renderDesktop(bridge: unknown) {
  root!.render(<ViewerDesktopSection bridge={bridge as never} />);
}
