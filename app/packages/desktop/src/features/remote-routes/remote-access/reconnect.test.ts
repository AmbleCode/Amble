import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createOwnerRelaySocket } from "./transport.js";
import {
  ownerConnections,
  saveOwner,
  saveOwnerLanOffer,
  saveOwnerOverlayOffer,
  saveOwnerRelayOffer,
  type OwnerConnection,
} from "./store.js";

const fixture = vi.hoisted(() => ({
  home: "",
  open: vi.fn(),
  exchange: vi.fn(),
  discover: vi.fn(),
}));
vi.mock("electron", () => ({
  app: { getPath: () => fixture.home },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "keychain",
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString(),
  },
}));
vi.mock("./owner-channel.js", () => ({ openOwnerChannel: fixture.open }));
vi.mock("../../../daemon/encrypted-relay.js", () => ({ exchange: fixture.exchange }));
vi.mock("./lan-discovery.js", () => ({
  discoverNearbyHosts: (...args: unknown[]) => fixture.discover(...args),
}));
const identity = { serverId: "host", daemonPublicKeyB64: "A".repeat(43) + "=" };
const relayOffer = { ...identity, relayEndpoint: "relay.example.test:443", relayUseTls: true };
const overlayOffer = {
  kind: "amble-owner-overlay-v1" as const,
  ...identity,
  endpoint: { address: "100.101.102.103", port: 6792 },
};
const original: OwnerConnection = {
  principalId: "owner",
  label: "Desktop",
  credential: "fixture-credential",
  permissions: ["workspace.read", "workspace.write"],
  offer: {
    kind: "lyre-owner-lan-v1",
    ...identity,
    endpoint: { address: "192.168.1.2", port: 6792 },
  },
};
const channel = () => {
  let receive: ((data: string | ArrayBuffer) => void) | undefined;
  return {
    close: vi.fn(),
    send: vi.fn(),
    message: vi.fn((handler: (data: string | ArrayBuffer) => void) => {
      receive = handler;
    }),
    closed: vi.fn(),
    emit: (data: string | ArrayBuffer) => receive?.(data),
  };
};
beforeEach(() => {
  fixture.home = mkdtempSync(join(tmpdir(), "amble-owner-routing-store-"));
  fixture.open.mockReset().mockImplementation(async () => channel());
  fixture.exchange.mockReset().mockResolvedValue({ type: "lyre.owner.ready", relayOffer });
  fixture.discover
    .mockReset()
    .mockResolvedValue([{ address: "192.168.1.2", port: 6792, transport: "http" }]);
  saveOwner(original);
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(fixture.home, { recursive: true, force: true });
});

test("desktop automatically leaves a healthy relay after a pinned Tailscale route returns, draining accepted sends", async () => {
  vi.useFakeTimers();
  saveOwner({ ...original, offer: relayOffer, overlayOffer });
  let reachable = false;
  const relay = channel(),
    probe = channel();
  fixture.open.mockImplementation(async (offer) => {
    if (!("kind" in offer)) return relay;
    if (!reachable || offer.kind !== "amble-owner-overlay-v1") throw new Error("offline");
    return probe;
  });
  const socket = createOwnerRelaySocket("host");
  const closed = vi.fn();
  socket.on("close", closed);
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(socket.getConnectionRoute?.()?.type).toBe("relay");
    await vi.advanceTimersByTimeAsync(15_000);
    expect(closed).not.toHaveBeenCalled();
    let sent!: () => void;
    relay.send.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          sent = resolve;
        }),
    );
    const callback = vi.fn();
    socket.send("pending request", callback);
    reachable = true;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(probe.close).toHaveBeenCalledOnce();
    expect(closed).not.toHaveBeenCalled();
    sent();
    await vi.advanceTimersByTimeAsync(0);
    expect(callback).toHaveBeenCalledWith(undefined);
    expect(closed).toHaveBeenCalledOnce();
    expect(fixture.exchange).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    const next = createOwnerRelaySocket("host");
    await vi.advanceTimersByTimeAsync(0);
    expect(next.getConnectionRoute?.()?.type).toBe("directTcp");
    next.close();
  } finally {
    socket.close();
  }
});

test("an encryption-update denial during automatic probing closes once and clears its monitor", async () => {
  vi.useFakeTimers();
  saveOwner({ ...original, offer: relayOffer, overlayOffer });
  const relay = channel();
  let denied = false;
  fixture.open.mockImplementation(async (offer) => {
    if (!("kind" in offer)) return relay;
    throw new Error(denied ? "E2EE_UPDATE_REQUIRED" : "offline");
  });
  const socket = createOwnerRelaySocket("host");
  const closed = vi.fn(),
    error = vi.fn();
  socket.on("close", closed);
  socket.on("error", (value) => {
    error(value);
    socket.close();
  });
  try {
    await vi.advanceTimersByTimeAsync(0);
    denied = true;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(error).toHaveBeenCalledExactlyOnceWith(new Error("E2EE_UPDATE_REQUIRED"));
    expect(closed).toHaveBeenCalledExactlyOnceWith(4004, "E2EE_UPDATE_REQUIRED");
    expect(relay.close).toHaveBeenCalledOnce();
    expect(fixture.exchange).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    socket.close();
  }
});

