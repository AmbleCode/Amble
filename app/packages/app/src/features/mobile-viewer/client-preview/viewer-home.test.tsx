/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ViewerHome } from "./viewer-home";
import { useAppLibraryPins, useAppLibraryRecents } from "./app-library-pins";
import type { ClientPreviewBridge } from "./contracts";
const phone = vi.hoisted(() => ({ platform: "web" }));
const forgetConfirmation = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: forgetConfirmation.ask }));
vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native")>();
  return {
    ...actual,
    Platform: {
      ...actual.Platform,
      get OS() {
        return phone.platform;
      },
    },
  };
});
vi.mock("./shared-simulator", () => ({
  SharedSimulator: ({ connectionId, onClose }: { connectionId: string; onClose(): void }) => (
    <div data-testid="shared-simulator">
      {connectionId}
      <button type="button" onClick={onClose}>
        Close simulator
      </button>
    </div>
  ),
}));
vi.mock("./viewer-recovery", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./viewer-recovery")>();
  return {
    ...actual,
    ViewerRecoveryNotice: ({
      state,
      onReconnect,
      onBackToApps,
    }: {
      state: { kind: string };
      onReconnect?: () => void;
      onBackToApps: () => void;
    }) => (
      <div data-testid="viewer-recovery">
        {state.kind}
        {onReconnect ? (
          <button type="button" onClick={onReconnect}>
            reconnect
          </button>
        ) : null}
        <button type="button" data-testid="viewer-recovery-back" onClick={onBackToApps}>
          back
        </button>
      </div>
    ),
  };
});
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: React.PropsWithChildren<{
    onPress(): void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }>) => (
    <button type="button" aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/features/diagnostics/error-history", () => ({
  ViewerErrorHistorySection: ({ connections }: { connections?: { connectionId: string }[] }) => (
    <div data-testid="viewer-error-history">
      {connections?.map((connection) => connection.connectionId).join(",") ?? ""}
    </div>
  ),
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  phone.platform = "web";
  forgetConfirmation.ask.mockReset();
  forgetConfirmation.ask.mockResolvedValue(true);
  // Pin and recents are client-local preferences that persist between renders; a test that
  // inherits them would be asserting another test's library order.
  useAppLibraryPins.setState({ pinnedConnectionIds: [] });
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
});
afterEach(cleanup);

function withForgetConnection(
  bridge: ReturnType<typeof fixture>,
  forgetConnection: NonNullable<ClientPreviewBridge["forgetConnection"]>,
) {
  return { ...bridge, forgetConnection };
}

it("forgets only the selected saved app and keeps sibling, Owner return, pins and query", async () => {
  const bridge = fixture(9);
  let saved = (await bridge.connections()).map((app) =>
    Object.assign({}, app, { appOnly: true as const }),
  );
  bridge.connections.mockImplementation(async () => saved);
  const forget = vi.fn(async (id: string) => {
    saved = saved.filter((app) => app.connectionId !== id);
  });
  const api = withForgetConnection(bridge, forget);
  useAppLibraryPins.setState({ pinnedConnectionIds: ["app-1"] });
  const back = vi.fn();
  const view = render(<ViewerHome bridge={api} onManage={noop} onBackToProjects={back} />);
  const query = await view.findByRole("textbox", { name: "Search shared apps" });
  fireEvent.change(query, { target: { value: "App" } });
  fireEvent.click(view.getByTestId("shared-app-app-0-menu"));
  fireEvent.click(view.getByTestId("shared-app-app-0-menu-forget"));
  await waitFor(() => expect(view.queryByTestId("shared-app-app-0")).toBeNull());
  expect(forget).toHaveBeenCalledExactlyOnceWith("app-0");
  expect((query as HTMLInputElement).value).toBe("App");
  expect(view.getByTestId("shared-app-app-1-pin")).toBeTruthy();
  expect(useAppLibraryPins.getState().pinnedConnectionIds).toEqual(["app-1"]);
  expect(bridge.hostState).not.toHaveBeenCalled();
  expect(bridge.revoke).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Back to Projects" }));
  expect(back).toHaveBeenCalledOnce();
});

