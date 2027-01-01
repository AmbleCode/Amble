/** @vitest-environment jsdom */
import { i18n } from "@/i18n/i18next";
import React, { useCallback } from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
import { ownerLanPinLink } from "@getpaseo/protocol/owner-lan";
import { OwnPhonePairing } from "./own-phone";
import { JoinHostPairing } from "./join-host";
import { ownerLanInvitationLink } from "../../remote-routes/remote-access/owner-invitation";
import { readOwnerPairingInput } from "./owner-pairing-input";

const fixture = vi.hoisted(() => ({
  localId: "host" as string | null,
  platform: "native" as "native" | "electron" | "web",
  owner: {
    hostState: vi.fn(),
    lanState: vi.fn(),
    saveLan: vi.fn(),
    lanPin: vi.fn(),
    approve: vi.fn(),
    prepareNearby: vi.fn(),
    nearbyState: vi.fn(),
  },
  restart: vi.fn(),
  copy: vi.fn(),
  discover: vi.fn(),
  stop: vi.fn(),
  request: vi.fn(),
  enroll: vi.fn(),
  verify: vi.fn(),
  qr: vi.fn(),
  upsert: vi.fn(),
  paired: vi.fn(),
  camera: true,
  cameraPermissions: vi.fn(),
  scan: null as null | ((result: { data: string }) => void),
}));
void i18n;

vi.mock("@/hooks/use-is-local-daemon", () => ({ useLocalDaemonServerId: () => fixture.localId }));
// Method availability follows the device: a camera phone scans QR, a desktop
// shows nearby through the Electron bridge, and a plain browser gets QR and Link.
vi.mock("@/constants/platform", () => ({
  get isNative() {
    return fixture.platform === "native";
  },
  get isWeb() {
    return fixture.platform !== "native";
  },
  isDev: false,
  getIsElectron: () => fixture.platform === "electron",
  getIsElectronMac: () => false,
}));
vi.mock("@/constants/build-profile", () => ({ isFdroidBuild: false }));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ remoteOwner: fixture.owner }),
  isElectronRuntime: () => false,
}));
vi.mock("@/desktop/daemon/desktop-daemon", () => ({ restartDesktopDaemon: fixture.restart }));
vi.mock("expo-clipboard", () => ({ setStringAsync: fixture.copy }));
vi.mock("@/features/remote-routes/remote-access", async () => ({
  ...(await import("../../remote-routes/remote-access/owner-invitation")),
  OwnerInvitationQr: () => {
    fixture.qr();
    return <div>Verification QR</div>;
  },
}));
vi.mock("./host-discovery", () => ({
  discoverNearbyHosts: fixture.discover,
  stopNearbyDiscovery: fixture.stop,
  subscribeNearbyHosts: vi.fn(() => () => {}),
}));
vi.mock("./direct-pairing", () => ({ requestDirectPairing: fixture.request }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostMutations: () => ({
    enrollHost: fixture.enroll,
    upsertConnectionFromOfferUrl: fixture.upsert,
  }),
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  getOwnerEnrollmentClient: () => ({ enroll: vi.fn() }),
  verifyNearbyOwner: fixture.verify,
}));
vi.mock("expo-camera", () => ({
  useCameraPermissions: () => {
    fixture.cameraPermissions();
    return [{ granted: fixture.camera }, vi.fn()];
  },
  CameraView: ({ onBarcodeScanned }: { onBarcodeScanned: (result: { data: string }) => void }) => {
    fixture.scan = onBarcodeScanned;
    return <div>Camera preview</div>;
  },
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: ({
    accessibilityLabel,
    onChangeText,
  }: {
    accessibilityLabel: string;
    onChangeText: (value: string) => void;
  }) => {
    const change = useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => {
        onChangeText(event.target.value);
      },
      [onChangeText],
    );
    return <input aria-label={accessibilityLabel} onChange={change} />;
  },
}));

