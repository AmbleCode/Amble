/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { RemoteAppAccessSection } from "./remote-app-access";

const fixture = vi.hoisted(() => ({
  allowed: true,
  supported: true,
  connected: true,
  client: { getPreviewAccessState: vi.fn(), revokePreviewAccess: vi.fn() },
  confirm: vi.fn(),
  canShare: true,
  openSheet: vi.fn(),
  workspaces: new Map([
    [
      "ws-1",
      {
        id: "ws-1",
        name: "marketing-site",
        title: null,
        projectId: "marketing",
        projectDisplayName: "Marketing",
        projectCustomName: null,
      },
    ],
    [
      "ws-2",
      {
        id: "ws-2",
        name: "admin-dashboard",
        title: null,
        projectId: "admin",
        projectDisplayName: "Admin",
        projectCustomName: null,
      },
    ],
  ]),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            permissions: fixture.allowed ? ["access.manage"] : [],
            features: { previewAccessManagement: fixture.supported },
          },
          workspaces: fixture.workspaces,
        },
      },
    }),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("./share-app", () => ({
  useShareAppSheet: ({ workspaceId, scriptName }: { workspaceId: string; scriptName: string }) => ({
    canShare: fixture.canShare,
    openSheet: () => fixture.openSheet(workspaceId, scriptName),
    sheet: null,
  }),
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuTrigger: ({
    children,
    accessibilityLabel,
  }: React.PropsWithChildren<{ accessibilityLabel: string }>) => (
    <button type="button" aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
  DropdownMenuContent: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  DropdownMenuItem: ({
    children,
    onSelect,
    disabled,
    testID,
  }: React.PropsWithChildren<{ onSelect: () => void; disabled?: boolean; testID: string }>) => (
    <button type="button" data-testid={testID} onClick={onSelect} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/projects/icons", () => ({ useProjectIcons: () => new Map() }));
vi.mock("@/components/project-icon-view", () => ({ ProjectIconView: () => null }));
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label }: { label: string }) => <span>{label}</span>,
}));
vi.mock("@/components/ui/alert", () => ({
  Alert: ({ children, description }: React.PropsWithChildren<{ description: string }>) => (
    <div role="alert">
      {description}
      {children}
    </div>
  ),
}));
vi.mock("@/components/settings", () => ({
  SettingsSection: ({ children }: React.PropsWithChildren) => <section>{children}</section>,
  SettingsCard: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: React.PropsWithChildren<{
    onPress: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }>) => (
    <button type="button" aria-label={accessibilityLabel} onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));

const state = {
  remotePreview: true,
  targets: [],
  nativeTargets: [],
  selections: [],
  streamSources: [],
  devices: [{ id: "phone", label: "Alex's phone", workspaceId: "ws-1", scriptName: "web" }],
};
beforeEach(() => {
  vi.clearAllMocks();
  fixture.allowed = fixture.supported = fixture.connected = true;
  fixture.canShare = true;
  fixture.client.getPreviewAccessState.mockResolvedValue(state);
  fixture.client.revokePreviewAccess.mockResolvedValue({ ok: true });
  fixture.confirm.mockResolvedValue(true);
});
afterEach(cleanup);

it.each(["allowed", "supported", "connected"] as const)(
  "does not dispatch state or grant operations when %s is false",
  async (gate) => {
    fixture[gate] = false;
    const view = render(<RemoteAppAccessSection serverId="host" />);
    await act(async () => undefined);
    expect(fixture.client.getPreviewAccessState).not.toHaveBeenCalled();
    expect(view.queryByText("Revoke")).toBeNull();
  },
);

it("rechecks current authority after the revoke confirmation", async () => {
  let confirm: (value: boolean) => void = () => undefined;
  fixture.confirm.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        confirm = resolve;
      }),
  );
  const view = render(<RemoteAppAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByText("Revoke")).toBeTruthy());
  fireEvent.click(view.getByText("Revoke"));
  fixture.allowed = false;
  view.rerender(<RemoteAppAccessSection serverId="host" />);
  await act(async () => confirm(true));
  expect(fixture.client.revokePreviewAccess).not.toHaveBeenCalled();
});

it("revokes only the confirmed grant, then refreshes the host's real state", async () => {
  const view = render(<RemoteAppAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByText("Revoke")).toBeTruthy());
  fireEvent.click(view.getByText("Revoke"));
  await waitFor(() => expect(fixture.client.getPreviewAccessState).toHaveBeenCalledTimes(2));
  expect(fixture.confirm).toHaveBeenCalledWith(
    expect.objectContaining({
      destructive: true,
      message: expect.stringContaining("Alex's phone"),
    }),
  );
  expect(fixture.client.revokePreviewAccess).toHaveBeenCalledExactlyOnceWith({ deviceId: "phone" });
});

