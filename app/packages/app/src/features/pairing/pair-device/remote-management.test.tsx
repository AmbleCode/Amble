/** @vitest-environment jsdom */
import React from "react";
import { requestAddDevice } from "./add-device-request";
import { DEVICE_PERMISSIONS } from "@getpaseo/protocol/remote-access";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RemotePairDeviceAccessSection } from "./remote-management";

const manage = vi.hoisted(() => vi.fn());
const refreshSavedPairings = vi.hoisted(() => vi.fn());
const viewerGrants = vi.hoisted(() =>
  vi.fn((props: { serverId: string; remote?: boolean; manageHost?: unknown }) => {
    void props;
    return null;
  }),
);
vi.mock("@/features/pairing/client-identity/ui", () => ({
  updateSavedPairings: refreshSavedPairings,
}));
const hostList = vi.hoisted(() => ({
  value: [
    { serverId: "remote-pc", label: "Robinson's PC" },
    { serverId: "other-pc", label: "Studio Mac" },
  ],
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ remoteOwner: { manageHost: manage } }),
  isElectronRuntime: () => false,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => hostList.value,
}));
vi.mock("@/features/remote-routes/host-remote-access-policy", () => ({
  ViewerDesktopGrants: viewerGrants,
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/features/remote-routes/remote-access/owner-invitation-qr", () => ({
  OwnerInvitationQr: () => null,
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    children,
    footer,
    onClose,
  }: React.PropsWithChildren<{
    visible: boolean;
    footer?: React.ReactNode;
    onClose: () => void;
  }>) =>
    visible ? (
      <div>
        <button type="button" onClick={onClose}>
          Close sheet
        </button>
        {children}
        {footer}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    onPress: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress} aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: ({
    accessibilityLabel,
    onChangeText,
    initialValue,
  }: {
    accessibilityLabel: string;
    onChangeText?: (value: string) => void;
    initialValue?: string;
  }) => {
    const onChange = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => onChangeText?.(event.target.value),
      [onChangeText],
    );
    return (
      <input aria-label={accessibilityLabel} defaultValue={initialValue} onChange={onChange} />
    );
  },
}));

afterEach(() => {
  cleanup();
  manage.mockReset();
  refreshSavedPairings.mockReset().mockResolvedValue(null);
});

it("preserves the device-name draft and retires an invitation when its host changes", async () => {
  let finishApprove!: (result: unknown) => void;
  manage.mockImplementation(async ({ serverId, action }) =>
    action === "approve"
      ? new Promise((resolve) => {
          finishApprove = resolve;
        })
      : { action: "list", serverId, principals: [], users: [] },
  );
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  await view.findByText("No devices paired yet");
  act(() => requestAddDevice());
  fireEvent.change(view.getByRole("textbox", { name: "Full Access device name" }), {
    target: { value: "My phone" },
  });
  fireEvent.click(view.getByRole("button", { name: "Close sheet" }));
  act(() => requestAddDevice());
  expect(
    (view.getByRole("textbox", { name: "Full Access device name" }) as HTMLInputElement).value,
  ).toBe("My phone");
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  await waitFor(() => expect(finishApprove).toBeTypeOf("function"));
  view.rerender(<RemotePairDeviceAccessSection serverId="other-pc" />);
  await act(async () =>
    finishApprove({
      action: "approve",
      invitation: {
        code: "OLD-CODE",
        offer: { serverId: "remote-pc" },
      },
    }),
  );
  await waitFor(() =>
    expect(manage).toHaveBeenCalledWith(
      expect.objectContaining({ serverId: "other-pc", action: "list" }),
    ),
  );
  expect(view.queryByText(/OLD-CODE/)).toBeNull();
  act(() => requestAddDevice());
  expect(
    (view.getByRole("textbox", { name: "Full Access device name" }) as HTMLInputElement).value,
  ).toBe("");
});