const pin = {
  kind: "amble-owner-lan-v1",
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  endpoint: { address: "192.168.1.2", port: 6792 },
};
const link = ownerLanPinLink(pin);
const lan = {
  saved: { enabled: false },
  active: true,
  locked: false,
  restartRequired: false,
  effective: { interfaceName: "en0", address: "192.168.1.2", port: 6792 },
  choices: [{ interfaceName: "en0", address: "192.168.1.2" }],
};
beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.localId = "host";
  fixture.platform = "native";
  fixture.camera = true;
  fixture.cameraPermissions.mockClear();
  fixture.scan = null;
  fixture.owner.hostState
    .mockReset()
    .mockResolvedValue({ serverId: "host", permissions: [...DAEMON_PERMISSIONS], principals: [] });
  fixture.owner.lanState.mockReset().mockResolvedValue(lan);
  fixture.owner.lanPin.mockReset().mockResolvedValue(pin);
  fixture.owner.approve.mockReset().mockResolvedValue({ code: "123456" });
  const invitation = {
    kind: "amble-owner-lan-enrollment-v1",
    code: "123456",
    offer: pin,
    permissions: [...DAEMON_PERMISSIONS],
  };
  fixture.owner.prepareNearby.mockReset().mockResolvedValue(invitation);
  fixture.owner.nearbyState.mockReset().mockResolvedValue({ requested: false });
  fixture.qr.mockClear();
  fixture.verify.mockReset().mockResolvedValue(invitation);
  fixture.owner.saveLan.mockReset().mockResolvedValue(lan);
  fixture.restart.mockReset().mockResolvedValue({});
  fixture.copy.mockReset().mockResolvedValue(undefined);
  fixture.discover
    .mockReset()
    .mockResolvedValue([{ name: "My Mac", baseUrl: "http://192.168.1.2:6792", transport: "http" }]);
  fixture.stop.mockReset().mockResolvedValue(undefined);
  fixture.request.mockReset().mockResolvedValue(undefined);
  fixture.enroll.mockReset().mockResolvedValue({ serverId: "host" });
  fixture.upsert.mockReset().mockResolvedValue({ serverId: "host" });
  fixture.paired.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function showOwn() {
  const view = render(<OwnPhonePairing serverId="host" onPaired={fixture.paired} />);
  await act(async () => {});
  return view;
}
test("allowing a pending LAN search lists computers without pairing or advancing", async () => {
  let finishSearch!: (hosts: unknown[]) => void;
  fixture.discover.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishSearch = resolve;
      }),
  );
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  await waitFor(() => expect(fixture.discover).toHaveBeenCalledTimes(1));
  await act(async () => {
    finishSearch([{ name: "My Mac", baseUrl: "http://192.168.1.2:6792", transport: "http" }]);
  });
  await view.findByText("My Mac");
  expect(fixture.paired).not.toHaveBeenCalled();
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.enroll).not.toHaveBeenCalled();
});
test("own phone pairing prepares a single invitation automatically and shares a complete link", async () => {
  const view = await showOwn();
  expect(view.queryByText(/User — shared apps only|Developer — full computer access/i)).toBeNull();
  expect(view.queryByText("Pair my phone")).toBeNull();
  expect(view.queryByText("123456")).toBeNull();
  // The remote pairing layout is one view: the QR code and the link, with no method tabs.
  await view.findByText("Verification QR");
  expect(view.getByText(/Scan with Amble on your phone/)).toBeTruthy();
  expect(view.queryByText("Nearby")).toBeNull();
  expect(view.queryByText("QR code")).toBeNull();
  expect(view.queryByText("Copy pairing link")).toBeNull();
  expect(fixture.owner.prepareNearby).toHaveBeenCalledTimes(1);
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Copy"));
  await waitFor(() =>
    expect(fixture.copy).toHaveBeenCalledWith(
      ownerLanInvitationLink({
        kind: "amble-owner-lan-enrollment-v1",
        offer: pin,
        code: "123456",
        permissions: [...DAEMON_PERMISSIONS],
      }),
    ),
  );
  await view.findByText("Copied");
  expect(view.getByText(/Treat this link like a password/)).toBeTruthy();
  expect(fixture.owner.prepareNearby).toHaveBeenCalledTimes(1);
  expect(fixture.restart).not.toHaveBeenCalled();
});
test("local networking is enabled only after the displayed restart action", async () => {
  fixture.owner.lanState
    .mockResolvedValueOnce({ ...lan, active: false })
    .mockResolvedValueOnce({ ...lan, active: false })
    .mockResolvedValue(lan);
  const view = await showOwn();
  expect(view.getByText("This restarts Amble on this computer.")).toBeTruthy();
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Enable local pairing"));
  await view.findByText("Verification QR");
  expect(fixture.owner.saveLan).toHaveBeenCalledWith({
    enabled: true,
    interfaceName: "en0",
    address: "192.168.1.2",
    port: 6792,
  });
  expect(fixture.restart).toHaveBeenCalledTimes(1);
});
test("unavailable LAN never causes an automatic restart or approval", async () => {
  fixture.owner.lanState.mockResolvedValue({ ...lan, active: false });
  const view = await showOwn();
  await view.findByText("Enable local pairing");
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
  expect(fixture.restart).not.toHaveBeenCalled();
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(fixture.owner.prepareNearby).not.toHaveBeenCalled();
});
test("remote host selection cannot mount or call local pairing management", () => {
  const view = render(<OwnPhonePairing serverId="other" />);
  expect(view.getByText(/PAIR_DEVICE_HOST_REQUIRED/)).toBeTruthy();
  expect(fixture.owner.lanState).not.toHaveBeenCalled();
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(fixture.owner.prepareNearby).not.toHaveBeenCalled();
});
test("host identity drift cannot approve an invitation", async () => {
  fixture.owner.hostState.mockResolvedValue({
    serverId: "other",
    permissions: [...DAEMON_PERMISSIONS],
    principals: [],
  });
  const view = await showOwn();
  await view.findByText(/OWNER_LAN_UNAVAILABLE/);
  expect(fixture.owner.lanPin).not.toHaveBeenCalled();
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(fixture.owner.prepareNearby).not.toHaveBeenCalled();
});
test("leaving pairing retires pending local identity reads before approval", async () => {
  let complete!: (value: typeof pin) => void;
  fixture.owner.lanPin.mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const view = await showOwn();
  await waitFor(() => expect(fixture.owner.lanPin).toHaveBeenCalled());
  view.unmount();
  await act(async () => complete(pin));
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(fixture.owner.prepareNearby).not.toHaveBeenCalled();
});
test("Nearby requests the host code dialog and a verified six-digit code enrolls automatically", async () => {
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(await view.findByText("My Mac"));
  await view.findByLabelText("Pairing code");
  expect(fixture.stop).toHaveBeenCalled();
  expect(fixture.request).toHaveBeenCalledWith("http://192.168.1.2:6792", expect.any(AbortSignal));
  expect(view.getByText("Choose another computer")).toBeTruthy();
  expect(view.queryByText("Camera preview")).toBeNull();
  expect(view.queryByText("Allow camera")).toBeNull();
  expect(fixture.scan).toBeNull();
  expect(fixture.cameraPermissions).not.toHaveBeenCalled();
  expect(fixture.enroll).not.toHaveBeenCalled();
  expect(view.getByLabelText("Pairing code")).toBeTruthy();
  expect(fixture.enroll).not.toHaveBeenCalled();
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  await waitFor(() => expect(fixture.paired).toHaveBeenCalledWith("host", expect.any(Function)));
  expect(fixture.enroll.mock.calls[0]![0].invitation).toMatchObject({
    kind: "amble-owner-lan-enrollment-v1",
    code: "123456",
    offer: pin,
  });
});
test("a rejected nearby verification never reaches enrollment and can retry", async () => {
  fixture.verify.mockRejectedValueOnce(new Error("private network detail"));
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(await view.findByText("My Mac"));
  await view.findByLabelText("Pairing code");
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  await view.findByText(/OWNER_INVITATION_DENIED/);
  expect(view.queryByText(/private network detail/)).toBeNull();
  expect(fixture.enroll).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Try again"));
  await waitFor(() => expect(fixture.paired).toHaveBeenCalledTimes(1));
});
test("a host rate limit reads as a rate limit, never as a wrong code", async () => {
  fixture.verify.mockRejectedValueOnce(new Error("OWNER_PAIRING_RATE_LIMITED"));
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(await view.findByText("My Mac"));
  await view.findByLabelText("Pairing code");
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  await view.findByText(/OWNER_PAIRING_RATE_LIMITED/);
  expect(view.queryByText(/OWNER_INVITATION_DENIED/)).toBeNull();
  expect(fixture.enroll).not.toHaveBeenCalled();
});
test("changing methods aborts a pending nearby proof before enrollment", async () => {
  let complete!: (value: unknown) => void;
  fixture.verify.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(await view.findByText("My Mac"));
  await view.findByLabelText("Pairing code");
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  const signal = fixture.verify.mock.calls[0]![1] as AbortSignal;
  fireEvent.click(view.getByText("Link"));
  expect(signal.aborted).toBe(true);
  await act(async () =>
    complete({
      kind: "amble-owner-lan-enrollment-v1",
      offer: pin,
      code: "123456",
      permissions: [...DAEMON_PERMISSIONS],
    }),
  );
  expect(fixture.enroll).not.toHaveBeenCalled();
  expect(fixture.paired).not.toHaveBeenCalled();
});