it("suppresses a late snapshot while hidden and refreshes on return", async () => {
  let resolve: (value: typeof state) => void = () => undefined;
  fixture.client.getPreviewAccessState.mockImplementationOnce(
    () =>
      new Promise<typeof state>((done) => {
        resolve = done;
      }),
  );
  const view = render(
    <PanelVisibilityProvider visible>
      <RemoteAppAccessSection serverId="host" />
    </PanelVisibilityProvider>,
  );
  view.rerender(
    <PanelVisibilityProvider visible={false}>
      <RemoteAppAccessSection serverId="host" />
    </PanelVisibilityProvider>,
  );
  await act(async () => resolve(state));
  expect(view.queryByText("Alex's phone")).toBeNull();
  view.rerender(
    <PanelVisibilityProvider visible>
      <RemoteAppAccessSection serverId="host" />
    </PanelVisibilityProvider>,
  );
  await waitFor(() => expect(view.getByText("Alex's phone")).toBeTruthy());
  expect(fixture.client.getPreviewAccessState).toHaveBeenCalledTimes(2);
});

it("identifies a disconnected computer before unavailable session authority", () => {
  fixture.connected = false;
  fixture.allowed = false;
  const view = render(<RemoteAppAccessSection serverId="host" />);
  expect(view.getByText("This computer is offline. Reconnect to manage its apps.")).toBeTruthy();
  expect(view.queryByText("Only people with Full Access can manage app access.")).toBeNull();
});

const preview = (workspaceId: string) => ({
  workspaceId,
  scriptName: "preview",
  title: "preview",
  available: true,
});

it("lists each project's devices with the app they can open, and one share per project", async () => {
  fixture.client.getPreviewAccessState.mockResolvedValue({
    ...state,
    targets: [preview("ws-1"), preview("ws-2")],
    devices: [{ id: "phone", label: "Alex's phone", workspaceId: "ws-2", scriptName: "preview" }],
  });
  const view = render(<RemoteAppAccessSection serverId="host" />);

  await waitFor(() => expect(view.getByText("Alex's phone")).toBeTruthy());
  expect(view.getByText("Can open preview")).toBeTruthy();
  expect(view.getByText("1 app · 1 access grant")).toBeTruthy();
  expect(view.getByText("1 app · No devices have access")).toBeTruthy();
  expect(view.getAllByText("Share")).toHaveLength(2);
  // Nothing opens until the person asks.
  expect(fixture.openSheet).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Share preview, marketing-site · Marketing" }));
  expect(fixture.openSheet).toHaveBeenCalledExactlyOnceWith("ws-1", "preview");
  expect(
    view.getByRole("button", { name: "Revoke app access for Alex's phone, preview" }),
  ).toBeTruthy();
  expect(view.queryByText("Access to apps not listed here")).toBeNull();
});

it("asks which app to share when a project has several, and opens only that one", async () => {
  fixture.client.getPreviewAccessState.mockResolvedValue({
    ...state,
    targets: [
      preview("ws-1"),
      { workspaceId: "ws-1", scriptName: "admin", title: "admin", available: true },
      { workspaceId: "ws-1", scriptName: "old", title: "old", available: false },
    ],
    devices: [],
  });
  const view = render(<RemoteAppAccessSection serverId="host" />);

  await waitFor(() =>
    expect(view.getByRole("button", { name: "Share an app from Marketing" })).toBeTruthy(),
  );
  expect(view.getByTestId("remote-app-access-share-ws-1-old")).toHaveProperty("disabled", true);
  expect(fixture.openSheet).not.toHaveBeenCalled();
  fireEvent.click(view.getByTestId("remote-app-access-share-ws-1-preview"));
  expect(fixture.openSheet).toHaveBeenCalledExactlyOnceWith("ws-1", "preview");
});

it("offers no share action without sharing authority", async () => {
  fixture.canShare = false;
  fixture.client.getPreviewAccessState.mockResolvedValue({
    ...state,
    targets: [preview("ws-1")],
  });
  const view = render(<RemoteAppAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByText("1 app · No devices have access")).toBeTruthy());
  expect(view.queryByText("Share")).toBeNull();
});

it("keeps a grant revocable when its app is no longer listed", async () => {
  const view = render(<RemoteAppAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByText("Access to apps not listed here")).toBeTruthy());
  expect(view.getByText("No apps to share yet")).toBeTruthy();
  expect(view.getByText("marketing-site · Marketing · web")).toBeTruthy();
  expect(view.getByText("Revoke")).toBeTruthy();
});

it("offers a retry when the host's access state cannot be loaded", async () => {
  fixture.client.getPreviewAccessState.mockRejectedValueOnce(new Error("nope"));
  const view = render(<RemoteAppAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByRole("alert")).toBeTruthy());
  fireEvent.click(view.getByText("Try again"));
  await waitFor(() => expect(view.getByText("Alex's phone")).toBeTruthy());
  expect(view.queryByRole("alert")).toBeNull();
});