test("desktop Nearby connections save authenticated relay metadata and reuse the existing grant off-network", async () => {
  const local = createOwnerRelaySocket("host", "192.168.1.2:6792"),
    first = vi.fn();
  local.on("open", first);
  await vi.waitFor(() => expect(first).toHaveBeenCalledOnce());
  expect(ownerConnections()).toEqual([{ ...original, relayOffer }]);
  local.close();
  fixture.open.mockImplementation(async (offer) => {
    if ("kind" in offer) throw new Error("PREVIEW_DISCONNECTED");
    return channel();
  });
  const remote = createOwnerRelaySocket("host", "192.168.1.2:6792"),
    second = vi.fn();
  remote.on("open", second);
  await vi.waitFor(() => expect(second).toHaveBeenCalledOnce());
  expect(local.getConnectionRoute?.()).toBeUndefined();
  expect(remote.getConnectionRoute?.()).toEqual({
    type: "relay",
    endpoint: relayOffer.relayEndpoint,
  });
  expect(fixture.open.mock.calls.map(([offer]) => offer)).toEqual([
    original.offer,
    original.offer,
    relayOffer,
    // Found again on this network, so the host writes the current spelling.
    { ...original.offer, kind: "amble-owner-lan-v1" },
  ]);
  expect(fixture.exchange.mock.calls.map(([, value]) => value)).toEqual([
    { type: "lyre.owner.admit", credential: original.credential },
    { type: "lyre.owner.admit", credential: original.credential },
  ]);
  remote.close();
});

test("desktop account pairing discovers LAN without replacing its saved grant or relay", async () => {
  const saved = { ...original, offer: relayOffer };
  saveOwner(saved);
  const socket = createOwnerRelaySocket("host"),
    opened = vi.fn();
  socket.on("open", opened);
  await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
  expect(fixture.open).toHaveBeenCalledExactlyOnceWith(
    { ...original.offer, kind: "amble-owner-lan-v1" },
    expect.any(AbortSignal),
  );
  expect(fixture.exchange).toHaveBeenCalledWith(expect.anything(), {
    type: "lyre.owner.admit",
    credential: original.credential,
  });
  expect(socket.getConnectionRoute?.()).toEqual({
    type: "directTcp",
    endpoint: "192.168.1.2:6792",
  });
  expect(ownerConnections()).toEqual([saved]);
  socket.close();
});

