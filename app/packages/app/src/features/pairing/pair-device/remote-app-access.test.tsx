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
  workspaces: new Map([
    [
      "ws-1",
      {
        id: "ws-1",
        name: "marketing-site",
        title: null,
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
  ShareAppButton: ({
    label,
    accessibilityLabel,
    compact,
  }: {
    label: string;
    accessibilityLabel?: string;
    compact?: boolean;
  }) => (
    <button type="button" aria-label={accessibilityLabel ?? label} data-compact={compact}>
      {label}
    </button>
  ),
}));
vi.mock("@/components/settings", () => ({
  SettingsSection: ({ children }: React.PropsWithChildren) => <section>{children}</section>,
  SettingsCard: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  SettingsRow: ({
    children,
    label,
    hint,
  }: React.PropsWithChildren<{ label: string; hint?: string }>) => (
    <div>
      <span>{label}</span>
      {hint ? <span>{hint}</span> : null}
      {children}
    </div>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: React.PropsWithChildren<{ onPress: () => void; disabled?: boolean }>) => (
    <button type="button" onClick={onPress} disabled={disabled}>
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
  devices: [{ id: "phone", label: "Alex's phone", scriptName: "web" }],
};
beforeEach(() => {
  vi.clearAllMocks();
  fixture.allowed = fixture.supported = fixture.connected = true;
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
    expect(view.queryByText("Revoke access")).toBeNull();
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
  await waitFor(() => expect(view.getByText("Revoke access")).toBeTruthy());
  fireEvent.click(view.getByText("Revoke access"));
  fixture.allowed = false;
  view.rerender(<RemoteAppAccessSection serverId="host" />);
  await act(async () => confirm(true));
  expect(fixture.client.revokePreviewAccess).not.toHaveBeenCalled();
});

it("revokes only the confirmed grant, then refreshes the host's real state", async () => {
  const view = render(<RemoteAppAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByText("Revoke access")).toBeTruthy());
  fireEvent.click(view.getByText("Revoke access"));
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

it("lists each prepared app with the workspace that distinguishes it and a compact share action", async () => {
  fixture.client.getPreviewAccessState.mockResolvedValue({
    ...state,
    targets: [
      { workspaceId: "ws-1", scriptName: "preview", title: "preview", available: true },
      { workspaceId: "ws-2", scriptName: "preview", title: "preview", available: true },
    ],
  });
  const view = render(<RemoteAppAccessSection serverId="host" />);

  await waitFor(() => expect(view.getAllByText("preview")).toHaveLength(2));
  expect(view.getByText("marketing-site · Marketing")).toBeTruthy();
  expect(view.getByText("admin-dashboard · Admin")).toBeTruthy();
  const share = view.getByRole("button", {
    name: "Share preview, marketing-site · Marketing",
  });
  expect(share.getAttribute("data-compact")).toBe("true");
  expect(view.getByText("Devices with app access")).toBeTruthy();
  expect(view.getByText("1 app access grant")).toBeTruthy();
});