it.each(["cancel", "storage failure"])(
  "Forget %s preserves selected record and does not open, revoke or close siblings",
  async (outcome) => {
    const bridge = fixture(2);
    bridge.connections.mockResolvedValue([
      { connectionId: "manual", label: "Saved app", appOnly: true },
      { connectionId: "account:other", label: "Account app", appOnly: true },
    ]);
    const forget = vi.fn(async () => {
      throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
    });
    if (outcome === "cancel") forgetConfirmation.ask.mockResolvedValue(false);
    const view = render(
      <ViewerHome bridge={withForgetConnection(bridge, forget)} onManage={noop} />,
    );
    await view.findByTestId("shared-app-manual-menu");
    fireEvent.click(view.getByTestId("shared-app-account:other-menu"));
    expect(view.queryByTestId("shared-app-account:other-menu-forget")).toBeNull();
    fireEvent.click(view.getByTestId("shared-app-account:other-menu"));
    fireEvent.click(view.getByTestId("shared-app-manual-menu"));
    fireEvent.click(view.getByTestId("shared-app-manual-menu-forget"));
    await waitFor(() => expect(view.queryByTestId("shared-app-manual-spinner")).toBeNull());
    expect(view.getByRole("button", { name: "Open Saved app" })).toBeTruthy();
    expect(view.getByRole("button", { name: "Open Account app" })).toBeTruthy();
    expect(bridge.connections).toHaveBeenCalledOnce();
    expect(bridge.open).not.toHaveBeenCalled();
    expect(bridge.close).not.toHaveBeenCalled();
    expect(bridge.revoke).not.toHaveBeenCalled();
    if (outcome === "cancel") expect(forget).not.toHaveBeenCalled();
    else expect(await view.findByTestId("app-library-forget-error")).toBeTruthy();
  },
);

it("forgetting from eight apps retains the search draft and exposes no matches until cleared", async () => {
  const bridge = fixture(8);
  let saved = (await bridge.connections()).map((app) =>
    Object.assign({}, app, { appOnly: true as const }),
  );
  bridge.connections.mockImplementation(async () => saved);
  const api = withForgetConnection(
    bridge,
    vi.fn(async (id: string) => {
      saved = saved.filter((app) => app.connectionId !== id);
    }),
  );
  const view = render(<ViewerHome bridge={api} onManage={noop} />);
  const query = await view.findByRole("textbox", { name: "Search shared apps" });
  fireEvent.change(query, { target: { value: "App 0" } });
  fireEvent.click(view.getByTestId("shared-app-app-0-menu"));
  fireEvent.click(view.getByTestId("shared-app-app-0-menu-forget"));
  await view.findByText("No apps match your search.");
  expect(
    (view.getByRole("textbox", { name: "Search shared apps" }) as HTMLInputElement).value,
  ).toBe("App 0");
  fireEvent.change(view.getByRole("textbox", { name: "Search shared apps" }), {
    target: { value: "" },
  });
  expect(view.getByRole("button", { name: "Open App 1" })).toBeTruthy();
  expect(bridge.open).not.toHaveBeenCalled();
});