test("LAN admission denial does not retry the saved relay", async () => {
  saveOwner({ ...original, offer: relayOffer });
  fixture.exchange.mockRejectedValue(new Error("OWNER_ADMISSION_DENIED"));
  const socket = createOwnerRelaySocket("host"),
    error = vi.fn();
  socket.on("error", error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("OWNER_ADMISSION_DENIED");
  expect(fixture.open).toHaveBeenCalledOnce();
  expect(socket.getConnectionRoute?.()).toBeUndefined();
});

test("a refused admission keeps the host's exact code", async () => {
  fixture.exchange.mockResolvedValue({
    type: "lyre.identity.denied",
    code: "OWNER_CREDENTIAL_DENIED",
  });
  const socket = createOwnerRelaySocket("host"),
    error = vi.fn(),
    closed = vi.fn();
  socket.on("error", error);
  socket.on("close", closed);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("OWNER_CREDENTIAL_DENIED");
  expect(closed).toHaveBeenCalledWith(4003, "OWNER_CREDENTIAL_DENIED");
});

test("a denial envelope without a bounded code fails closed as admission denied", async () => {
  fixture.exchange.mockResolvedValue({ type: "lyre.identity.denied", code: "not-a-code" });
  const socket = createOwnerRelaySocket("host"),
    error = vi.fn();
  socket.on("error", error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("OWNER_ADMISSION_DENIED");
});

test("a bounded transport failure keeps its own code", async () => {
  fixture.exchange.mockRejectedValue(new Error("PREVIEW_CONNECTION_TIMEOUT"));
  const socket = createOwnerRelaySocket("host"),
    error = vi.fn();
  socket.on("error", error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("PREVIEW_CONNECTION_TIMEOUT");
});

test("an unclassified transport failure reads as offline, never as a refused pairing", async () => {
  fixture.open.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:443"));
  const socket = createOwnerRelaySocket("host"),
    error = vi.fn(),
    closed = vi.fn();
  socket.on("error", error);
  socket.on("close", closed);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("PREVIEW_DISCONNECTED");
  expect(closed).toHaveBeenCalledWith(4003, "PREVIEW_DISCONNECTED");
});

test("a mandatory encryption upgrade keeps its 4004 close code", async () => {
  fixture.exchange.mockRejectedValue(new Error("E2EE_UPDATE_REQUIRED"));
  const socket = createOwnerRelaySocket("host"),
    error = vi.fn(),
    closed = vi.fn();
  socket.on("error", error);
  socket.on("close", closed);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("E2EE_UPDATE_REQUIRED");
  expect(closed).toHaveBeenCalledWith(4004, "E2EE_UPDATE_REQUIRED");
});

test("a missing saved connection reports local repair, not a host refusal", async () => {
  const socket = createOwnerRelaySocket("missing"),
    error = vi.fn();
  socket.on("error", error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("OWNER_REPAIR_REQUIRED");
  expect(fixture.open).not.toHaveBeenCalled();
});

test("damaged local pairing storage reports repair instead of leaking a storage error", async () => {
  writeFileSync(join(fixture.home, "remote-owner-connections.enc"), "not-json");
  const socket = createOwnerRelaySocket("host"),
    error = vi.fn();
  socket.on("error", error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("OWNER_REPAIR_REQUIRED");
  expect(fixture.open).not.toHaveBeenCalled();
});

test("routing withdrawal preserves the pin and a stale admission cannot replace a new enrollment", () => {
  saveOwnerRelayOffer(original, relayOffer);
  saveOwnerRelayOffer(original, null);
  expect(ownerConnections()).toEqual([original]);
  saveOwner({ ...original, credential: "replacement" });
  expect(() => saveOwnerRelayOffer(original, relayOffer)).toThrow("OWNER_IDENTITY_DENIED");
  expect(ownerConnections()[0]?.credential).toBe("replacement");
});

test("substituted relay metadata closes admission without changing protected records", async () => {
  fixture.exchange.mockResolvedValue({
    type: "lyre.owner.ready",
    relayOffer: { ...relayOffer, serverId: "other" },
  });
  const socket = createOwnerRelaySocket("host"),
    error = vi.fn(),
    opened = vi.fn();
  socket.on("error", error);
  socket.on("open", opened);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("OWNER_IDENTITY_DENIED");
  expect(opened).not.toHaveBeenCalled();
  expect(ownerConnections()).toEqual([original]);
});

test("desktop connections learn and withdraw authenticated overlay metadata", async () => {
  fixture.exchange.mockResolvedValue({ type: "lyre.owner.ready", overlayOffer });
  const socket = createOwnerRelaySocket("host", "192.168.1.2:6792"),
    opened = vi.fn();
  socket.on("open", opened);
  await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
  expect(ownerConnections()).toEqual([{ ...original, overlayOffer }]);
  socket.close();
  saveOwnerOverlayOffer(original, overlayOffer);
  saveOwnerOverlayOffer(original, null);
  expect(ownerConnections()).toEqual([original]);
  expect(() => saveOwnerOverlayOffer(original, { ...overlayOffer, serverId: "other" })).toThrow(
    "OWNER_IDENTITY_DENIED",
  );
  expect(ownerConnections()).toEqual([original]);
});

test("an authenticated session teaches owner and stored-developer records a pinned LAN route", async () => {
  const learnedLan = {
    kind: "lyre-owner-lan-v1" as const,
    ...identity,
    endpoint: { address: "192.168.1.44", port: 6792 },
  };
  const developer = {
    ...original,
    offer: relayOffer,
    developer: { principalId: original.principalId, projectIds: ["project-a"] },
  };
  saveOwner(developer);
  // A stored Developer record is read as a Viewer (ADR-0146): read-only, no developer grant.
  const { developer: _storedGrant, ...ownerFields } = developer;
  const asViewer = { ...ownerFields, permissions: ["daemon.read"] };
  const openedChannels: ReturnType<typeof channel>[] = [];
  fixture.open.mockImplementation(async () => {
    const opened = channel();
    openedChannels.push(opened);
    return opened;
  });
  const socket = createOwnerRelaySocket("host"),
    opened = vi.fn();
  socket.on("open", opened);
  await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
  openedChannels.at(-1)?.emit(
    JSON.stringify({
      type: "session",
      message: {
        type: "status",
        payload: { status: "server_info", serverId: "host", authenticatedLanOffer: learnedLan },
      },
    }),
  );
  expect(ownerConnections()).toEqual([{ ...asViewer, lanOffer: learnedLan }]);
  socket.close();

  fixture.open.mockClear();
  const reconnect = createOwnerRelaySocket("host"),
    reconnected = vi.fn();
  reconnect.on("open", reconnected);
  await vi.waitFor(() => expect(reconnected).toHaveBeenCalledOnce());
  expect(fixture.open.mock.calls[0]?.[0]).toEqual(learnedLan);
  expect(reconnect.getConnectionRoute?.()).toEqual({
    type: "directTcp",
    endpoint: "192.168.1.44:6792",
  });
  reconnect.close();

  saveOwnerLanOffer(developer, learnedLan);
  saveOwnerLanOffer(developer, null);
  expect(ownerConnections()).toEqual([asViewer]);
});
