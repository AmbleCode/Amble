import { requestAddDevice } from "./add-device-request";
/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi, describe } from "vitest";
import { i18n } from "@/i18n/i18next";
import { PERMISSION_ROWS } from "@/devices/permission-model";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { ownerInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";
import { PairDeviceAccessSection } from "./section";
import { useSessionStore } from "@/stores/session-store";
vi.mock("@/projects/icons", () => ({ useProjectIcons: () => new Map() }));

const fixture = vi.hoisted(() => ({
  owner: {
    hostState: vi.fn(),
    approve: vi.fn(),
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
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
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

void i18n;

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
  fixture.owner.revoke.mockReset();
  fixture.owner.setWake.mockReset().mockResolvedValue({ ok: true });
  fixture.preview.revoke.mockReset().mockResolvedValue(undefined);
  fixture.ownerQr.mockClear();
  fixture.viewerQr.mockClear();
});

/** A row's facts and actions sit under it until it is opened. */
function openRow(view: ReturnType<typeof render>, key: string) {
  fireEvent.click(within(view.getByTestId(`access-row-${key}-toggle`)).getAllByRole("button")[0]!);
}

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
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(fixture.preview.approve).not.toHaveBeenCalled();
  fireEvent.click(view.getByTestId("permission-preset-viewer"));
  expect(view.getByText(i18n.t("deviceAccess.preset.viewerHint"))).toBeTruthy();
  expect(view.queryByTestId("permission-row-workspace")).toBeNull();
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
  const row = await view.findByTestId("access-row-user:user");
  expect(within(row).getByText("App only", { exact: true })).toBeTruthy();
  expect(within(row).getByText("Field Notes")).toBeTruthy();
  expect(within(row).queryByText(/My laptop/)).toBeNull();
  openRow(view, "user:user");
  fireEvent.click(within(row).getByRole("button", { name: "Revoke Alex phone" }));
  expect(fixture.preview.revoke).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Revoke 1 grant" }));
  await waitFor(() => expect(fixture.preview.revoke).toHaveBeenCalledWith({ deviceId: "user" }));
  expect(fixture.owner.revoke).not.toHaveBeenCalled();
});

it("names each grant's access on its row without wake switches", async () => {
  fixture.owner.hostState.mockResolvedValue({
    principals: [
      { id: "owner-1", label: "Pixel 10", permissions: [], wakeOnLan: false },
      {
        id: "owner-2",
        label: "Tablet",
        permissions: [...FULL_ACCESS_PERMISSIONS],
        wakeOnLan: true,
      },
    ],
    permissions: [],
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await view.findByTestId("access-row-owner:owner-1");
  // The badge follows what each grant holds: a narrower one is not called Full access.
  expect(view.getAllByText("Full access", { exact: true })).toHaveLength(1);
  expect(view.getAllByText("Limited", { exact: true })).toHaveLength(1);
  expect(view.queryByText("Allow wake from this device")).toBeNull();
  expect(view.queryByRole("switch", { name: /Allow wake/ })).toBeNull();
  openRow(view, "owner:owner-2");
  expect(view.getByRole("button", { name: "Revoke Tablet" })).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Select" }));
  expect(view.getByRole("checkbox", { name: /Pixel 10/ })).toBeTruthy();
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
  await view.findByRole("button", { name: "Select" });
  fireEvent.click(view.getByRole("button", { name: "Select" }));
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
  await view.findByTestId("access-row-owner:owner");
  fireEvent.click(view.getByRole("button", { name: "Select" }));
  fireEvent.click(view.getByRole("checkbox", { name: /My laptop/ }));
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
  await view.findByRole("button", { name: "Select" });
  fireEvent.click(view.getByRole("button", { name: "Select" }));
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
  await view.findByRole("button", { name: "Select" });
  fireEvent.click(view.getByRole("button", { name: "Select" }));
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

/** The label of the highlighted default. */
function chosenDefault(view: ReturnType<typeof render>) {
  const hint = (id: string) => view.queryByText(i18n.t(`deviceAccess.preset.${id}Hint`));
  return ["viewer", "collaborator", "full", "custom"].filter(hint);
}

async function openAdd() {
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  return view;
}

async function createLink(view: ReturnType<typeof render>) {
  fixture.owner.approve.mockResolvedValue({
    kind: "amble-owner-v1",
    code: "123456",
    permissions: ["workspace.read"],
    offer: {
      serverId: "server-1",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
    },
  });
  fireEvent.change(view.getByLabelText(/device name/i), { target: { value: "Phone" } });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  await waitFor(() => expect(fixture.owner.approve).toHaveBeenCalledOnce());
  return fixture.owner.approve.mock.calls[0]?.[0];
}

it("starts at Full access under Defaults, with all four choices", async () => {
  const view = await openAdd();
  expect(view.getByText("Defaults")).toBeTruthy();
  for (const id of ["viewer", "collaborator", "full", "custom"])
    expect(view.getByTestId(`permission-preset-${id}`)).toBeTruthy();
  expect(chosenDefault(view)).toEqual(["full"]);
});

it("moves to Custom when a default is changed, and back when it matches again", async () => {
  const view = await openAdd();
  fireEvent.click(view.getByTestId("permission-preset-collaborator"));
  expect(chosenDefault(view)).toEqual(["collaborator"]);
  fireEvent.click(view.getByTestId("permission-workspace-edit"));
  expect(chosenDefault(view)).toEqual(["custom"]);
  fireEvent.click(view.getByTestId("permission-workspace-view"));
  expect(chosenDefault(view)).toEqual(["collaborator"]);
});

it("keeps what is selected when Custom is tapped, and sends exactly that", async () => {
  const view = await openAdd();
  fireEvent.click(view.getByTestId("permission-preset-collaborator"));
  fireEvent.click(view.getByTestId("permission-preset-custom"));
  expect(chosenDefault(view)).toEqual(["custom"]);
  expect(view.getByTestId("permission-row-workspace")).toBeTruthy();
  expect(await createLink(view)).toEqual({ label: "Phone", permissions: ["workspace.read"] });
});

it("goes from Viewer to Custom with nothing granted", async () => {
  const view = await openAdd();
  fireEvent.click(view.getByTestId("permission-preset-viewer"));
  expect(chosenDefault(view)).toEqual(["viewer"]);
  expect(view.queryByTestId("permission-row-workspace")).toBeNull();
  fireEvent.click(view.getByTestId("permission-preset-custom"));
  expect(chosenDefault(view)).toEqual(["custom"]);
  expect(view.getByTestId("permission-row-workspace")).toBeTruthy();
  expect(
    (view.getByRole("button", { name: "Create pairing link" }) as HTMLButtonElement).disabled,
  ).toBe(true);
});

describe("single switches under Custom", () => {
  beforeEach(() => {
    Object.assign(fixture.owner, { setToggles: vi.fn() });
    useSessionStore.getState().initializeSession("host", null);
    useSessionStore.getState().updateSessionServerInfo("host", {
      serverId: "host",
      hostTier: "pro",
      features: { deviceToggles: true },
    } as never);
  });
  afterEach(() => {
    useSessionStore.getState().clearSession("host");
    Reflect.deleteProperty(fixture.owner, "setToggles");
  });

  const toggle = (view: ReturnType<typeof render>, id: string) =>
    within(view.getByTestId(`device-toggle-${id}`)).getByRole("switch");
  const isOn = (view: ReturnType<typeof render>, id: string) =>
    toggle(view, id).getAttribute("aria-checked") === "true";

  it("is only offered in Custom", async () => {
    const view = await openAdd();
    expect(view.queryByTestId("permission-single-dropped")).toBeNull();
    expect(view.queryByRole("switch", { name: "Single switches only" })).toBeNull();
    fireEvent.click(view.getByTestId("permission-preset-custom"));
    expect(view.getByRole("switch", { name: "Single switches only" })).toBeTruthy();
  });

  it("adds no more than was ticked, names the rest and sends switches", async () => {
    const view = await openAdd();
    fireEvent.click(view.getByTestId("permission-preset-collaborator"));
    fireEvent.click(view.getByTestId("permission-preset-custom"));
    fireEvent.click(view.getByRole("switch", { name: "Single switches only" }));
    expect(isOn(view, "chats.read")).toBe(true);
    expect(isOn(view, "files.read")).toBe(true);
    for (const id of ["chats.send", "files.write", "terminal"]) expect(isOn(view, id)).toBe(false);
    expect(view.queryByTestId("permission-single-dropped")).toBeNull();
    // Files without chats, which permissions cannot express.
    fireEvent.click(toggle(view, "chats.read"));
    expect(chosenDefault(view)).toEqual(["custom"]);
    expect(await createLink(view)).toEqual({ label: "Phone", toggles: ["files.read"] });
  });

  it("names what the switches leave out, and restores the ticks when turned off", async () => {
    const view = await openAdd();
    fireEvent.click(view.getByTestId("permission-preset-custom"));
    fireEvent.click(view.getByRole("switch", { name: "Single switches only" }));
    expect(view.getByTestId("permission-single-dropped").textContent).toContain("Devices");
    fireEvent.click(view.getByRole("switch", { name: "Single switches only" }));
    // Still in Custom, with the ticked permissions as they were.
    expect(chosenDefault(view)).toEqual(["custom"]);
    expect(await createLink(view)).toEqual({
      label: "Phone",
      permissions: [...FULL_ACCESS_PERMISSIONS],
    });
  });

  it("leaves the switches when a default is tapped", async () => {
    const view = await openAdd();
    fireEvent.click(view.getByTestId("permission-preset-custom"));
    fireEvent.click(view.getByRole("switch", { name: "Single switches only" }));
    fireEvent.click(view.getByTestId("permission-preset-full"));
    expect(chosenDefault(view)).toEqual(["full"]);
    expect(view.queryByTestId("device-toggle-picker")).toBeNull();
    expect(await createLink(view)).toEqual({
      label: "Phone",
      permissions: [...FULL_ACCESS_PERMISSIONS],
    });
  });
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
  expect(view.getByText(/Owners can use every project/)).toBeTruthy();
  fireEvent.change(view.getByLabelText("Device name"), {
    target: { value: "Studio MacBook" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  await waitFor(() => expect(fixture.ownerQr).toHaveBeenCalled());
  expect(fixture.owner.approve).toHaveBeenCalledExactlyOnceWith({
    label: "Studio MacBook",
    permissions: [...FULL_ACCESS_PERMISSIONS],
  });
  expect(ownerInvitationLink(JSON.stringify(offer))).toMatch(/^amble:\/\/pair#offer=/);
});

it("lets the owner choose a new device's permissions, starting from all of them", async () => {
  const offered = [...FULL_ACCESS_PERMISSIONS, "future.thing"];
  fixture.owner.hostState.mockResolvedValue({ principals: [], permissions: offered });
  fixture.owner.approve.mockResolvedValue({
    kind: "amble-owner-v1",
    code: "123456",
    permissions: offered.filter(
      (permission) => permission !== "publish.manage" && permission !== "future.thing",
    ),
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
  // Every permission the computer offers is listed and ticked; a newer name stays too.
  for (const row of PERMISSION_ROWS)
    expect(view.getByTestId(`permission-row-${row.id}`)).toBeTruthy();
  expect(view.getByTestId("permission-unknown").textContent).toContain("future.thing");
  fireEvent.click(view.getByRole("switch", { name: "Publishing" }));
  fireEvent.change(view.getByLabelText("Device name"), {
    target: { value: "Studio MacBook" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  await waitFor(() => expect(fixture.owner.approve).toHaveBeenCalledOnce());
  expect(fixture.owner.approve.mock.calls[0]?.[0]).toEqual({
    label: "Studio MacBook",
    permissions: offered.filter((permission) => permission !== "publish.manage"),
  });
});

it("needs at least one permission before creating a pairing link", async () => {
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.owner.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  fireEvent.click(view.getByTestId("permission-preset-collaborator"));
  fireEvent.click(view.getByTestId("permission-workspace-none"));
  fireEvent.click(view.getByTestId("permission-settings-none"));
  expect(
    (view.getByRole("button", { name: "Create pairing link" }) as HTMLButtonElement).disabled,
  ).toBe(true);
  expect(view.getByText("Choose at least one permission to create a pairing link.")).toBeTruthy();
  expect(fixture.owner.approve).not.toHaveBeenCalled();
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
  fireEvent.click(view.getByTestId("permission-preset-viewer"));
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
  fireEvent.change(view.getByLabelText("Device name"), {
    target: { value: "Other PC" },
  });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  const message = await view.findByText(/Permissions > Web Access/);
  expect(message.textContent).not.toContain("WEB_ACCESS_UNAVAILABLE");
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
  expect(view.queryByRole("button", { name: "Pair on this network" })).toBeNull();
  expect(view.queryByTestId("pair-device-self-hosted-link")).toBeNull();
  fireEvent.change(view.getByLabelText("Device name"), { target: { value: "Phone" } });
  fireEvent.click(view.getByRole("button", { name: "Create pairing link" }));
  const selfHosted = await view.findByTestId("pair-device-self-hosted-link");
  expect(within(selfHosted).getByRole("link").textContent).toContain("Set up your own connection");
  expect(view.queryByRole("button", { name: "Pair on this network" })).toBeNull();
  expect(view.queryByText(/Phone on the same network/)).toBeNull();
  expect(samePhone.render).not.toHaveBeenCalled();
});

it.each([
  ["free", true],
  ["pro", false],
])("says a full-access link needs a paid plan when this computer is %s", (hostTier, shown) => {
  useSessionStore.getState().initializeSession("host", null);
  useSessionStore
    .getState()
    .updateSessionServerInfo("host", { serverId: "host", hostTier } as never);
  try {
    const view = render(<PairDeviceAccessSection serverId="host" />);
    act(() => requestAddDevice());
    expect(view.queryByText(/This link needs Premium/) !== null).toBe(shown);
  } finally {
    useSessionStore.getState().clearSession("host");
  }
});

it("shows Full Access as Local and Remote, and makes no local code until asked", async () => {
  Object.assign(fixture.owner, { prepareNearby: vi.fn() });
  fixture.localServerId = "host";
  const view = render(<PairDeviceAccessSection serverId="host" />);
  act(() => requestAddDevice("host"));

  const local = within(view.getByTestId("pair-device-local"));
  expect(view.getByTestId("pair-device-remote")).toBeTruthy();
  expect(local.getByText(i18n.t("deviceList.connect.olderApps"))).toBeTruthy();
  expect(view.queryByTestId("same-network-pairing")).toBeNull();

  fireEvent.click(local.getByText(i18n.t("deviceList.connect.showLocalQr")));
  expect(local.getByTestId("same-network-pairing")).toBeTruthy();
  expect(fixture.owner.approve).not.toHaveBeenCalled();

  // The local QR grants full access, so a narrower choice takes it away.
  fireEvent.click(view.getByTestId("permission-preset-collaborator"));
  expect(view.queryByTestId("same-network-pairing")).toBeNull();
  expect(view.queryByTestId("pair-device-show-local-qr")).toBeNull();
  expect(local.getByText(i18n.t("deviceList.connect.localNeedsFull"))).toBeTruthy();
  Reflect.deleteProperty(fixture.owner, "prepareNearby");
});

it("drops the load error once a later load succeeds", async () => {
  fixture.owner.hostState.mockRejectedValueOnce(new Error("OWNER_CONNECTION_UNAVAILABLE"));
  const view = render(<PairDeviceAccessSection serverId="host" />);
  expect(await view.findByText(/built-in host isn't reachable/)).toBeTruthy();

  // The host's features arrive after the first try, which loads the list again.
  act(() => {
    useSessionStore.setState((state) => ({
      sessions: {
        ...state.sessions,
        host: { serverInfo: { features: { localPublish: true } } } as never,
      },
    }));
  });

  await waitFor(() => expect(view.queryByText(/built-in host isn't reachable/)).toBeNull());
});
