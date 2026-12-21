import { requestAddDevice } from "./add-device-request";
/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEVICE_PERMISSIONS } from "@getpaseo/protocol/remote-access";
import { ownerInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";
import { PairDeviceAccessSection } from "./section";
vi.mock("@/projects/icons", () => ({ useProjectIcons: () => new Map() }));

const fixture = vi.hoisted(() => ({
  owner: {
    hostState: vi.fn(),
    approve: vi.fn(),
    setPermissions: vi.fn(),
    revoke: vi.fn(),
    setWake: vi.fn(),
  },
  preview: { hostState: vi.fn(), approve: vi.fn(), revoke: vi.fn(), updateSavedPairings: vi.fn() },
  updateOwner: vi.fn(),
  localServerId: "host" as string | null,
  accessLevelWake: false,
  ownerQr: vi.fn((props: { invitation: string }) => {
    void props;
    return null;
  }),
  viewerQr: vi.fn(({ link, testID }: { link: string; testID?: string }) => (
    <div data-testid={testID} data-link={link} />
  )),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => fixture.localServerId,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.accessLevelWake }));
const availability = vi.hoisted(() => ({ available: true }));
vi.mock("./availability", () => ({
  usePairDeviceAccessAvailable: () => availability.available,
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  updateOwnerSavedPairings: fixture.updateOwner,
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/desktop/host", () => ({
  isElectronRuntime: () => false,
  getInstalledDesktopAppVersion: () => null,
  getDesktopHost: () => ({ remoteOwner: fixture.owner }),
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => fixture.preview,
  clientPreviewInvitationLink: vi.fn(
    ({ code }: { code: string }) => `lyre://preview#invite=${code}`,
  ),
}));
vi.mock("@/features/remote-routes/remote-access/owner-invitation-qr", () => ({
  OwnerInvitationQr: fixture.ownerQr,
}));
vi.mock("./invitation-qr", () => ({ PairingLinkQr: fixture.viewerQr }));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    children,
    footer,
  }: React.PropsWithChildren<{ visible: boolean; footer?: React.ReactNode }>) =>
    visible ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
    accessibilityLabel,
  }: React.PropsWithChildren<{
    disabled?: boolean;
    onPress?: () => void;
    accessibilityLabel?: string;
  }>) => (
    <button type="button" disabled={disabled} onClick={onPress} aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    onValueChange,
    disabled,
    accessibilityLabel,
  }: {
    value: boolean;
    onValueChange?: (value: boolean) => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => {
    const handleChange = React.useCallback(() => onValueChange?.(!value), [onValueChange, value]);
    return (
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={accessibilityLabel}
        disabled={disabled}
        onClick={handleChange}
      />
    );
  },
}));

beforeEach(() => {
  vi.stubGlobal("React", React);
  availability.available = true;
  fixture.localServerId = "host";
  fixture.updateOwner.mockReset().mockResolvedValue(undefined);
  fixture.preview.updateSavedPairings.mockReset().mockResolvedValue(undefined);
  fixture.owner.approve.mockClear();
  fixture.owner.revoke.mockClear();
  fixture.owner.hostState.mockReset().mockResolvedValue({ principals: [], permissions: [] });
  fixture.preview.hostState.mockReset().mockResolvedValue({ devices: [], targets: [] });
  fixture.preview.approve
    .mockReset()
    .mockImplementation(async ({ workspaceId }: { workspaceId: string }) => ({
      code: workspaceId,
      offer: {},
    }));
  fixture.owner.approve.mockReset();
  fixture.owner.setPermissions.mockReset().mockResolvedValue({ ok: true });
  fixture.owner.revoke.mockReset();
  fixture.owner.setWake.mockReset().mockResolvedValue({ ok: true });
  fixture.preview.revoke.mockReset().mockResolvedValue(undefined);
  fixture.ownerQr.mockClear();
  fixture.viewerQr.mockClear();
});