it("reports completed removal when the actual saved-list refresh rejects and retains siblings and search", async () => {
  const bridge = fixture(9);
  let saved = (await bridge.connections()).map((app) =>
    Object.assign({}, app, { appOnly: true as const }),
  );
  let unreadable = false;
  bridge.connections.mockImplementation(async () => {
    if (unreadable) throw new Error("private-saved-record");
    return saved;
  });
  const api = withForgetConnection(
    bridge,
    vi.fn(async (id: string) => {
      saved = saved.filter((app) => app.connectionId !== id);
      unreadable = true;
    }),
  );
  useAppLibraryPins.setState({ pinnedConnectionIds: ["app-1"] });
  const view = render(<ViewerHome bridge={api} onManage={noop} onBackToProjects={vi.fn()} />);
  const query = await view.findByRole("textbox", { name: "Search shared apps" });
  fireEvent.change(query, { target: { value: "App" } });
  fireEvent.click(view.getByTestId("shared-app-app-0-menu"));
  fireEvent.click(view.getByTestId("shared-app-app-0-menu-forget"));
  expect((await view.findByTestId("app-library-forget-error")).textContent).toContain(
    "The saved app was removed",
  );
  expect(view.queryByTestId("shared-app-app-0")).toBeNull();
  expect(view.getByTestId("shared-app-app-1-pin")).toBeTruthy();
  expect((query as HTMLInputElement).value).toBe("App");
  expect(saved).toHaveLength(8);
  expect(saved.some((app) => app.connectionId === "app-0")).toBe(false);
  expect(bridge.connections).toHaveBeenCalledTimes(3); // One fixture seed, then mount and owner refresh.
  expect(bridge.open).not.toHaveBeenCalled();
  expect(bridge.close).not.toHaveBeenCalled();
  expect(bridge.revoke).not.toHaveBeenCalled();
  expect(view.queryByText("private-saved-record")).toBeNull();
});
const noop = () => {};
it("opens the saved phone app without exposing host controls", async () => {
  phone.platform = "android";
  const bridge = fixture();
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  await waitFor(() =>
    expect(bridge.open).toHaveBeenCalledWith({
      connectionId: "app-0",
      browserId: "",
      expanded: true,
    }),
  );
  expect(view.queryByText(/Saved access stays on this device/)).toBeNull();
  expect(bridge.hostState).not.toHaveBeenCalled();
});
it("routes an explicit native grant to the simulator without opening a web viewer or host controls", async () => {
  const bridge = fixture();
  bridge.connections.mockResolvedValue([
    {
      connectionId: "native",
      label: "Native app",
      nativePreview: {
        target: { workspaceId: "w", scriptName: "app" },
        scope: { projectId: "p", targetId: "t", grant: "view" as const },
      },
    },
  ]);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  expect((await view.findByTestId("shared-simulator")).textContent).toContain("native");
  expect(bridge.open).not.toHaveBeenCalled();
  expect(bridge.hostState).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Close simulator"));
  expect(view.queryByTestId("shared-simulator")).toBeNull();
});