test("pasted host verification requires its code; user links never become owner access", async () => {
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(view.getByText("Link"));
  fireEvent.change(view.getByLabelText("Pairing link"), {
    target: { value: "lyre://preview#invite=fixture" },
  });
  await view.findByText(/OWNER_INVITATION_DENIED/);
  expect(fixture.upsert).not.toHaveBeenCalled();
  fireEvent.change(view.getByLabelText("Pairing link"), { target: { value: link } });
  await view.findByLabelText("Pairing code");
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123" } });
  expect(fixture.enroll).not.toHaveBeenCalled();
});
test("a pasted owner invitation reports the host's verdict, never a wrong code", async () => {
  fixture.enroll.mockRejectedValueOnce(new Error("OWNER_PAIRING_RATE_LIMITED"));
  const invitation = ownerLanInvitationLink({
    kind: "amble-owner-lan-enrollment-v1",
    code: "123456",
    offer: pin,
    permissions: [...DAEMON_PERMISSIONS],
  });
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(view.getByText("Link"));
  fireEvent.change(view.getByLabelText("Pairing link"), { target: { value: invitation } });
  await view.findByText(/OWNER_PAIRING_RATE_LIMITED/);
  expect(view.queryByText(/OWNER_INVITATION_DENIED/)).toBeNull();
  expect(view.queryByText(/Check the six-digit code/)).toBeNull();
  expect(fixture.paired).not.toHaveBeenCalled();
});