it("guides user invitations without claiming enrollment", async () => {
  const targets = [
    { workspaceId: "notes", scriptName: "dev", title: "Field Notes" },
    { workspaceId: "stock", scriptName: "dev", title: "Stockroom" },
  ];
  fixture.preview.hostState.mockResolvedValue({ devices: [], targets });
  const onPaired = vi.fn();
  const view = render(<PairDeviceAccessSection serverId="host" onPairingComplete={onPaired} />);
  await waitFor(() => expect(fixture.preview.hostState).toHaveBeenCalledOnce());
  expect(view.queryByRole("button", { name: "Invite a user" })).toBeNull();
  expect(view.queryByRole("button", { name: "Add a device" })).toBeNull();
  act(() => requestAddDevice());
  expect(view.getByRole("button", { name: "Viewer — shared apps only" })).toBeTruthy();
  expect(view.getByText("They can: Open and interact with the apps you select")).toBeTruthy();
  expect(
    view.getByText("They can't: Access agents, files, terminals or computer settings"),
  ).toBeTruthy();
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(fixture.preview.approve).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Viewer — shared apps only" }));
  expect(view.queryByText(/tester/i)).toBeNull();
  fireEvent.change(view.getByLabelText("Viewer device name"), { target: { value: "Alex phone" } });
  fireEvent.click(view.getByRole("checkbox", { name: "Field Notes" }));
  const create = view.getByRole("button", { name: "Create invitations" });
  await waitFor(() => expect((create as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(create);
  expect(await view.findByRole("button", { name: "Copy invitation for Field Notes" })).toBeTruthy();
  expect(fixture.preview.approve).toHaveBeenCalledWith({
    workspaceId: "notes",
    scriptName: "dev",
    label: "Alex phone",
  });
  expect(fixture.preview.approve).toHaveBeenCalledOnce();
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(onPaired).not.toHaveBeenCalled();
  expect(view.getByText(/Invitations ready for Alex phone/)).toBeTruthy();
  expect(view.queryByText(/access shared with/)).toBeNull();
});

it("separates user grants from development devices and revokes only the selected grant", async () => {
  fixture.owner.hostState.mockResolvedValue({
    principals: [{ id: "owner", label: "My laptop" }],
    permissions: [],
  });
  fixture.preview.hostState.mockResolvedValue({
    targets: [{ workspaceId: "notes", scriptName: "dev", title: "Field Notes" }],
    devices: [{ id: "user", label: "Alex phone", workspaceId: "notes", scriptName: "dev" }],
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  const users = (await view.findByRole("heading", { name: "Viewers" })).parentElement!;
  expect(within(users).getByText("Alex phone · user · Field Notes")).toBeTruthy();
  expect(within(users).queryByText("Viewer", { exact: true })).toBeNull();
  expect(within(users).queryByText(/My laptop/)).toBeNull();
  fireEvent.click(within(users).getByRole("button", { name: "Revoke Alex phone" }));
  expect(fixture.preview.revoke).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Revoke 1 grant" }));
  await waitFor(() => expect(fixture.preview.revoke).toHaveBeenCalledWith({ deviceId: "user" }));
  expect(fixture.owner.revoke).not.toHaveBeenCalled();
});

it("omits row access badges and wake switches without changing saved grants", async () => {
  fixture.owner.hostState.mockResolvedValue({
    principals: [
      { id: "owner-1", label: "Pixel 10", permissions: [], wakeOnLan: false },
      { id: "owner-2", label: "Tablet", permissions: [], wakeOnLan: true },
    ],
    permissions: [],
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await view.findByRole("heading", { name: "Full Access devices" });
  expect(view.queryByText("Full Access", { exact: true })).toBeNull();
  expect(view.queryByText("Allow wake from this device")).toBeNull();
  expect(view.queryByRole("switch", { name: /Allow wake/ })).toBeNull();
  expect(view.getByRole("checkbox", { name: /Pixel 10/ })).toBeTruthy();
  expect(view.getByRole("button", { name: "Revoke Tablet" })).toBeTruthy();
  expect(fixture.owner.setWake).not.toHaveBeenCalled();
  expect(fixture.owner.revoke).not.toHaveBeenCalled();
});
afterEach(cleanup);
it("modern hosts use Overview access levels without individual wake switches", async () => {
  fixture.accessLevelWake = true;
  fixture.owner.hostState.mockResolvedValue({
    principals: [{ id: "owner-1", label: "Pixel 10", permissions: [], wakeOnLan: true }],
    permissions: [],
  });
  try {
    const view = render(<PairDeviceAccessSection serverId="host" />);
    await view.findByText(/Pixel 10/);
    expect(view.queryByRole("switch", { name: /Allow wake/ })).toBeNull();
    expect(fixture.owner.setWake).not.toHaveBeenCalled();
  } finally {
    fixture.accessLevelWake = false;
  }
});

it.each(["remote-host", ""])(
  "does not mount local management for an unresolved or remote target: %s",
  (serverId) => {
    if (!serverId) fixture.localServerId = null;
    const view = render(<PairDeviceAccessSection serverId={serverId} />);
    expect(view.getByText(/Open Pair Device on the selected host/)).toBeTruthy();
    expect(view.queryByRole("button", { name: "Add a device" })).toBeNull();
    expect(fixture.owner.hostState).not.toHaveBeenCalled();
    expect(fixture.preview.hostState).not.toHaveBeenCalled();
    expect(fixture.owner.approve).not.toHaveBeenCalled();
    expect(fixture.owner.revoke).not.toHaveBeenCalled();
  },
);

it("resolves an unscoped local page through the trusted desktop host identity", async () => {
  const view = render(<PairDeviceAccessSection />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  expect(view.getByRole("button", { name: "Refresh devices" })).toBeTruthy();
});

it("retires a local refresh when the selected host changes", async () => {
  let finish: ((value: { principals: never[]; permissions: never[] }) => void) | undefined;
  fixture.owner.hostState.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  view.rerender(<PairDeviceAccessSection serverId="remote-host" />);
  finish?.({ principals: [], permissions: [] });
  await waitFor(() => expect(view.getByText(/Open Pair Device on the selected host/)).toBeTruthy());
  expect(view.queryByRole("button", { name: "Add a device" })).toBeNull();
  expect(fixture.owner.hostState).toHaveBeenCalledOnce();
});

it("refreshing access completes its operation instead of invalidating its own busy-state cleanup", async () => {
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  const refresh = view.getByRole("button", { name: "Refresh devices" });
  expect(view.queryByRole("button", { name: "Update saved pairings" })).toBeNull();
  expect(fixture.updateOwner).not.toHaveBeenCalled();
  expect(fixture.preview.updateSavedPairings).not.toHaveBeenCalled();
  fireEvent.click(refresh);
  await waitFor(() =>
    expect(view.getByText("Devices, apps and saved pairings refreshed.")).toBeTruthy(),
  );
  expect(fixture.updateOwner).toHaveBeenCalledOnce();
  expect(fixture.preview.updateSavedPairings).toHaveBeenCalledOnce();
  expect((refresh as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(refresh);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledTimes(3));
  expect((refresh as HTMLButtonElement).disabled).toBe(false);
});

it("reloads the local list even when a saved pairing needs fresh approval", async () => {
  fixture.updateOwner.mockRejectedValueOnce(new Error("PAIRING_REAPPROVAL_REQUIRED"));
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  fireEvent.click(view.getByRole("button", { name: "Refresh devices" }));
  await waitFor(() =>
    expect(view.getByText(/Devices and apps refreshed.*needs a new invitation/)).toBeTruthy(),
  );
  expect(fixture.preview.updateSavedPairings).toHaveBeenCalledOnce();
  expect(fixture.owner.hostState).toHaveBeenCalledTimes(2);
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(fixture.owner.revoke).not.toHaveBeenCalled();
  expect(view.queryByText("Devices, apps and saved pairings refreshed.")).toBeNull();
});

it("a remote selection refreshes only this client's saved pairings, never local host management", async () => {
  const view = render(<PairDeviceAccessSection serverId="remote-host" />);
  fireEvent.click(view.getByRole("button", { name: "Refresh devices and apps" }));
  await waitFor(() => expect(view.getByText("Devices and apps refreshed.")).toBeTruthy());
  expect(fixture.updateOwner).toHaveBeenCalledOnce();
  expect(fixture.preview.updateSavedPairings).toHaveBeenCalledOnce();
  expect(fixture.owner.hostState).not.toHaveBeenCalled();
  expect(fixture.preview.hostState).not.toHaveBeenCalled();
});

it("coalesces repeat clicks and retires the list reload when the host selection changes", async () => {
  let complete!: () => void;
  fixture.updateOwner.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      complete = resolve;
    }),
  );
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  const refresh = view.getByRole("button", { name: "Refresh devices" });
  fireEvent.click(refresh);
  fireEvent.click(refresh);
  expect(fixture.updateOwner).toHaveBeenCalledOnce();
  view.rerender(<PairDeviceAccessSection serverId="remote-host" />);
  complete();
  await waitFor(() => expect(fixture.preview.updateSavedPairings).toHaveBeenCalledOnce());
  expect(fixture.owner.hostState).toHaveBeenCalledOnce();
  expect(view.queryByText("Devices, apps and saved pairings refreshed.")).toBeNull();
});

it("selects multiple grants, confirms once and routes each revocation to its authority", async () => {
  fixture.owner.hostState.mockResolvedValue({
    principals: [{ id: "owner", label: "My laptop" }],
    permissions: [],
  });
  fixture.preview.hostState.mockResolvedValue({
    targets: [],
    devices: [{ id: "user", label: "Alex", workspaceId: "notes", scriptName: "dev" }],
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await view.findByRole("heading", { name: "Full Access devices" });
  fireEvent.click(view.getByRole("button", { name: "Select all" }));
  expect(view.getByText("2 selected")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Revoke selected" }));
  expect(fixture.owner.revoke).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Revoke 2 grants" }));
  await view.findByText(/Requests finished. 2 of 2 grants revoked/);
  expect(fixture.owner.revoke).toHaveBeenCalledExactlyOnceWith({ principalId: "owner" });
  expect(fixture.preview.revoke).toHaveBeenCalledExactlyOnceWith({ deviceId: "user" });
});

it("replaces selected host grants with only chosen app invitations after explicit review", async () => {
  fixture.owner.hostState.mockResolvedValue({
    principals: [
      { id: "owner", label: "My laptop" },
      { id: "other", label: "Other laptop" },
    ],
    permissions: [],
  });
  fixture.preview.hostState.mockResolvedValue({
    devices: [],
    targets: [
      { workspaceId: "notes", scriptName: "dev", title: "Notes" },
      { workspaceId: "stock", scriptName: "start", title: "Stock" },
    ],
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  fireEvent.click(await view.findByRole("checkbox", { name: /My laptop/ }));
  fireEvent.click(view.getByRole("button", { name: "Change permissions" }));
  expect(
    (view.getByRole("button", { name: "Revoke and create invitations" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(view.getByRole("checkbox", { name: "Viewer" }));
  fireEvent.click(view.getByRole("checkbox", { name: "Notes" }));
  expect(fixture.owner.revoke).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Revoke and create invitations" }));
  await view.findByText(/Requests finished. 1 of 1 grants revoked/);
  expect(fixture.owner.revoke).toHaveBeenCalledExactlyOnceWith({ principalId: "owner" });
  expect(fixture.preview.approve).toHaveBeenCalledExactlyOnceWith({
    workspaceId: "notes",
    scriptName: "dev",
    label: "My laptop",
  });
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(view.getByRole("button", { name: /Copy invitation.*Notes/ })).toBeTruthy();
});

it("canceling a bulk review never mutates grants", async () => {
  fixture.owner.hostState.mockResolvedValue({
    principals: [{ id: "owner", label: "Laptop" }],
    permissions: [],
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await view.findByRole("heading", { name: "Full Access devices" });
  fireEvent.click(view.getByRole("button", { name: "Select all" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke selected" }));
  fireEvent.click(view.getByRole("button", { name: "Cancel" }));
  expect(view.queryByRole("button", { name: "Revoke 1 grant" })).toBeNull();
  expect(fixture.owner.revoke).not.toHaveBeenCalled();
});

it("prevents duplicate bulk submissions and retires queued revocations on host change", async () => {
  let finish!: () => void;
  fixture.owner.hostState.mockResolvedValue({
    principals: [
      { id: "first", label: "First" },
      { id: "second", label: "Second" },
    ],
    permissions: [],
  });
  fixture.owner.revoke.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await view.findByRole("heading", { name: "Full Access devices" });
  fireEvent.click(view.getByRole("button", { name: "Select all" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke selected" }));
  const apply = view.getByRole("button", { name: "Revoke 2 grants" });
  fireEvent.click(apply);
  fireEvent.click(apply);
  await waitFor(() => expect(fixture.owner.revoke).toHaveBeenCalledOnce());
  view.rerender(<PairDeviceAccessSection serverId="remote-host" />);
  finish();
  await waitFor(() => expect(view.getByText(/Open Pair Device on the selected host/)).toBeTruthy());
  expect(fixture.owner.revoke).toHaveBeenCalledExactlyOnceWith({ principalId: "first" });
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(view.queryByText(/Requests finished/)).toBeNull();
});

it("offers owner, then user", async () => {
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  const accessChoices = ["Full Access", "Viewer — shared apps only"];
  // The chooser reads top to bottom, so the rendered order is the offer order.
  const renderedOrder = view
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label"))
    .filter((label) => accessChoices.includes(label ?? ""));
  expect(renderedOrder).toEqual(accessChoices);
});

it("keeps an explicit owner invitation with the full-access warning", async () => {
  const offer = {
    kind: "amble-owner-v1",
    code: "123456",
    permissions: ["daemon.read"],
    offer: {
      serverId: "server-1",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
    },
  };
  fixture.owner.approve.mockResolvedValue(offer);
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  fireEvent.click(view.getByRole("button", { name: "Full Access" }));
  expect(view.getByText(/Owner devices can use the projects/)).toBeTruthy();
  fireEvent.change(view.getByLabelText("Full Access device name"), {
    target: { value: "Studio MacBook" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  await waitFor(() => expect(fixture.ownerQr).toHaveBeenCalled());
  expect(fixture.owner.approve).toHaveBeenCalledExactlyOnceWith({
    label: "Studio MacBook",
    permissions: [...DEVICE_PERMISSIONS],
  });
  expect(ownerInvitationLink(JSON.stringify(offer))).toMatch(/^lyre:\/\/pair#offer=/);
});

it("creates an owner invitation with only the chosen permission groups", async () => {
  fixture.owner.approve.mockResolvedValue({
    kind: "amble-owner-v1",
    code: "123456",
    permissions: ["daemon.read", "daemon.manage"],
    offer: {
      serverId: "server-1",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
    },
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  fireEvent.click(view.getByRole("button", { name: "Full Access" }));
  fireEvent.click(view.getByRole("checkbox", { name: "Automation & desktop" }));
  fireEvent.change(view.getByLabelText("Full Access device name"), {
    target: { value: "Limited tablet" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  await waitFor(() =>
    expect(fixture.owner.approve).toHaveBeenCalledExactlyOnceWith({
      label: "Limited tablet",
      permissions: DEVICE_PERMISSIONS.filter(
        (permission) => permission !== "automation.manage" && permission !== "desktop.use",
      ),
    }),
  );
});

it("edits an owner device's permission groups through the host bridge", async () => {
  fixture.owner.hostState.mockResolvedValue({
    principals: [
      {
        id: "tablet",
        label: "Tablet",
        permissions: [...DEVICE_PERMISSIONS],
      },
    ],
    permissions: [...DEVICE_PERMISSIONS],
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  fireEvent.click(await view.findByRole("button", { name: "Edit access for Tablet" }));
  expect(
    view.getByRole("checkbox", { name: "Automation & desktop" }).getAttribute("aria-checked"),
  ).toBe("true");
  fireEvent.click(view.getByRole("checkbox", { name: "Automation & desktop" }));
  fireEvent.click(view.getByRole("button", { name: "Save permissions" }));
  await waitFor(() =>
    expect(fixture.owner.setPermissions).toHaveBeenCalledExactlyOnceWith({
      principalId: "tablet",
      permissions: DEVICE_PERMISSIONS.filter(
        (permission) => permission !== "automation.manage" && permission !== "desktop.use",
      ),
    }),
  );
});

it("shows a user QR code per app invitation encoding the same link as the copy fallback", async () => {
  const targets = [
    { workspaceId: "notes", scriptName: "dev", title: "Field Notes" },
    { workspaceId: "stock", scriptName: "dev", title: "Stockroom" },
  ];
  fixture.preview.hostState.mockResolvedValue({ devices: [], targets });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.preview.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  fireEvent.click(view.getByRole("button", { name: "Viewer — shared apps only" }));
  expect(fixture.viewerQr).not.toHaveBeenCalled();
  fireEvent.change(view.getByLabelText("Viewer device name"), { target: { value: "Alex phone" } });
  fireEvent.click(view.getByRole("checkbox", { name: "Field Notes" }));
  fireEvent.click(view.getByRole("checkbox", { name: "Stockroom" }));
  fireEvent.click(view.getByRole("button", { name: "Create invitations" }));
  await waitFor(() => expect(fixture.viewerQr).toHaveBeenCalledTimes(2));
  const links = fixture.viewerQr.mock.calls.map((call) => (call[0] as { link: string }).link);
  expect(links).toEqual(["lyre://preview#invite=notes", "lyre://preview#invite=stock"]);
  expect(view.getByTestId("pair-device-viewer-qr-Field Notes").getAttribute("data-link")).toBe(
    "lyre://preview#invite=notes",
  );
  expect(view.getByTestId("pair-device-viewer-qr-Stockroom").getAttribute("data-link")).toBe(
    "lyre://preview#invite=stock",
  );
  expect(view.getByRole("button", { name: "Copy invitation for Field Notes" })).toBeTruthy();
  expect(view.getByRole("button", { name: "Copy invitation for Stockroom" })).toBeTruthy();
  expect(view.getByTestId("pair-device-self-hosted-link")).toBeTruthy();
});

it("renders no QR while the host is unavailable", () => {
  const view = render(<PairDeviceAccessSection serverId="remote-host" />);
  expect(view.getByText(/Open Pair Device on the selected host/)).toBeTruthy();
  expect(view.queryByRole("button", { name: "Add a device" })).toBeNull();
  expect(fixture.ownerQr).not.toHaveBeenCalled();
  expect(fixture.viewerQr).not.toHaveBeenCalled();
});

it("renders nothing on a client device that must not manage host devices", () => {
  availability.available = false;
  const view = render(<PairDeviceAccessSection serverId="host" />);
  expect(view.container.firstChild).toBeNull();
  expect(fixture.owner.hostState).not.toHaveBeenCalled();
  expect(fixture.preview.hostState).not.toHaveBeenCalled();
});

it("explains disabled web connections before showing or copying an owner invitation", async () => {
  fixture.owner.approve.mockRejectedValue(new Error("WEB_ACCESS_UNAVAILABLE"));
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  fireEvent.click(view.getByRole("button", { name: "Full Access" }));
  fireEvent.change(view.getByLabelText("Full Access device name"), {
    target: { value: "Other PC" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  expect(await view.findByText(/Permissions > Web Access/)).toBeTruthy();
  expect(view.queryByLabelText("Full Access invitation")).toBeNull();
  expect(fixture.ownerQr).not.toHaveBeenCalled();
});

const samePhone = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock("./own-phone", () => ({
  OwnPhonePairing: ({ serverId }: { serverId: string }) => {
    samePhone.render(serverId);
    return <div data-testid="same-network-pairing" />;
  },
}));

it("shows only the relay link and the self-hosted option, with no second same-network card", async () => {
  fixture.owner.approve.mockResolvedValue({
    kind: "amble-owner-v1",
    code: "123456",
    permissions: ["daemon.read"],
    offer: {
      serverId: "server-1",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
    },
  });
  samePhone.render.mockClear();
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  fireEvent.click(view.getByRole("button", { name: "Full Access" }));
  expect(view.queryByRole("button", { name: "Pair on this network" })).toBeNull();
  expect(view.queryByTestId("pair-device-self-hosted-link")).toBeNull();
  fireEvent.change(view.getByLabelText("Full Access device name"), { target: { value: "Phone" } });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  const selfHosted = await view.findByTestId("pair-device-self-hosted-link");
  expect(within(selfHosted).getByRole("link").textContent).toContain("Set up your own connection");
  expect(view.queryByRole("button", { name: "Pair on this network" })).toBeNull();
  expect(view.queryByText(/Phone on the same network/)).toBeNull();
  expect(samePhone.render).not.toHaveBeenCalled();
});