it("keeps the modern selection and review while protecting the current device", async () => {
  manage.mockImplementation(async ({ action }) =>
    action === "list"
      ? {
          type: "lyre.owner.managed",
          action: "list",
          serverId: "remote-pc",
          principals: [
            { id: "self", label: "This laptop", self: true },
            { id: "owner", label: "Tablet" },
          ],
          users: [{ id: "user", label: "App phone", workspaceId: "notes", scriptName: "dev" }],
        }
      : { type: "lyre.owner.managed", action: "revoke", ok: true },
  );
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  expect(viewerGrants).not.toHaveBeenCalled();
  await view.findByText("This device");
  expect(view.queryByRole("checkbox", { name: /This laptop/ })).toBeNull();
  expect(view.queryByRole("button", { name: "Revoke This laptop" })).toBeNull();
  expect(view.queryByRole("button", { name: "Change permissions" })).toBeNull();
  expect(view.queryByRole("button", { name: /wake for/ })).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Select all" }));
  expect(view.getByText("2 selected")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Revoke selected" }));
  expect(manage).not.toHaveBeenCalledWith(expect.objectContaining({ action: "revoke" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke 2 grants" }));
  await waitFor(() =>
    expect(manage.mock.calls.filter(([input]) => input.action === "revoke")).toHaveLength(2),
  );
  expect(
    manage.mock.calls.filter(([input]) => input.action === "revoke").map(([input]) => input),
  ).toEqual([
    { serverId: "remote-pc", action: "revoke", principalId: "owner", kind: "owner" },
    { serverId: "remote-pc", action: "revoke", principalId: "user", kind: "user" },
  ]);
});

it("edits an Owner device's permission groups through the selected host", async () => {
  manage.mockImplementation(async ({ action }) => {
    if (action === "list")
      return {
        type: "lyre.owner.managed",
        action: "list",
        serverId: "remote-pc",
        principals: [
          {
            id: "tablet",
            label: "Tablet",
            permissions: [
              "daemon.read",
              "daemon.manage",
              "workspace.read",
              "workspace.write",
              "workspace.manage",
            ],
          },
        ],
        users: [],
      };
    return { type: "lyre.owner.managed", action: "set-permissions", ok: true };
  });
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  await view.findByText("Computer settings · Chats & projects");
  expect(manage).toHaveBeenCalledWith({
    serverId: "remote-pc",
    action: "list",
    includePairingFacts: true,
    includePermissions: true,
  });
  fireEvent.click(view.getByRole("button", { name: "Edit access for Tablet" }));
  fireEvent.click(view.getByRole("checkbox", { name: "Chats & projects" }));
  fireEvent.click(view.getByRole("button", { name: "Save permissions" }));
  await waitFor(() =>
    expect(manage).toHaveBeenCalledWith({
      serverId: "remote-pc",
      action: "set-permissions",
      principalId: "tablet",
      permissions: ["daemon.read", "daemon.manage"],
    }),
  );
});

it("refreshes saved pairings explicitly and retains partial failure feedback", async () => {
  refreshSavedPairings.mockResolvedValue(
    "A saved pairing needs reapproval. (PAIRING_REAPPROVAL_REQUIRED)",
  );
  manage.mockResolvedValue({ action: "list", serverId: "remote-pc", principals: [], users: [] });
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  await view.findByText("No devices paired yet");
  expect(refreshSavedPairings).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Refresh devices" }));
  expect(await view.findByRole("alert")).toHaveProperty(
    "textContent",
    expect.stringContaining("PAIRING_REAPPROVAL_REQUIRED"),
  );
  expect(refreshSavedPairings).toHaveBeenCalledTimes(1);
  expect(manage).toHaveBeenCalledTimes(2);
});

it("stops queued revocations after selection changes during the first request", async () => {
  let finishRevoke!: (result: unknown) => void;
  manage.mockImplementation(async ({ serverId, action }) => {
    if (action === "revoke")
      return new Promise((resolve) => {
        finishRevoke = resolve;
      });
    return {
      action: "list",
      serverId,
      users: [],
      principals:
        serverId === "remote-pc"
          ? [
              { id: "a", label: "Old phone" },
              { id: "b", label: "Old tablet" },
            ]
          : [{ id: "c", label: "New phone" }],
    };
  });
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  await view.findByRole("checkbox", { name: "Old phone · a" });
  fireEvent.click(view.getByRole("button", { name: "Select all" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke selected" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke 2 grants" }));
  await waitFor(() => expect(finishRevoke).toBeTypeOf("function"));
  view.rerender(<RemotePairDeviceAccessSection serverId="other-pc" />);
  await view.findByRole("checkbox", { name: "New phone · c" });
  await act(async () => finishRevoke({ action: "revoke", ok: true }));
  expect(manage.mock.calls.filter(([input]) => input.action === "revoke")).toHaveLength(1);
  expect(view.queryByText("Requests finished.")).toBeNull();
});

it("groups devices and hides facts an older host did not record", async () => {
  vi.stubGlobal("React", React);
  manage.mockResolvedValue({
    type: "lyre.owner.managed",
    action: "list",
    serverId: "remote-pc",
    principals: [
      { id: "owner", label: "Owner phone", pairedBy: "This computer", pairedAt: 1, lastSeenAt: 2 },
    ],
    users: [],
  });
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  await view.findByRole("checkbox", { name: "Owner phone · owner" });
  expect(view.getByRole("heading", { name: "Full Access devices" })).toBeTruthy();
  expect(view.getByText("Paired by This computer")).toBeTruthy();
  expect(view.getAllByText(/Paired by/)).toHaveLength(1);
});

it("loads the selected PC, issues its pairing code and removes one device after review", async () => {
  vi.stubGlobal("React", React);
  manage.mockImplementation(async (input: { serverId: string; action: string }) => {
    expect(input.serverId).toBe("remote-pc");
    if (input.action === "list")
      return {
        type: "lyre.owner.managed",
        action: "list",
        serverId: "remote-pc",
        principals: [{ id: "p1", label: "Tablet" }],
        users: [],
      };
    if (input.action === "approve")
      return {
        type: "lyre.owner.managed",
        action: "approve",
        invitation: {
          kind: "amble-owner-v1",
          code: "123456",
          permissions: ["daemon.read"],
          offer: {
            serverId: "remote-pc",
            daemonPublicKeyB64: "key",
            relayEndpoint: "relay.example:443",
            relayUseTls: true,
          },
        },
      };
    return { type: "lyre.owner.managed", action: "revoke", ok: true };
  });
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  await view.findByRole("checkbox", { name: "Tablet · p1" });
  expect(view.queryByRole("textbox", { name: "Full Access device name" })).toBeNull();
  act(() => requestAddDevice());
  expect(manage).not.toHaveBeenCalledWith(expect.objectContaining({ action: "approve" }));
  fireEvent.change(view.getByRole("textbox", { name: "Full Access device name" }), {
    target: { value: "Phone" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  await waitFor(() => expect(view.getByText("Pairing code: 123456")).toBeTruthy());
  expect(manage).toHaveBeenCalledWith({
    serverId: "remote-pc",
    action: "approve",
    label: "Phone",
    permissions: [...DEVICE_PERMISSIONS],
  });
  fireEvent.click(view.getByRole("button", { name: "Close sheet" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke Tablet" }));
  expect(manage).not.toHaveBeenCalledWith(expect.objectContaining({ action: "revoke" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke 1 grant" }));
  await waitFor(() =>
    expect(manage).toHaveBeenCalledWith({
      serverId: "remote-pc",
      action: "revoke",
      principalId: "p1",
      kind: "owner",
    }),
  );
});

it.each([
  ["OWNER_ACCOUNT_DENIED", "saved Full Access connection"],
  ["OWNER_CONNECTION_UNAVAILABLE", "did not answer device management"],
  ["unexpected private detail", "could not complete device management"],
])("keeps a %s failure specific and safe", async (failure, expected) => {
  manage.mockRejectedValue(new Error(failure));
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  const alert = await view.findByRole("alert");
  expect(alert.textContent).toContain("Robinson's PC");
  expect(alert.textContent).toContain(expected);
  expect(alert.textContent).not.toContain("unexpected private detail");
  expect(view.queryByText("No devices paired yet")).toBeNull();
});

it("retires the old host list and labels when the selected computer changes", async () => {
  manage.mockImplementation(async ({ serverId }: { serverId: string }) => ({
    type: "lyre.owner.managed",
    action: "list",
    serverId,
    principals: [{ id: serverId, label: serverId === "remote-pc" ? "Old device" : "New device" }],
    users: [],
  }));
  const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
  await view.findByRole("checkbox", { name: "Old device · remote-p" });
  view.rerender(<RemotePairDeviceAccessSection serverId="other-pc" />);
  expect(view.queryByRole("checkbox", { name: "Old device · remote-p" })).toBeNull();
  await view.findByRole("checkbox", { name: "New device · other-pc" });
  expect(manage).toHaveBeenCalledWith(
    expect.objectContaining({ serverId: "other-pc", action: "list" }),
  );
});
