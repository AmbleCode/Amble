/** @vitest-environment jsdom */
import React from "react";
import { requestAddDevice } from "./add-device-request";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { RemotePairDeviceAccessSection } from "./remote-management";
import { useSessionStore } from "@/stores/session-store";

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
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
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

void i18n;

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
  await view.findByText(/^This device/);
  expect(view.queryByRole("checkbox", { name: /This laptop/ })).toBeNull();
  expect(view.queryByRole("button", { name: "Revoke This laptop" })).toBeNull();
  expect(view.queryByRole("button", { name: "Change permissions" })).toBeNull();
  expect(view.queryByRole("button", { name: /wake for/ })).toBeNull();
  fireEvent.click(
    within(view.getByTestId("access-row-owner:self-toggle")).getAllByRole("button")[0]!,
  );
  expect(view.queryByRole("button", { name: "Revoke This laptop" })).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Select" }));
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
  await view.findByTestId("access-row-owner:a");
  fireEvent.click(view.getByRole("button", { name: "Select" }));
  fireEvent.click(view.getByRole("button", { name: "Select all" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke selected" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke 2 grants" }));
  await waitFor(() => expect(finishRevoke).toBeTypeOf("function"));
  view.rerender(<RemotePairDeviceAccessSection serverId="other-pc" />);
  await view.findByTestId("access-row-owner:c");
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
  await view.findByTestId("access-row-owner:owner");
  expect(view.getByText("Full access", { exact: true })).toBeTruthy();
  fireEvent.click(
    within(view.getByTestId("access-row-owner:owner-toggle")).getAllByRole("button")[0]!,
  );
  expect(view.getByText("This computer")).toBeTruthy();
  expect(view.getAllByText("Paired by")).toHaveLength(1);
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
  await view.findByTestId("access-row-owner:p1");
  expect(view.queryByRole("textbox", { name: "Full Access device name" })).toBeNull();
  act(() => requestAddDevice());
  expect(manage).not.toHaveBeenCalledWith(expect.objectContaining({ action: "approve" }));
  fireEvent.change(view.getByRole("textbox", { name: "Full Access device name" }), {
    target: { value: "Phone" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  await waitFor(() => expect(view.getByText("Pairing code: 123456")).toBeTruthy());
  fireEvent.click(view.getByRole("button", { name: "Close sheet" }));
  fireEvent.click(
    within(view.getByTestId("access-row-owner:p1-toggle")).getAllByRole("button")[0]!,
  );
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
  expect(alert.textContent).not.toMatch(/\([A-Z][A-Z_]+\)/);
  expect(view.queryByText("No devices paired yet")).toBeNull();
});

it("lets an updated host list the permissions it can grant and receive the chosen set", async () => {
  const offered = ["daemon.read", "workspace.read", "workspace.write", "future.thing"];
  useSessionStore.getState().initializeSession("remote-pc", null);
  useSessionStore.getState().updateSessionServerInfo("remote-pc", {
    serverId: "remote-pc",
    features: { deviceInvitationPermissions: true },
  } as never);
  manage.mockImplementation(async (input: { action: string }) => {
    if (input.action === "permissions")
      return { type: "lyre.owner.managed", action: "permissions", permissions: offered };
    if (input.action === "list")
      return {
        type: "lyre.owner.managed",
        action: "list",
        serverId: "remote-pc",
        principals: [],
        users: [],
      };
    if (input.action === "approve")
      return {
        type: "lyre.owner.managed",
        action: "approve",
        invitation: {
          kind: "amble-owner-v1",
          code: "123456",
          permissions: ["daemon.read", "workspace.read"],
          offer: {
            serverId: "remote-pc",
            daemonPublicKeyB64: "key",
            relayEndpoint: "relay.example:443",
            relayUseTls: true,
          },
        },
      };
    return { type: "lyre.owner.managed", action: input.action, ok: true };
  });
  try {
    const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
    await view.findByText("No devices paired yet");
    act(() => requestAddDevice());
    // The host's list is shown as it came, including a name this app does not know yet.
    await waitFor(() => expect(view.getByTestId("permission-unknown")).toBeTruthy());
    expect(view.getByTestId("permission-unknown").textContent).toContain("future.thing");
    fireEvent.click(view.getByTestId("permission-workspace-view"));
    fireEvent.change(view.getByRole("textbox", { name: "Full Access device name" }), {
      target: { value: "Laptop" },
    });
    fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
    await waitFor(() =>
      expect(manage).toHaveBeenCalledWith({
        serverId: "remote-pc",
        action: "approve",
        label: "Laptop",
        permissions: ["daemon.read", "workspace.read", "future.thing"],
      }),
    );
  } finally {
    useSessionStore.getState().clearSession("remote-pc");
  }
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
  await view.findByTestId("access-row-owner:remote-pc");
  view.rerender(<RemotePairDeviceAccessSection serverId="other-pc" />);
  expect(view.queryByRole("checkbox", { name: "Old device · remote-p" })).toBeNull();
  await view.findByTestId("access-row-owner:other-pc");
  expect(manage).toHaveBeenCalledWith(
    expect.objectContaining({ serverId: "other-pc", action: "list" }),
  );
});

it.each([
  ["free", true],
  ["pro", false],
  [undefined, false],
])("says a link needs a paid plan when the computer is %s", async (hostTier, shown) => {
  useSessionStore.getState().initializeSession("remote-pc", null);
  useSessionStore
    .getState()
    .updateSessionServerInfo("remote-pc", { serverId: "remote-pc", hostTier } as never);
  manage.mockResolvedValue({ action: "list", serverId: "remote-pc", principals: [], users: [] });
  try {
    const view = render(<RemotePairDeviceAccessSection serverId="remote-pc" />);
    await view.findByText("No devices paired yet");
    act(() => requestAddDevice());
    // Shown before the link is made, so nobody scans a code that cannot connect.
    expect(view.queryByText(/This link needs Premium/) !== null).toBe(shown);
  } finally {
    useSessionStore.getState().clearSession("remote-pc");
  }
});