it("does not open a native simulator when the previous viewer cannot stop", async () => {
  const bridge = fixture();
  bridge.connections.mockResolvedValue([
    { connectionId: "web", label: "Web app" },
    {
      connectionId: "native",
      label: "Native app",
      nativePreview: {
        target: { workspaceId: "w", scriptName: "app" },
        scope: { projectId: "p", targetId: "t", grant: "view" as const },
      },
    },
  ]);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  fireEvent.click(await view.findByRole("button", { name: "Open Web app" }));
  await waitFor(() => {
    expect(bridge.open).toHaveBeenCalled();
    expect(bridge.state).toHaveBeenCalled();
  });
  // The library blocks the other tiles while an open is in flight, so wait for it to settle
  // before switching apps the way a person would.
  await waitFor(() => expect(view.queryByTestId("app-library-busy")).toBeNull());
  bridge.close.mockRejectedValueOnce(new Error("viewer stop failed"));
  fireEvent.click(view.getByRole("button", { name: "Open Native app" }));
  await waitFor(() => expect(bridge.close).toHaveBeenCalled());
  expect(view.queryByTestId("shared-simulator")).toBeNull();
});
function fixture(count = 1) {
  return {
    connections: vi.fn(
      async (): Promise<Awaited<ReturnType<ClientPreviewBridge["connections"]>>> =>
        Array.from({ length: count }, (_, i) => ({
          connectionId: `app-${i}`,
          label: `App ${i}`,
          nativePreview: undefined,
        })),
    ),
    hostState: vi.fn(),
    approve: vi.fn(),
    revoke: vi.fn(),
    enroll: vi.fn(),
    open: vi.fn(async () => ({ viewerId: "viewer", url: "", partition: "" })),
    close: vi.fn(async () => {}),
    state: vi.fn(
      async (): Promise<Awaited<ReturnType<ClientPreviewBridge["state"]>>> => ({
        state: "ready",
      }),
    ),
  } satisfies ClientPreviewBridge;
}
it("automatically opens the sole shared app full screen without querying host controls", async () => {
  const bridge = fixture();
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  await waitFor(() =>
    expect(bridge.open).toHaveBeenCalledWith({
      connectionId: "app-0",
      browserId: "",
      expanded: true,
    }),
  );
  expect(bridge.hostState).not.toHaveBeenCalled();
  view.unmount();
  await waitFor(() => expect(bridge.close).toHaveBeenCalledWith({ viewerId: "viewer" }));
});
it("shows an app chooser when there is more than one grant", async () => {
  const bridge = fixture(2);
  const manage = vi.fn();
  const view = render(<ViewerHome bridge={bridge} onManage={manage} />);
  const second = await view.findByRole("button", { name: "Open App 1" });
  expect(bridge.open).not.toHaveBeenCalled();
  fireEvent.click(second);
  await waitFor(() =>
    expect(bridge.open).toHaveBeenCalledWith({
      connectionId: "app-1",
      browserId: "",
      expanded: true,
    }),
  );
  fireEvent.click(view.getByTestId("app-library-options"));
  fireEvent.click(view.getByTestId("app-library-options-manage"));
  expect(manage).toHaveBeenCalledTimes(1);
});
it("keeps a failed automatic open recoverable without exposing bridge errors", async () => {
  const bridge = fixture();
  bridge.open.mockRejectedValueOnce(new Error("private-credential"));
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  expect(await view.findByText(/PREVIEW_CLIENT_FAILED/)).toBeTruthy();
  expect(view.queryByText("private-credential")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Open App 0" }));
  await waitFor(() => expect(bridge.open).toHaveBeenCalledTimes(2));
});

it("searches the saved app list without querying host management or changing the opened grant", async () => {
  const bridge = fixture(8);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  await view.findByRole("button", { name: "Open App 2" });
  fireEvent.change(view.getByRole("textbox", { name: "Search shared apps" }), {
    target: { value: "APP 2" },
  });
  expect(view.queryByRole("button", { name: "Open App 0" })).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Open App 2" }));
  await waitFor(() =>
    expect(bridge.open).toHaveBeenCalledWith({
      connectionId: "app-2",
      browserId: "",
      expanded: true,
    }),
  );
  expect(bridge.connections).toHaveBeenCalledOnce();
  expect(bridge.hostState).not.toHaveBeenCalled();
});

it("hides the local label filter below eight apps because every app is already on screen", async () => {
  const bridge = fixture(3);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  await view.findByRole("button", { name: "Open App 0" });
  expect(view.queryByRole("textbox", { name: "Search shared apps" })).toBeNull();
});

it("guides an empty user library to invitation entry", async () => {
  const bridge = fixture(0);
  const manage = vi.fn();
  const view = render(<ViewerHome bridge={bridge} onManage={manage} />);
  fireEvent.click(await view.findByRole("button", { name: "Add app invitation" }));
  expect(manage).toHaveBeenCalledOnce();
  expect(bridge.open).not.toHaveBeenCalled();
  expect(bridge.approve).not.toHaveBeenCalled();
});

it("passes only the admitted app connections into the authorized error history", async () => {
  const bridge = fixture(2);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  await waitFor(() =>
    expect(view.getByTestId("viewer-error-history").textContent).toBe("app-0,app-1"),
  );
});

it("offers an interruption recovery that reopens the exact saved connection", async () => {
  const bridge = fixture();
  bridge.state.mockResolvedValue({
    state: "disconnected",
    code: "PREVIEW_DISCONNECTED",
  } as Awaited<ReturnType<ClientPreviewBridge["state"]>>);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  const notice = await view.findByTestId("viewer-recovery");
  expect(notice.textContent).toContain("interrupted");
  fireEvent.click(view.getByText("reconnect"));
  await waitFor(() => expect(bridge.open).toHaveBeenCalledTimes(2));
  expect(bridge.open).toHaveBeenLastCalledWith({
    connectionId: "app-0",
    browserId: "",
    expanded: true,
  });
});

it("does not offer reconnect for a confirmed revocation and returns to the apps", async () => {
  const bridge = fixture();
  bridge.state.mockResolvedValue({
    state: "revoked",
    code: "PREVIEW_ACCESS_REVOKED",
  } as Awaited<ReturnType<ClientPreviewBridge["state"]>>);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  const notice = await view.findByTestId("viewer-recovery");
  expect(notice.textContent).toContain("revoked");
  expect(view.queryByText("reconnect")).toBeNull();
  fireEvent.click(view.getByTestId("viewer-recovery-back"));
  await waitFor(() => expect(bridge.close).toHaveBeenCalled());
});

it("composes only the app library and bounded history, never developer or agent chrome", async () => {
  const bridge = fixture();
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  await view.findByTestId("viewer-error-history");
  expect(view.getByTestId("viewer-home")).toBeTruthy();
  for (const testID of [
    "mobile-product-navigation",
    "mobile-nav-app",
    "mobile-nav-agent",
    "workspace-tools",
    "activity-route",
  ]) {
    expect(view.queryByTestId(testID)).toBeNull();
  }
  // The viewer never requests host management data for its own chrome.
  expect(bridge.hostState).not.toHaveBeenCalled();
});

it("opens the app the open param names, and only that one", async () => {
  const bridge = fixture(3);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} initialConnectionId="app-2" />);
  await waitFor(() =>
    expect(bridge.open).toHaveBeenCalledWith({
      connectionId: "app-2",
      browserId: "",
      expanded: true,
    }),
  );
  expect(bridge.open).toHaveBeenCalledTimes(1);
  expect(bridge.hostState).not.toHaveBeenCalled();
  expect(view.getByTestId("viewer-home")).toBeTruthy();
});