test("leaving a pending enrollment keeps committed pairing ownership but cannot advance setup", async () => {
  let complete!: (value: { serverId: string }) => void;
  fixture.enroll.mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(view.getByText("QR code"));
  await act(async () => fixture.scan?.({ data: link }));
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  await waitFor(() => expect(fixture.enroll).toHaveBeenCalled());
  view.unmount();
  await act(async () => complete({ serverId: "host" }));
  expect(fixture.paired).not.toHaveBeenCalled();
});
test("owner-link input rejects unapproved legacy offers and oversized payloads", () => {
  expect(() => readOwnerPairingInput("x".repeat(8193))).toThrow("OWNER_INVITATION_DENIED");
  const raw = {
    v: 2,
    serverId: "host",
    daemonPublicKeyB64: pin.daemonPublicKeyB64,
    relay: { endpoint: "relay.invalid:443", useTls: true },
  };
  const encode = (value: object) => "lyre://pair#offer=" + btoa(JSON.stringify(value));
  expect(() => readOwnerPairingInput(encode(raw))).toThrow();
  expect(
    readOwnerPairingInput(
      encode({
        ...raw,
        enrollment: {
          kind: "amble-owner-v1",
          code: "123456",
          permissions: [...DAEMON_PERMISSIONS],
        },
      }),
    ),
  ).toMatchObject({ kind: "offer", serverId: "host" });
});

