import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { useBrowserStore } from "@/desktop/browser/store";
import { RemoteStudioSession } from "./remote-studio";
import { getPreviewSessionFailure, waitForPreviewDocument } from "./readiness";
import { RetainedPanelActivity } from "@/components/retained-panel";

const connection = vi.hoisted(() => ({ connected: true }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => connection.connected,
}));
vi.mock("lucide-react-native", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  WifiOff: () => null,
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    onPress,
    children,
    testID,
  }: {
    onPress(): void;
    children: React.ReactNode;
    testID?: string;
  }) => (
    <button type="button" onClick={onPress} data-testid={testID}>
      {children}
    </button>
  ),
}));

const addHost = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@/hosts/add-host", () => ({ useAddHost: () => addHost.open }));
const accountPairing = vi.hoisted(() => ({ offered: false, pair: vi.fn() }));
vi.mock("./account-pairing", () => ({
  useAccountPairing: (_serverId: string, enabled: boolean, onPaired?: () => void) =>
    accountPairing.offered && enabled
      ? {
          pairing: false,
          failure: null,
          pair: () => {
            accountPairing.pair();
            onPaired?.();
          },
        }
      : null,
}));

const target = { serverId: "host", workspaceId: "project", scriptName: "preview" };

function createCountdownBridge(deadline: number) {
  return {
    open: vi
      .fn()
      .mockResolvedValue({ viewerId: "hidden-viewer", url: "about:blank", partition: "private" }),
    state: vi.fn().mockResolvedValue({ state: "ready", idleDeadlineAt: deadline }),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

test.each(["parent", "session"])(
  "hidden %s pauses countdown rendering but retains lease checks and revocation",
  async (hiddenOwner) => {
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const deadline = Date.now() + 30000;
    const idleBridge = createCountdownBridge(deadline);
    const render = (visible: boolean) =>
      root.render(
        <RetainedPanelActivity active={hiddenOwner === "parent" ? visible : true}>
          <RemoteStudioSession
            active={hiddenOwner === "session" ? visible : true}
            target={target}
            browserId={browserId}
            bridge={idleBridge}
          >
            <div>App</div>
          </RemoteStudioSession>
        </RetainedPanelActivity>,
      );
    try {
      await act(async () => render(true));
      const initial = container.textContent;
      await act(async () => render(false));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(container.textContent).toBe(initial);
      expect(idleBridge.state.mock.calls.length).toBeGreaterThanOrEqual(4);
      await act(async () => render(true));
      expect(container.textContent).not.toBe(initial);
      expect(idleBridge.open).toHaveBeenCalledTimes(1);
      await act(async () => render(false));
      idleBridge.state.mockResolvedValue({ state: "disconnected", code: "PREVIEW_ACCESS_REVOKED" });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(getPreviewSessionFailure(browserId)).toBe("PREVIEW_ACCESS_REVOKED");
      expect(idleBridge.close).toHaveBeenCalledWith({ viewerId: "hidden-viewer" });
      expect(useBrowserStore.getState().browsersById[browserId]).toBeUndefined();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  },
);
const linkedTarget = { ...target, initialPath: "/docs/guide.html?q=one#setup" };

function createStoppedBridge(stopped: { state: string; code?: string }) {
  return {
    open: vi
      .fn()
      .mockResolvedValueOnce({
        viewerId: "stopped-viewer",
        url: "about:blank",
        partition: "private",
      })
      .mockResolvedValue({
        viewerId: "restarted-viewer",
        url: "about:blank",
        partition: "private",
      }),
    state: vi.fn().mockResolvedValueOnce(stopped).mockResolvedValue({ state: "ready" }),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

const reconnectBridge = {
  open: vi
    .fn()
    .mockRejectedValueOnce(new Error("PREVIEW_DISCONNECTED"))
    .mockResolvedValue({ viewerId: "reconnected", url: "about:blank", partition: "private" }),
  state: vi.fn().mockResolvedValue({ state: "ready" }),
  close: vi.fn().mockResolvedValue(undefined),
};
const linkedBridge = {
  open: vi.fn().mockResolvedValue({
    viewerId: "linked",
    url: "http://fixture.localhost:9000",
    partition: "private",
  }),
  state: vi.fn().mockResolvedValue({ state: "ready" }),
  close: vi.fn().mockResolvedValue(undefined),
};

function createIdleBridge() {
  let stopFailed = true;
  return {
    open: vi.fn(async () => ({
      viewerId: "idle-viewer",
      url: "http://fixture.localhost:9000",
      partition: "amble-private-viewer",
    })),
    state: vi.fn(async () => ({
      state: "ready",
      idleDeadlineAt: stopFailed ? Date.now() - 1000 : Date.now() + 300_000,
      idleStopFailed: stopFailed,
    })),
    keepRunning: vi.fn(async () => {
      stopFailed = false;
      return { idleDeadlineAt: Date.now() + 300_000 };
    }),
    close: vi.fn(async () => {}),
  };
}

test.each([{ state: "stopped" }, { state: "disconnected", code: "PREVIEW_APP_STOPPED" }])(
  "a host-confirmed app stop shows Start app without an error code: %j",
  async (stopped) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const stoppedBridge = createStoppedBridge(stopped);
    try {
      await act(async () =>
        root.render(
          <RemoteStudioSession target={target} browserId={browserId} bridge={stoppedBridge}>
            <div>Restarted app</div>
          </RemoteStudioSession>,
        ),
      );
      await expect.element(page.getByText("App stopped", { exact: true })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Start app" })).toBeVisible();
      expect(container.textContent).not.toContain("PREVIEW_");
      expect(getPreviewSessionFailure(browserId)).toBe("PREVIEW_APP_STOPPED");
      expect(stoppedBridge.close).toHaveBeenCalledWith({ viewerId: "stopped-viewer" });
      expect(useBrowserStore.getState().browsersById[browserId]).toBeUndefined();
      await page.getByRole("button", { name: "Start app" }).click();
      await expect.element(page.getByText("Restarted app", { exact: true })).toBeVisible();
      expect(stoppedBridge.open).toHaveBeenCalledTimes(2);
      expect(getPreviewSessionFailure(browserId)).toBeUndefined();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("saved preview recovers when authenticated host control reconnects", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = () =>
    root.render(
      <RemoteStudioSession target={target} browserId={browserId} bridge={reconnectBridge}>
        <div>Recovered preview</div>
      </RemoteStudioSession>,
    );
  try {
    connection.connected = false;
    await act(async () => render());
    await expect.element(page.getByTestId("remote-studio-retry")).toBeVisible();
    connection.connected = true;
    await act(async () => render());
    await expect.element(page.getByText("Recovered preview", { exact: true })).toBeVisible();
    expect(reconnectBridge.open).toHaveBeenCalledTimes(2);
  } finally {
    connection.connected = true;
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
  expect(reconnectBridge.close).toHaveBeenCalledWith({ viewerId: "reconnected" });
});

test("a localhost deep link loads its page through the admitted viewer origin", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <RemoteStudioSession target={linkedTarget} browserId={browserId} bridge={linkedBridge}>
          <div>Linked app</div>
        </RemoteStudioSession>,
      ),
    );
    await expect.element(page.getByText("Linked app", { exact: true })).toBeVisible();
    expect(linkedBridge.open).toHaveBeenCalledWith({
      serverId: "host",
      target: { workspaceId: "project", scriptName: "preview" },
      browserId,
    });
    expect(useBrowserStore.getState().browsersById[browserId].url).toBe(
      "http://fixture.localhost:9000/docs/guide.html?q=one#setup",
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
  expect(linkedBridge.close).toHaveBeenCalledWith({ viewerId: "linked" });
});
const bridge = {
  open: vi.fn().mockRejectedValueOnce(new Error("PREVIEW_PAID_REQUIRED")).mockResolvedValue({
    viewerId: "viewer",
    url: "http://fixture.localhost:9000",
    partition: "amble-private-viewer",
  }),
  state: vi.fn().mockResolvedValue({ state: "ready" }),
  close: vi.fn().mockResolvedValue(undefined),
};

const blockedBridge = {
  open: vi.fn().mockResolvedValue({
    viewerId: "viewer",
    url: "http://fixture.localhost:9000",
    partition: "amble-private-viewer",
  }),
  state: vi.fn().mockResolvedValue({ state: "ready", code: "PREVIEW_POPUP_BLOCKED" }),
  close: vi.fn().mockResolvedValue(undefined),
};

test("a lease denial reaches the launcher waiter, and retry and unmount clear it", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <RemoteStudioSession target={target} browserId={browserId} bridge={bridge}>
          <div>Private app</div>
        </RemoteStudioSession>,
      ),
    );
    expect(useBrowserStore.getState().browsersById[browserId]).toBeUndefined();
    const sleep = vi.fn();
    await expect(
      waitForPreviewDocument({
        read: () => useBrowserStore.getState().browsersById[browserId],
        readFailure: () => getPreviewSessionFailure(browserId),
        isActive: () => true,
        sleep,
      }),
    ).rejects.toThrow("PREVIEW_PAID_REQUIRED");
    expect(sleep).not.toHaveBeenCalled();
    await page.getByTestId("remote-studio-retry").click();
    await expect.element(page.getByText("Private app", { exact: true })).toBeVisible();
    expect(getPreviewSessionFailure(browserId)).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
  expect(getPreviewSessionFailure(browserId)).toBeUndefined();
  expect(useBrowserStore.getState().browsersById[browserId]).toBeUndefined();
  expect(bridge.close).toHaveBeenCalledWith({ viewerId: "viewer" });
});

test("a blocked sign-in popup shows an explicit notice over the rendered app", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <RemoteStudioSession target={target} browserId={browserId} bridge={blockedBridge}>
          <div>Private app</div>
        </RemoteStudioSession>,
      ),
    );
    await expect.element(page.getByTestId("remote-studio-popup-blocked")).toBeVisible();
    await expect.element(page.getByText(/configure an app-owned sign-in helper/)).toBeVisible();
    await expect.element(page.getByText("Private app", { exact: true })).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("a failed idle stop keeps private Studio open and permits Keep running", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const idleBridge = createIdleBridge();
  try {
    await act(async () =>
      root.render(
        <RemoteStudioSession target={target} browserId={browserId} bridge={idleBridge}>
          <div>Private app</div>
        </RemoteStudioSession>,
      ),
    );
    await expect.element(page.getByText(/Automatic app stop failed/)).toBeVisible();
    await expect.element(page.getByText("Private app", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Keep running" }).click();
    expect(idleBridge.keepRunning).toHaveBeenCalledWith({ viewerId: "idle-viewer" });
    await expect.element(page.getByText(/Automatic app stop failed/)).not.toBeInTheDocument();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
  expect(idleBridge.close).toHaveBeenCalledWith({ viewerId: "idle-viewer" });
});

test.each([
  ["PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE", "Pair with the host computer"],
  ["PREVIEW_FULL_ACCESS_REQUIRED", "Full Access needed"],
  ["PREVIEW_PAIRING_REFUSED", "Pair again"],
])("%s names its cause and opens pairing", async (code, heading) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  addHost.open.mockClear();
  const pairBridge = {
    open: vi.fn().mockRejectedValue(new Error(`Error invoking remote method: Error: ${code}`)),
    state: vi.fn(),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <RemoteStudioSession target={target} browserId={browserId} bridge={pairBridge}>
          <div>App</div>
        </RemoteStudioSession>,
      ),
    );
    await expect.element(page.getByTestId("remote-studio-heading")).toHaveTextContent(heading);
    await page.getByTestId("remote-studio-pair").click();
    expect(addHost.open).toHaveBeenCalledTimes(1);
    await act(async () => {
      await page.getByTestId("remote-studio-retry").click();
    });
    expect(pairBridge.open).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    useBrowserStore.getState().removeBrowser(browserId);
    vi.unstubAllGlobals();
  }
});

test("a computer the account lists pairs from the preview with one button", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  accountPairing.offered = true;
  accountPairing.pair.mockClear();
  const pairBridge = {
    open: vi
      .fn()
      .mockRejectedValueOnce(new Error("PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE"))
      .mockResolvedValue({ viewerId: "viewer", url: "about:blank", partition: "private" }),
    state: vi.fn().mockResolvedValue({ state: "ready" }),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <RemoteStudioSession target={target} browserId={browserId} bridge={pairBridge}>
          <div>Paired app</div>
        </RemoteStudioSession>,
      ),
    );
    await act(async () => {
      await page.getByTestId("remote-studio-pair-account").click();
    });
    expect(accountPairing.pair).toHaveBeenCalledTimes(1);
    await expect.element(page.getByText("Paired app")).toBeInTheDocument();
    expect(pairBridge.open).toHaveBeenCalledTimes(2);
  } finally {
    accountPairing.offered = false;
    await act(async () => root.unmount());
    container.remove();
    useBrowserStore.getState().removeBrowser(browserId);
    vi.unstubAllGlobals();
  }
});