it("shows a notice and opens nothing when the open param is not saved on this device", async () => {
  const bridge = fixture(2);
  const view = render(
    <ViewerHome bridge={bridge} onManage={noop} initialConnectionId="not-saved" />,
  );
  expect(await view.findByText("That app is no longer saved on this device.")).toBeTruthy();
  expect(bridge.open).not.toHaveBeenCalled();
  expect(bridge.hostState).not.toHaveBeenCalled();
});

it("suppresses the sole-app auto-open when an open param is given", async () => {
  const bridge = fixture(1);
  const view = render(<ViewerHome bridge={bridge} onManage={noop} initialConnectionId="app-0" />);
  await waitFor(() => expect(bridge.open).toHaveBeenCalledTimes(1));
  expect(bridge.open).toHaveBeenCalledWith({
    connectionId: "app-0",
    browserId: "",
    expanded: true,
  });
  expect(view.getByTestId("app-library-content")).toBeTruthy();
});

it("opens the explicitly saved app on Android through the existing authorized bridge", async () => {
  phone.platform = "android";
  const bridge = fixture(2);
  render(<ViewerHome bridge={bridge} onManage={noop} initialConnectionId="app-1" />);
  await waitFor(() => expect(bridge.open).toHaveBeenCalledTimes(1));
  expect(bridge.open).toHaveBeenCalledWith({
    connectionId: "app-1",
    browserId: "",
    expanded: true,
  });
});