test("owner-link input accepts the https relay landing link the QR encodes", () => {
  const encoded = btoa(
    JSON.stringify({
      v: 2,
      serverId: "host",
      daemonPublicKeyB64: pin.daemonPublicKeyB64,
      relay: { endpoint: "relay.invalid:443", useTls: true },
      enrollment: { kind: "amble-owner-v1", code: "123456", permissions: [...DAEMON_PERMISSIONS] },
    }),
  );
  expect(readOwnerPairingInput(`https://app.lyrestudio.net/join#offer=${encoded}`)).toMatchObject({
    kind: "offer",
    serverId: "host",
  });
  // A user/app invitation is never an owner enrollment, whatever its scheme.
  expect(() =>
    readOwnerPairingInput("https://app.lyrestudio.net/join#invite=not-an-owner-offer"),
  ).toThrow("OWNER_INVITATION_DENIED");
});

test("full QR and pasted links enroll immediately without a code or Connect action", async () => {
  const fullLink = ownerLanInvitationLink({
    kind: "amble-owner-lan-enrollment-v1",
    offer: pin,
    code: "123456",
    permissions: [...DAEMON_PERMISSIONS],
  });
  for (const method of ["QR code", "Link"]) {
    fixture.enroll.mockClear();
    fixture.paired.mockClear();
    const view = render(<JoinHostPairing onPaired={fixture.paired} />);
    fireEvent.click(view.getByText(method));
    if (method === "Link")
      fireEvent.change(view.getByLabelText("Pairing link"), { target: { value: fullLink } });
    else await act(async () => fixture.scan?.({ data: fullLink }));
    await waitFor(() => expect(fixture.paired).toHaveBeenCalledTimes(1));
    expect(fixture.enroll).toHaveBeenCalledTimes(1);
    expect(view.queryByLabelText("Pairing code")).toBeNull();
    expect(view.queryByText("Connect")).toBeNull();
    view.unmount();
  }
});
test("host completes only after a new full-owner pairing, and stops polling after leaving", async () => {
  const view = await showOwn();
  expect(fixture.paired).not.toHaveBeenCalled();
  fixture.owner.hostState.mockResolvedValue({
    serverId: "host",
    permissions: [...DAEMON_PERMISSIONS],
    principals: [{ id: "viewer", permissions: ["workspace.read"] }],
  });
  await new Promise((resolve) => setTimeout(resolve, 800));
  expect(fixture.paired).not.toHaveBeenCalled();
  fixture.owner.hostState.mockResolvedValue({
    serverId: "host",
    permissions: [...DAEMON_PERMISSIONS],
    principals: [{ id: "phone", permissions: [...DAEMON_PERMISSIONS] }],
  });
  await waitFor(() => expect(fixture.paired).toHaveBeenCalledTimes(1), { timeout: 2000 });
  expect(view.getByText("Device connected")).toBeTruthy();
  view.unmount();
});

