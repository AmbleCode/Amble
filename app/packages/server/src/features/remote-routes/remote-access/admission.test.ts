import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
  seedLegacyDeveloper,
} from "../../pairing/client-identity/testing.js";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@amble/relay/e2ee";
import { EventEmitter } from "node:events";
import { rmSync as originalrmSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { RemoteOwnerAdmission, admissionFailureCode } from "./index.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import { createTempDirSync } from "../../../test-utils/temp-dir.js";

test.each([true, false])(
  "authenticated owner admission advertises only enabled relay routing (enabled=%s), independently of preview",
  async (enabled) => {
    const home = createTempDirSync("amble-owner-routing-", { cleanup: "manual" });
    const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    const relayOffer = {
      serverId: "host",
      daemonPublicKeyB64: "pinned-key",
      relayEndpoint: "relay.example.test:443",
      relayUseTls: true,
    };
    const preview = vi.fn(() => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    });
    try {
      const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
      const enrolled = enrollTest(admission.access, invitation.code);
      const accept = vi.fn(async () => {});
      admission.attach(socket, accept, vi.fn(), preview, () => (enabled ? relayOffer : null));
      socket.emit(
        "message",
        JSON.stringify({ type: "amble.owner.admit", credential: enrolled.credential }),
      );
      await vi.waitFor(() => expect(socket.send).toHaveBeenCalledOnce());
      expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({
        type: "amble.owner.ready",
        relayOffer: enabled ? relayOffer : null,
      });
      expect(accept.mock.calls[0]?.[0]).toMatchObject({
        principalId: enrolled.principalId,
        permissions: [...OWNER_PERMISSIONS],
      });
      expect(preview).not.toHaveBeenCalled();
      admission.access.revoke(enrolled.principalId);
      expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_ACCESS_REVOKED");
    } finally {
      socket.emit("close");
      admission.close();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

// A phone that paired over the LAN asks the owner-LAN door for its preview offer. The door has to
// supply the offer builder (ADR-0153, LAN first); without it a Free LAN-only device is denied.
test.each([
  { supplied: true, expected: "offer" },
  { supplied: false, expected: "denied" },
])(
  "an owner preview-offer request is $expected when the door supplies a preview offer: $supplied",
  async ({ supplied, expected }) => {
    const home = createTempDirSync("amble-owner-preview-offer-", { cleanup: "manual" });
    const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    const lanOffer = {
      version: 2 as const,
      serverId: "host",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      direct: { kind: "lan-e2ee-v1" as const, address: "10.0.0.229", port: 6791 },
    };
    try {
      const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
      const enrolled = enrollTest(admission.access, invitation.code);
      admission.attach(socket, vi.fn(), vi.fn(), supplied ? () => lanOffer : undefined);
      socket.emit(
        "message",
        JSON.stringify({ type: "amble.owner.preview-offer", credential: enrolled.credential }),
      );
      if (expected === "offer") {
        await vi.waitFor(() => expect(socket.send).toHaveBeenCalledOnce());
        expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({
          type: "amble.owner.preview-offer",
          offer: lanOffer,
        });
      } else {
        await vi.waitFor(() => expect(socket.send).toHaveBeenCalledOnce());
        expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({
          type: "amble.identity.denied",
          code: "PREVIEW_ACCESS_DENIED",
        });
      }
    } finally {
      socket.emit("close");
      admission.close();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

test("an overlay admission denies enrollment and advertises the live overlay route", async () => {
  const home = createTempDirSync("amble-owner-overlay-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const overlayOffer = {
    kind: "amble-owner-overlay-v1" as const,
    serverId: "host",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    endpoint: { address: "100.101.102.103", port: 6792 },
  };
  try {
    const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const enrolled = enrollTest(admission.access, invitation.code);
    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    const accept = vi.fn(async () => {});
    admission.attach(socket, accept, vi.fn(), undefined, undefined, {
      allowEnrollment: false,
      overlayOffer: () => overlayOffer,
    });
    socket.emit(
      "message",
      JSON.stringify({ type: "amble.owner.admit", credential: enrolled.credential }),
    );
    await vi.waitFor(() => expect(socket.send).toHaveBeenCalledOnce());
    expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({
      type: "amble.owner.ready",
      overlayOffer,
    });
    socket.emit("close");

    const enrollSocket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    admission.attach(enrollSocket, vi.fn(), vi.fn(), undefined, undefined, {
      allowEnrollment: false,
    });
    enrollSocket.emit("message", JSON.stringify({ type: "amble.owner.enroll", code: "123456" }));
    await vi.waitFor(() =>
      expect(enrollSocket.close).toHaveBeenCalledWith(4003, "OWNER_ENROLLMENT_ROUTE_DENIED"),
    );
    expect(JSON.parse(enrollSocket.send.mock.calls[0]![0])).toEqual({
      type: "amble.identity.denied",
      code: "OWNER_ENROLLMENT_ROUTE_DENIED",
    });

    const challengeSocket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    admission.attach(challengeSocket, vi.fn(), vi.fn(), undefined, undefined, {
      allowEnrollment: false,
    });
    challengeSocket.emit(
      "message",
      JSON.stringify({ type: "amble.identity.challenge", operation: "owner.enroll" }),
    );
    await vi.waitFor(() =>
      expect(challengeSocket.close).toHaveBeenCalledWith(4003, "OWNER_ENROLLMENT_ROUTE_DENIED"),
    );
    expect(challengeSocket.send).not.toHaveBeenCalled();
  } finally {
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a stored Developer record is admitted as a Viewer with no permissions and no Developer scope", async () => {
  const home = createTempDirSync("amble-developer-lan-routing-", { cleanup: "manual" });
  const admissionStore = new PairingSnapshot(home);
  const admission = new RemoteOwnerAdmission(admissionStore, "host");
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
    acceptSessionMessages: vi.fn(),
  });
  try {
    const enrolled = seedLegacyDeveloper(admissionStore, { projectIds: ["project-a"] });
    const accept = vi.fn(async () => {});
    admission.attach(socket, accept, vi.fn());
    socket.emit(
      "message",
      JSON.stringify({ type: "amble.owner.admit", credential: enrolled.credential }),
    );
    await vi.waitFor(() => expect(socket.send).toHaveBeenCalledOnce());
    expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({ type: "amble.owner.ready" });
    expect(accept.mock.calls[0]?.[0]).toMatchObject({
      principalId: enrolled.principalId,
      permissions: [],
      viewer: true,
    });
    expect(accept.mock.calls[0]?.[0].developer).toBeUndefined();
    expect(socket.acceptSessionMessages).toHaveBeenCalledOnce();
  } finally {
    socket.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test.each(["ready", "failed", "revoked"] as const)(
  "owner message limits promote only after live session attachment (%s)",
  async (outcome) => {
    const home = createTempDirSync("amble-owner-message-admission-", { cleanup: "manual" });
    const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
      acceptSessionMessages: vi.fn(),
    });
    let complete!: () => void;
    let fail!: (error: Error) => void;
    const attaching = new Promise<void>((resolve, reject) => {
      complete = resolve;
      fail = reject;
    });
    try {
      const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
      const enrolled = enrollTest(admission.access, invitation.code);
      const accept = vi.fn(() => attaching);
      admission.attach(socket, accept, vi.fn());
      socket.emit(
        "message",
        JSON.stringify({ type: "amble.owner.admit", credential: enrolled.credential }),
      );
      await vi.waitFor(() => expect(accept).toHaveBeenCalledOnce());
      expect(socket.acceptSessionMessages).not.toHaveBeenCalled();
      if (outcome === "failed") fail(new Error("Session unavailable"));
      else {
        if (outcome === "revoked") admission.access.revoke(enrolled.principalId);
        complete();
      }
      await vi.waitFor(() => expect(socket.send).toHaveBeenCalled());
      expect(socket.acceptSessionMessages).toHaveBeenCalledTimes(outcome === "ready" ? 1 : 0);
      expect(JSON.parse(socket.send.mock.calls[0]![0]).type).toBe(
        outcome === "ready" ? "amble.owner.ready" : "amble.identity.denied",
      );
    } finally {
      complete();
      socket.emit("close");
      admission.close();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

test("a device self-revocation removes only its own principal from the host paired list", async () => {
  const home = createTempDirSync("amble-owner-self-revoke-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const peers: EventEmitter[] = [];
  try {
    const first = admission.access.approve({ label: "A", permissions: [...OWNER_PERMISSIONS] });
    const second = admission.access.approve({ label: "B", permissions: [...OWNER_PERMISSIONS] });
    const a = enrollTest(admission.access, first.code);
    const b = enrollTest(admission.access, second.code);
    expect(admission.access.list()).toHaveLength(2);

    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    peers.push(socket);
    admission.attach(socket, vi.fn(), vi.fn());
    socket.emit(
      "message",
      JSON.stringify({ type: "amble.owner.revoke", credential: a.credential }),
    );
    await vi.waitFor(() => expect(socket.send).toHaveBeenCalledOnce());
    expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({ type: "amble.owner.revoked" });
    // The host list is derived from the same store, so the caller's entry is gone
    // and the other device is untouched.
    expect(admission.access.list().map((principal) => principal.id)).toEqual([b.principalId]);
    expect(() => admission.access.authenticate(a.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
    expect(admission.access.authenticate(b.credential).principalId).toBe(b.principalId);
  } finally {
    for (const peer of peers) peer.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a revocation request cannot name a principal other than the one its credential proves", async () => {
  const home = createTempDirSync("amble-owner-revoke-scope-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  try {
    const first = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const second = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const a = enrollTest(admission.access, first.code);
    const b = enrollTest(admission.access, second.code);
    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    admission.attach(socket, vi.fn(), vi.fn());
    // Holding only A's credential but asking to revoke B is rejected by the strict
    // envelope, so no principal is revoked and B keeps its authority.
    socket.emit(
      "message",
      JSON.stringify({
        type: "amble.owner.revoke",
        credential: a.credential,
        principalId: b.principalId,
      }),
    );
    await vi.waitFor(() =>
      expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_ADMISSION_DENIED"),
    );
    expect(admission.access.list()).toHaveLength(2);
    expect(admission.access.authenticate(b.credential).principalId).toBe(b.principalId);
    socket.emit("close");
  } finally {
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("Free relay messaging admits while the live-preview stream is denied", async () => {
  const home = createTempDirSync("amble-owner-free-messaging-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
  const relayOffer = {
    serverId: "host",
    daemonPublicKeyB64: "pinned-key",
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
  };
  // Free has no remote live preview; the same owner session still carries chat/images.
  const preview = vi.fn(() => {
    throw new Error("PREVIEW_PAID_REQUIRED");
  });
  try {
    const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const enrolled = enrollTest(admission.access, invitation.code);
    const accept = vi.fn(async () => {});
    admission.attach(socket, accept, vi.fn(), preview, () => relayOffer);
    socket.emit(
      "message",
      JSON.stringify({ type: "amble.owner.admit", credential: enrolled.credential }),
    );
    await vi.waitFor(() => expect(socket.send).toHaveBeenCalledOnce());
    expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({
      type: "amble.owner.ready",
      relayOffer,
    });
    expect(accept).toHaveBeenCalledOnce();
  } finally {
    socket.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("unpaired or revoked devices cannot obtain an owner ready response or relay metadata", async () => {
  const home = createTempDirSync("amble-owner-routing-denied-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const sockets: EventEmitter[] = [];
  try {
    const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const enrolled = enrollTest(admission.access, invitation.code);
    admission.access.revoke(enrolled.principalId);
    for (const credential of ["unpaired", enrolled.credential]) {
      const socket = Object.assign(new EventEmitter(), {
        send: vi.fn(async (_data: string) => {}),
        close: vi.fn(),
      });
      sockets.push(socket);
      const accept = vi.fn(),
        route = vi.fn();
      admission.attach(socket, accept, vi.fn(), undefined, route);
      socket.emit("message", JSON.stringify({ type: "amble.owner.admit", credential }));
      await vi.waitFor(() =>
        expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_ADMISSION_DENIED"),
      );
      expect(accept).not.toHaveBeenCalled();
      expect(route).not.toHaveBeenCalled();
      expect(JSON.parse(socket.send.mock.calls[0]![0]).type).toBe("amble.identity.denied");
    }
  } finally {
    for (const socket of sockets) socket.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("enrollment leaves delivery open for the client and bounds abandoned exchanges", async () => {
  vi.useFakeTimers();
  const home = createTempDirSync("amble-admission-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
    acceptSessionMessages: vi.fn(),
  });
  try {
    const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    admission.attach(socket, vi.fn(), vi.fn());
    const key = createSigningIdentity();
    socket.emit(
      "message",
      JSON.stringify({
        type: "amble.identity.challenge",
        operation: "owner.enroll",
        publicKey: key.publicKey,
        authorityDigest: identityAuthorityDigest(invitation.code),
      }),
    );
    await vi.advanceTimersByTimeAsync(0);
    const challenge = JSON.parse(socket.send.mock.calls[0]![0]);
    socket.emit(
      "message",
      JSON.stringify({
        type: "amble.owner.enroll",
        code: invitation.code,
        identity: { signature: signClientIdentity(key.seed, challenge) },
      }),
    );
    await vi.advanceTimersByTimeAsync(0);
    const response = JSON.parse(socket.send.mock.calls[1]![0]);
    expect(admission.access.authenticate(response.credential).principalId).toBe(
      response.principalId,
    );
    expect(socket.close).not.toHaveBeenCalled();
    expect(socket.acceptSessionMessages).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30000);
    expect(socket.close).toHaveBeenCalledWith(1000);
    socket.emit("close");
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    admission.close();
    vi.useRealTimers();
    rmSync(home, { recursive: true, force: true });
  }
});

test("an unknown invitation surfaces its own verdict instead of a generic refusal", async () => {
  const home = createTempDirSync("amble-admission-invitation-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
  try {
    admission.attach(socket, vi.fn(), vi.fn());
    const key = createSigningIdentity();
    socket.emit(
      "message",
      JSON.stringify({
        type: "amble.identity.challenge",
        operation: "owner.enroll",
        publicKey: key.publicKey,
        authorityDigest: identityAuthorityDigest("123456"),
      }),
    );
    await vi.waitFor(() => expect(socket.send).toHaveBeenCalledOnce());
    const challenge = JSON.parse(socket.send.mock.calls[0]![0]);
    socket.emit(
      "message",
      JSON.stringify({
        type: "amble.owner.enroll",
        code: "123456",
        identity: { signature: signClientIdentity(key.seed, challenge) },
      }),
    );
    await vi.waitFor(() =>
      expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_INVITATION_DENIED"),
    );
    expect(JSON.parse(socket.send.mock.calls[1]![0])).toEqual({
      type: "amble.identity.denied",
      code: "OWNER_INVITATION_DENIED",
    });
  } finally {
    socket.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("preview ownership transfer cancels the owner deadline while stalled owner challenge sends remain bounded", async () => {
  vi.useFakeTimers();
  const home = createTempDirSync("amble-admission-lifetime-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const socket = () => {
    const peer = Object.assign(new EventEmitter(), {
      send: vi.fn(() => new Promise(() => {})),
      close: vi.fn(() => peer.emit("close")),
    });
    return peer;
  };
  try {
    const preview = socket(),
      fallback = vi.fn();
    admission.attach(preview, vi.fn(), fallback);
    preview.emit("message", JSON.stringify({ type: "amble.preview.open", credential: "viewer" }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(fallback).toHaveBeenCalledOnce();
    expect(preview.close).not.toHaveBeenCalled();
    const owner = socket(),
      key = createSigningIdentity();
    admission.attach(owner, vi.fn(), vi.fn());
    owner.emit(
      "message",
      JSON.stringify({
        type: "amble.identity.challenge",
        operation: "owner.enroll",
        publicKey: key.publicKey,
        authorityDigest: identityAuthorityDigest("code"),
      }),
    );
    await vi.advanceTimersByTimeAsync(5000);
    expect(owner.close).toHaveBeenCalled();
  } finally {
    admission.close();
    vi.useRealTimers();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a full owner RPC session reserves one installation slot and releases it on close", async () => {
  const home = createTempDirSync("amble-owner-capacity-", { cleanup: "manual" });
  const releases: Array<() => void> = [];
  const reserve = vi.fn((_principalId: string) => {
    const release = vi.fn();
    releases.push(release);
    return release;
  });
  const admission = new RemoteOwnerAdmission(
    new PairingSnapshot(home),
    "host",
    undefined,
    null,
    reserve,
  );
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
  try {
    const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const enrolled = enrollTest(admission.access, invitation.code);
    const accept = vi.fn(async () => {});
    admission.attach(socket, accept, vi.fn());
    socket.emit(
      "message",
      JSON.stringify({ type: "amble.owner.admit", credential: enrolled.credential }),
    );
    await vi.waitFor(() => expect(accept).toHaveBeenCalledOnce());
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(reserve).toHaveBeenCalledWith(enrolled.principalId);
    expect(releases[0]).not.toHaveBeenCalled();
    socket.emit("close");
    expect(releases[0]).toHaveBeenCalledOnce();
  } finally {
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("an owner capacity refusal denies the session with a descriptive code before any RPC is released", async () => {
  const home = createTempDirSync("amble-owner-capacity-deny-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(
    new PairingSnapshot(home),
    "host",
    undefined,
    null,
    () => {
      throw new Error("ACCOUNT_CLIENT_LIMIT");
    },
  );
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
  try {
    const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const enrolled = enrollTest(admission.access, invitation.code);
    const accept = vi.fn(async () => {});
    admission.attach(socket, accept, vi.fn());
    socket.emit(
      "message",
      JSON.stringify({ type: "amble.owner.admit", credential: enrolled.credential }),
    );
    await vi.waitFor(() => expect(socket.close).toHaveBeenCalledWith(4003, "ACCOUNT_CLIENT_LIMIT"));
    expect(accept).not.toHaveBeenCalled();
  } finally {
    socket.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("the overlay listener refuses preview account enrollment before the preview fallback", async () => {
  const home = createTempDirSync("amble-owner-overlay-preview-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  try {
    for (const envelope of [
      { type: "amble.preview.associate", credential: "credential", accessToken: "token" },
      { type: "amble.preview.restore", accessToken: "token" },
    ]) {
      const socket = Object.assign(new EventEmitter(), {
        send: vi.fn(async (_data: string) => {}),
        close: vi.fn(),
      });
      const fallback = vi.fn();
      admission.attach(socket, vi.fn(), fallback, undefined, undefined, {
        allowEnrollment: false,
      });
      socket.emit("message", JSON.stringify(envelope));
      await vi.waitFor(() =>
        expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_ENROLLMENT_ROUTE_DENIED"),
      );
      expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({
        type: "amble.identity.denied",
        code: "OWNER_ENROLLMENT_ROUTE_DENIED",
      });
      expect(fallback).not.toHaveBeenCalled();
      socket.emit("close");
    }
    const challenge = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    admission.attach(challenge, vi.fn(), vi.fn(), undefined, undefined, { allowEnrollment: false });
    challenge.emit(
      "message",
      JSON.stringify({ type: "amble.identity.challenge", operation: "preview.link" }),
    );
    await vi.waitFor(() =>
      expect(challenge.close).toHaveBeenCalledWith(4003, "OWNER_ENROLLMENT_ROUTE_DENIED"),
    );
    expect(JSON.parse(challenge.send.mock.calls[0]![0])).toEqual({
      type: "amble.identity.denied",
      code: "OWNER_ENROLLMENT_ROUTE_DENIED",
    });

    // The relay/LAN attach keeps forwarding preview account envelopes to the
    // preview owner, which composes this admission with `PrivatePreviewHost.attach`.
    const relay = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    const fallback = vi.fn();
    admission.attach(relay, vi.fn(), fallback);
    relay.emit("message", JSON.stringify({ type: "amble.preview.restore", accessToken: "token" }));
    await vi.waitFor(() => expect(fallback).toHaveBeenCalledOnce());
    relay.emit("close");
  } finally {
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

const rmSync: typeof originalrmSync = (...args) => {
  closeTestSnapshots();
  return originalrmSync(...args);
};

test.each([false, true])(
  "Viewer desktop admission is denied even with legacy desktop scope=%s",
  async (legacyGrant) => {
    const home = createTempDirSync("amble-viewer-desktop-", { cleanup: "manual" });
    const store = new PairingSnapshot(home);
    const appRevoked = vi.fn();
    const preview = new PreviewAccess(store, appRevoked);
    const viewer = enrollTest(
      preview,
      preview.approve("Viewer", { workspaceId: "app", scriptName: "web" }),
    );
    if (legacyGrant)
      store.transaction((state) => {
        state.previews.find((entry) => entry.id === viewer.id)!.desktopAccess = true;
      });
    // Even a stale caller that offers Viewer desktop authority cannot admit it.
    const reserveViewer = vi.fn(() => vi.fn());
    const admission = new RemoteOwnerAdmission(
      store,
      "host",
      undefined,
      undefined,
      undefined,
      undefined,
      preview,
      () => true,
      reserveViewer,
    );
    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
      acceptSessionMessages: vi.fn(),
    });
    try {
      const accept = vi.fn(async () => {});
      admission.attach(socket, accept, vi.fn());
      socket.emit(
        "message",
        JSON.stringify({ type: "amble.viewer.admit", credential: viewer.credential }),
      );
      await vi.waitFor(() =>
        expect(socket.close).toHaveBeenCalledWith(4003, "DESKTOP_ACCESS_DENIED"),
      );
      expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({
        type: "amble.identity.denied",
        code: "DESKTOP_ACCESS_DENIED",
      });
      expect(accept).not.toHaveBeenCalled();
      expect(reserveViewer).not.toHaveBeenCalled();
      expect(socket.acceptSessionMessages).not.toHaveBeenCalled();
      expect(() => preview.setDesktopAccess(viewer.id, true)).toThrow("PREVIEW_ACCESS_DENIED");
      preview.setDesktopAccess(viewer.id, false);
      expect(preview.authenticate(viewer.credential)).not.toHaveProperty("desktopAccess");
      expect(appRevoked).not.toHaveBeenCalled();
    } finally {
      admission.close();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

// Mobile stays connected (docs/implementation/mobile-stay-connected-20261129.md, R1): a host-side
// fault after the credential was verified is a transient refusal, never a pairing verdict.
async function admitWith(
  setup: (admission: RemoteOwnerAdmission, principalId: string) => void,
  accept: () => Promise<void> = async () => {},
) {
  const home = createTempDirSync("amble-owner-transient-", { cleanup: "manual" });
  const admission = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
  const invitation = admission.access.approve({ permissions: [...OWNER_PERMISSIONS] });
  const enrolled = enrollTest(admission.access, invitation.code);
  setup(admission, enrolled.principalId);
  admission.attach(socket, vi.fn(accept), vi.fn(), undefined, () => null);
  socket.emit(
    "message",
    JSON.stringify({ type: "amble.owner.admit", credential: enrolled.credential }),
  );
  await vi.waitFor(() => expect(socket.send).toHaveBeenCalled());
  const frames = socket.send.mock.calls.map((call) => JSON.parse(call[0]!));
  const cleanup = () => {
    socket.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  };
  return { socket, frames, cleanup, admission, enrolled };
}

test("a failed last-seen write still admits a valid owner device", async () => {
  const result = await admitWith((admission) => {
    vi.spyOn(admission.access, "markSeen").mockImplementation(() => {
      throw new Error("ENOSPC: no space left on device");
    });
  });
  try {
    expect(result.frames[0]).toMatchObject({ type: "amble.owner.ready" });
    expect(result.socket.close).not.toHaveBeenCalledWith(4003, expect.anything());
  } finally {
    result.cleanup();
  }
});

test("a host fault after a verified credential is OWNER_ADMISSION_UNAVAILABLE, not a denial", async () => {
  const result = await admitWith(
    () => {},
    async () => {
      throw new Error("SQLITE_BUSY: database is locked");
    },
  );
  try {
    expect(result.frames[0]).toEqual({
      type: "amble.identity.denied",
      code: "OWNER_ADMISSION_UNAVAILABLE",
    });
    await vi.waitFor(() =>
      expect(result.socket.close).toHaveBeenCalledWith(4003, "OWNER_ADMISSION_UNAVAILABLE"),
    );
  } finally {
    result.cleanup();
  }
});

test("a device revoked while its session attaches is still denied, not reported as transient", async () => {
  let revoke = () => {};
  const result = await admitWith(
    (admission, principalId) => {
      revoke = () => admission.access.revoke(principalId);
    },
    async () => {
      revoke();
    },
  );
  try {
    expect(result.frames.at(-1)).toEqual({
      type: "amble.identity.denied",
      code: "OWNER_ADMISSION_DENIED",
    });
    expect(result.frames.some((frame) => frame.type === "amble.owner.ready")).toBe(false);
  } finally {
    result.cleanup();
  }
});

test("a contended pairing store is transient; a damaged one keeps its own verdict", () => {
  const contended = Object.assign(new Error("PAIRING_STORAGE_REPAIR_REQUIRED"), {
    transientStorage: true,
  });
  expect(admissionFailureCode(contended, false)).toBe("OWNER_ADMISSION_UNAVAILABLE");
  expect(admissionFailureCode(new Error("PAIRING_STORAGE_REPAIR_REQUIRED"), false)).toBe(
    "PAIRING_STORAGE_REPAIR_REQUIRED",
  );
});

test.each(["OWNER_CREDENTIAL_DENIED", "PREVIEW_ACCESS_REVOKED"])(
  "an explicit %s verdict after verification stays a denial",
  (verdict) => {
    expect(admissionFailureCode(new Error(verdict), true)).toBe("OWNER_ADMISSION_DENIED");
  },
);

test("an unexplained fault before the credential is verified stays a denial", () => {
  expect(admissionFailureCode(new Error("boom"), false)).toBe("OWNER_ADMISSION_DENIED");
});

test.each(["OWNER_ACCESS_LIMIT", "OWNER_PERMISSION_REVIEW_REQUIRED", "OWNER_HOST_UPDATE_REQUIRED"])(
  "a %s refusal after verification is final, not a retried fault",
  (refusal) => {
    expect(admissionFailureCode(new Error(refusal), true)).not.toBe("OWNER_ADMISSION_UNAVAILABLE");
  },
);

test("a device-limit refusal keeps its own code, which the phone explains", () => {
  expect(admissionFailureCode(new Error("OWNER_ACCESS_LIMIT"), true)).toBe("OWNER_ACCESS_LIMIT");
  expect(admissionFailureCode(new Error("OWNER_ACCESS_LIMIT"), false)).toBe("OWNER_ACCESS_LIMIT");
});