it("offers a Projects back control only when this device also develops projects", async () => {
  const bridge = fixture(2);
  const back = vi.fn();
  const viewerOnly = render(<ViewerHome bridge={bridge} onManage={noop} />);
  await viewerOnly.findByRole("button", { name: "Open App 0" });
  expect(viewerOnly.queryByTestId("app-library-back-to-projects")).toBeNull();
  cleanup();
  const mixed = render(<ViewerHome bridge={bridge} onManage={noop} onBackToProjects={back} />);
  fireEvent.click(await mixed.findByRole("button", { name: "Back to Projects" }));
  expect(back).toHaveBeenCalledTimes(1);
});
it("covers the surface while an open starts and drops a late open after Cancel", async () => {
  const bridge = fixture(2);
  // The open stays in flight until the test releases it, which is the window a cancel has to
  // survive: the promise resolves later and must not land.
  let release!: () => void;
  bridge.open.mockImplementationOnce(
    async () =>
      new Promise((resolve) => {
        release = () => resolve({ viewerId: "viewer", url: "", partition: "" });
      }),
  );
  const view = render(<ViewerHome bridge={bridge} onManage={noop} />);
  fireEvent.click(await view.findByRole("button", { name: "Open App 1" }));

  // The cover names the app and offers the one way out.
  await view.findByTestId("app-opening-overlay");
  expect(view.getByTestId("app-opening-overlay-label").textContent).toBe("App 1");
  expect(view.getByTestId("app-opening-overlay-status").textContent).toMatch(/^Opening/);
  fireEvent.click(view.getByRole("button", { name: "Cancel" }));

  // Cancel takes the cover down at once. There is no viewer to close yet, so the model clears
  // its own generation instead of calling the bridge: that generation bump is what stops the
  // in-flight open from ever being adopted.
  expect(view.queryByTestId("app-opening-overlay")).toBeNull();
  expect(bridge.close).not.toHaveBeenCalled();

  release();
  // The late resolution lands into an invalidated revision: no recents entry, and the cover
  // does not come back for an app the user already cancelled.
  await waitFor(() =>
    expect(useAppLibraryRecents.getState().lastOpenedAt["app-1"]).toBeUndefined(),
  );
  // The cancelled open is never adopted by the screen: no cover, no recent, and the app is
  // not shown as the one on screen.
  expect(view.queryByTestId("app-opening-overlay")).toBeNull();
  expect(view.queryByTestId("shared-simulator")).toBeNull();
});
it("offers Scan invitation as the primary empty action when the host wires a scanner", async () => {
  const bridge = fixture(0);
  const scan = vi.fn();
  const view = render(<ViewerHome bridge={bridge} onManage={noop} onScanInvitation={scan} />);
  const primary = await view.findByRole("button", { name: "Scan invitation" });
  fireEvent.click(primary);
  expect(scan).toHaveBeenCalledTimes(1);
  // The pasted-invite path stays reachable as the secondary action.
  expect(view.getByRole("button", { name: "Add app invitation" })).toBeTruthy();
});
it("reports idle home only after initial loading, revokes on browser opening and disposal", async () => {
  const bridge = fixture(2);
  const report = vi.fn();
  const view = render(
    <ViewerHome bridge={bridge} onManage={noop} onHomeEligibilityChange={report} />,
  );
  expect(report).toHaveBeenLastCalledWith(false);
  await waitFor(() => expect(report).toHaveBeenLastCalledWith(true));
  let release!: () => void;
  bridge.open.mockImplementationOnce(
    async () =>
      new Promise((resolve) => {
        release = () => resolve({ viewerId: "viewer", url: "", partition: "" });
      }),
  );
  fireEvent.click(view.getByRole("button", { name: "Open App 0" }));
  expect(report).toHaveBeenLastCalledWith(false);
  await view.findByTestId("app-opening-overlay");
  release();
  await waitFor(() => expect(bridge.state).toHaveBeenCalled());
  expect(report).toHaveBeenLastCalledWith(false);
  view.unmount();
  expect(report).toHaveBeenLastCalledWith(false);
  expect(bridge.hostState).not.toHaveBeenCalled();
});
it("never reports home during sole-app auto-open", async () => {
  const bridge = fixture();
  const report = vi.fn();
  const view = render(
    <ViewerHome bridge={bridge} onManage={noop} onHomeEligibilityChange={report} />,
  );
  await waitFor(() => expect(bridge.state).toHaveBeenCalled());
  expect(report.mock.calls.every(([eligible]) => eligible === false)).toBe(true);
  view.unmount();
});
it("revokes home during simulator startup and restores it only after simulator close", async () => {
  const bridge = fixture(2);
  bridge.connections.mockResolvedValue([
    { connectionId: "web", label: "Web app" },
    {
      connectionId: "native",
      label: "Native app",
      nativePreview: {
        target: { workspaceId: "w", scriptName: "app" },
        scope: { projectId: "p", targetId: "t", grant: "view" as const },
      },
    },
  ]);
  const report = vi.fn();
  const view = render(
    <ViewerHome bridge={bridge} onManage={noop} onHomeEligibilityChange={report} />,
  );
  await waitFor(() => expect(report).toHaveBeenLastCalledWith(true));
  fireEvent.click(view.getByRole("button", { name: "Open Native app" }));
  expect(report).toHaveBeenLastCalledWith(false);
  await view.findByTestId("shared-simulator");
  expect(report).toHaveBeenLastCalledWith(false);
  fireEvent.click(view.getByText("Close simulator"));
  await waitFor(() => expect(report).toHaveBeenLastCalledWith(true));
  expect(bridge.hostState).not.toHaveBeenCalled();
});
it("unknown explicit app requests settle at home and revoke when unmounted", async () => {
  const bridge = fixture(2);
  const report = vi.fn();
  const view = render(
    <ViewerHome
      bridge={bridge}
      onManage={noop}
      initialConnectionId="missing"
      onHomeEligibilityChange={report}
    />,
  );
  await waitFor(() => expect(report).toHaveBeenLastCalledWith(true));
  expect(bridge.open).not.toHaveBeenCalled();
  view.unmount();
  expect(report).toHaveBeenLastCalledWith(false);
});
it("failed explicit opening returns to idle home without host management calls", async () => {
  const bridge = fixture(2);
  bridge.open.mockRejectedValueOnce(new Error("private-credential"));
  const report = vi.fn();
  const view = render(
    <ViewerHome
      bridge={bridge}
      onManage={noop}
      initialConnectionId="app-1"
      onHomeEligibilityChange={report}
    />,
  );
  await waitFor(() => expect(report).toHaveBeenLastCalledWith(true));
  expect(bridge.open).toHaveBeenCalledOnce();
  expect(bridge.hostState).not.toHaveBeenCalled();
  expect(view.queryByText("private-credential")).toBeNull();
});
it("changing the presentation callback does not refresh or close the viewer model", async () => {
  const bridge = fixture(2);
  const first = vi.fn();
  const second = vi.fn();
  const view = render(
    <ViewerHome bridge={bridge} onManage={noop} onHomeEligibilityChange={first} />,
  );
  await waitFor(() => expect(first).toHaveBeenLastCalledWith(true));
  view.rerender(<ViewerHome bridge={bridge} onManage={noop} onHomeEligibilityChange={second} />);
  expect(first).toHaveBeenLastCalledWith(false);
  expect(second).toHaveBeenLastCalledWith(true);
  expect(bridge.connections).toHaveBeenCalledOnce();
  expect(bridge.close).not.toHaveBeenCalled();
  view.unmount();
  expect(second).toHaveBeenLastCalledWith(false);
});