test("failed auto-enrollment waits for a correction or retry, then completes once", async () => {
  fixture.enroll.mockRejectedValueOnce(new Error("private failure"));
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(view.getByText("QR code"));
  await act(async () => fixture.scan?.({ data: link }));
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "12345" } });
  expect(fixture.enroll).not.toHaveBeenCalled();
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  await view.findByText(/Check the six-digit code/);
  expect(fixture.enroll).toHaveBeenCalledTimes(1);
  expect(fixture.paired).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Try again"));
  await waitFor(() => expect(fixture.paired).toHaveBeenCalledTimes(1));
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  expect(fixture.enroll).toHaveBeenCalledTimes(2);
});
test("leaving Link cancels a pending paste, and nearby verifies a default-port pin", async () => {
  fixture.discover.mockResolvedValue([
    { name: "My Mac", baseUrl: "http://192.168.1.2:80", transport: "http" },
  ]);
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(view.getByText("Link"));
  fireEvent.change(view.getByLabelText("Pairing link"), { target: { value: link } });
  fireEvent.click(view.getByText("Nearby"));
  fireEvent.click(await view.findByText("My Mac"));
  await view.findByLabelText("Pairing code");
  fixture.verify.mockResolvedValue({
    kind: "amble-owner-lan-enrollment-v1",
    offer: { ...pin, endpoint: { address: "192.168.1.2", port: 80 } },
    code: "123456",
    permissions: [...DAEMON_PERMISSIONS],
  });
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  await waitFor(() => expect(fixture.paired).toHaveBeenCalledTimes(1));
  expect(fixture.enroll.mock.calls[0]![0].invitation.offer.endpoint.port).toBe(80);
});

test("Nearby does not accept late camera events after leaving QR", async () => {
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(view.getByText("QR code"));
  const oldScan = fixture.scan;
  fireEvent.click(view.getByText("Nearby"));
  fireEvent.click(await view.findByText("My Mac"));
  await view.findByLabelText("Pairing code");
  await act(async () =>
    oldScan?.({
      data: ownerLanInvitationLink({
        kind: "amble-owner-lan-enrollment-v1",
        offer: pin,
        code: "123456",
        permissions: [...DAEMON_PERMISSIONS],
      }),
    }),
  );
  expect(fixture.enroll).not.toHaveBeenCalled();
  expect(fixture.verify).not.toHaveBeenCalled();
});
test("older hosts require an update without falling back to QR or plaintext pairing", async () => {
  fixture.verify.mockRejectedValue(new Error("OWNER_REPAIR_REQUIRED"));
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(await view.findByText("My Mac"));
  await view.findByLabelText("Pairing code");
  fireEvent.change(view.getByLabelText("Pairing code"), { target: { value: "123456" } });
  await view.findByText(/Update Amble on your computer/);
  expect(view.queryByText("Camera preview")).toBeNull();
  expect(fixture.enroll).not.toHaveBeenCalled();
});

test("the desktop pairing modal offers no Nearby request flow and never reads Nearby state", async () => {
  fixture.platform = "electron";
  const view = await showOwn();
  await view.findByText("Verification QR");
  expect(fixture.qr).toHaveBeenCalled();
  expect(view.queryByText("Nearby")).toBeNull();
  expect(view.queryByText("Client wants to connect")).toBeNull();
  // The six-digit code is never shown: this view pairs by QR code or link only.
  expect(view.queryByText("123456")).toBeNull();
  expect(fixture.owner.nearbyState).not.toHaveBeenCalled();
});
test("selecting a computer sends a notification; leaving cancels it before showing code entry", async () => {
  let resolve!: () => void;
  fixture.request.mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  await view.findByText("My Mac");
  expect(fixture.request).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("My Mac"));
  expect(view.queryByLabelText("Pairing code")).toBeNull();
  const signal = fixture.request.mock.calls[0]![1] as AbortSignal;
  fireEvent.click(view.getByText("Link"));
  expect(signal.aborted).toBe(true);
  await act(async () => resolve());
  expect(view.queryByLabelText("Pairing code")).toBeNull();
  expect(fixture.verify).not.toHaveBeenCalled();
  expect(fixture.enroll).not.toHaveBeenCalled();
});
test("failed connection notifications can retry without accepting codes or creating a QR", async () => {
  fixture.request.mockRejectedValueOnce(new Error("private details"));
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  fireEvent.click(await view.findByText("My Mac"));
  await view.findByText(/PAIRING_REQUEST_FAILED/);
  expect(view.queryByLabelText("Pairing code")).toBeNull();
  expect(view.queryByText(/private details/)).toBeNull();
  fireEvent.click(view.getByText("Try again"));
  await view.findByLabelText("Pairing code");
  expect(fixture.request).toHaveBeenCalledTimes(2);
  expect(fixture.verify).not.toHaveBeenCalled();
});

test("Search again forces a fresh scan while the first search uses the shared cache", async () => {
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  await waitFor(() => expect(fixture.discover).toHaveBeenCalledWith({ force: false }));
  fireEvent.click(await view.findByText("Search again"));
  await waitFor(() => expect(fixture.discover).toHaveBeenCalledWith({ force: true }));
});
test("a desktop client hides the QR scanner and keeps Nearby and Link", async () => {
  fixture.platform = "electron";
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  await view.findByText("My Mac");
  expect(view.queryByText("QR code")).toBeNull();
  expect(view.queryByText("Scan the QR code on your host")).toBeNull();
  expect(view.getByText("Nearby")).toBeTruthy();
  expect(view.getByText("Link")).toBeTruthy();
  expect(fixture.cameraPermissions).not.toHaveBeenCalled();
  expect(fixture.scan).toBeNull();
});

test("a plain browser client offers QR and Link without local discovery", () => {
  fixture.platform = "web";
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  expect(view.getByText("QR code")).toBeTruthy();
  expect(view.getByText(/Full Access invitation QR from Pair Device/)).toBeTruthy();
  expect(view.queryByText("Nearby")).toBeNull();
  expect(fixture.discover).not.toHaveBeenCalled();
  expect(fixture.cameraPermissions).toHaveBeenCalled();
  fireEvent.click(view.getByText("Link"));
  expect(view.getByLabelText("Pairing link")).toBeTruthy();
});

test("a browser rejects LAN-only QR and links before asking for a code", async () => {
  fixture.platform = "web";
  const view = render(<JoinHostPairing onPaired={fixture.paired} />);
  await act(async () => fixture.scan?.({ data: link }));
  await view.findByText(/BROWSER_LAN_PAIRING_UNSUPPORTED/);
  expect(view.queryByLabelText("Pairing code")).toBeNull();
  expect(fixture.enroll).not.toHaveBeenCalled();

  const invitation = ownerLanInvitationLink({
    kind: "amble-owner-lan-enrollment-v1",
    code: "123456",
    offer: pin,
    permissions: [...DAEMON_PERMISSIONS],
  });
  fireEvent.click(view.getByText("Link"));
  fireEvent.change(view.getByLabelText("Pairing link"), { target: { value: invitation } });
  await view.findByText(/BROWSER_LAN_PAIRING_UNSUPPORTED/);
  expect(fixture.enroll).not.toHaveBeenCalled();
});
test("the local code carries what the computer issued, even when the owner holds more", async () => {
  // A computer's own owner has permissions that a device code never grants.
  const issued = DAEMON_PERMISSIONS.filter(
    (permission) => permission !== "permissions.manage" && permission !== "desktop.control",
  );
  fixture.owner.prepareNearby.mockResolvedValue({
    kind: "amble-owner-lan-enrollment-v1",
    code: "123456",
    offer: pin,
    permissions: issued,
  });
  const view = await showOwn();
  await view.findByText("Verification QR");
  fireEvent.click(view.getByText("Copy"));
  await waitFor(() =>
    expect(fixture.copy).toHaveBeenCalledWith(
      ownerLanInvitationLink({
        kind: "amble-owner-lan-enrollment-v1",
        offer: pin,
        code: "123456",
        permissions: issued,
      }),
    ),
  );
  fixture.owner.hostState.mockResolvedValue({
    serverId: "host",
    permissions: [...DAEMON_PERMISSIONS],
    principals: [{ id: "phone", permissions: issued }],
  });
  await waitFor(() => expect(fixture.paired).toHaveBeenCalledTimes(1), { timeout: 2000 });
  view.unmount();
});
