import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createOwnerTransport } from "./admitted-transport";
import type { EnrollmentRecord } from "./enrollment-client";
import type { OwnerOverlayOffer, RemoteOffer } from "@getpaseo/protocol/remote-access";

const exchange = vi.hoisted(() => vi.fn());
vi.mock("@/utils/native-encrypted-relay", () => ({ exchange }));
vi.mock("@/performance/connect-budget", () => ({
  beginConnectBudget: vi.fn(),
  disposeConnectBudget: vi.fn(),
  endConnectStage: vi.fn(),
  startConnectStage: vi.fn(),
  routeTimingObserver: () => vi.fn(),
}));
const identity = { serverId: "host", daemonPublicKeyB64: "A".repeat(43) + "=" };
const relayOffer: RemoteOffer = {
  ...identity,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const initial: EnrollmentRecord = {
  principalId: "owner",
  label: "Phone",
  credential: "saved-credential",
  permissions: ["workspace.read", "workspace.write"],
  offer: {
    kind: "lyre-owner-lan-v1",
    ...identity,
    endpoint: { address: "192.168.1.2", port: 6792 },
  },
};
const channel = () => ({
  close: vi.fn(),
  send: vi.fn(),
  message: vi.fn(() => vi.fn()),
  closed: vi.fn(() => vi.fn()),
});
beforeEach(() => {
  exchange.mockReset();
});
afterEach(() => vi.useRealTimers());

test.each(["lan", "overlay"])(
  "automatically discovers a returning %s without admitting the probe or interrupting an unavailable relay",
  async (kind) => {
    vi.useFakeTimers();
    const direct =
      kind === "lan"
        ? initial.offer
        : {
            ...identity,
            kind: "amble-owner-overlay-v1" as const,
            endpoint: { address: "100.101.102.103", port: 6792 },
          };
    let record: EnrollmentRecord = {
      ...initial,
      offer: relayOffer,
      ...(kind === "lan"
        ? { lanOffer: direct as typeof initial.lanOffer }
        : { overlayOffer: direct as OwnerOverlayOffer }),
    };
    let reachable = false;
    const relay = channel();
    const probe = channel();
    const open = vi.fn(async (offer: EnrollmentRecord["offer"]) => {
      if (!("kind" in offer)) return relay;
      if (!reachable) throw new Error("offline");
      return probe;
    });
    exchange.mockResolvedValue({ type: "lyre.owner.ready", relayOffer });
    const create = () =>
      createOwnerTransport("host", {
        read: async () => record,
        open,
        monitorDirectRoutes: true,
        saveLanOffer: async (_old, lan) => {
          record = { ...record, lanOffer: lan ?? undefined };
        },
      });
    const transport = create();
    const closed = vi.fn();
    transport.onClose(closed);
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(transport.getConnectionRoute?.()?.type).toBe("relay");
      await vi.advanceTimersByTimeAsync(15_000);
      expect(closed).not.toHaveBeenCalled();
      expect(relay.close).not.toHaveBeenCalled();
      reachable = true;
      await vi.advanceTimersByTimeAsync(15_000);
      expect(probe.close).toHaveBeenCalledOnce();
      expect(closed).toHaveBeenCalledOnce();
      expect(exchange).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
      const next = create();
      await vi.advanceTimersByTimeAsync(0);
      expect(next.getConnectionRoute?.()?.type).toBe("directTcp");
      expect(exchange.mock.calls[1]?.[1]).toEqual({
        type: "lyre.owner.admit",
        credential: initial.credential,
      });
      next.close();
    } finally {
      transport.close();
    }
  },
);

test("native account pairing uses LAN with its existing credential and reports the selected route", async () => {
  exchange.mockResolvedValue({ type: "lyre.owner.ready", relayOffer });
  const open = vi.fn(async () => channel());
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial, offer: relayOffer }),
    open,
    discover: async () => [{ address: "192.168.1.2", port: 6792, transport: "http" }],
  });
  const opened = vi.fn();
  transport.onOpen(opened);
  expect(transport.getConnectionRoute?.()).toBeUndefined();
  await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
  expect(open).toHaveBeenCalledExactlyOnceWith(
    { ...initial.offer, kind: "amble-owner-lan-v1" },
    expect.any(AbortSignal),
  );
  expect(exchange).toHaveBeenCalledWith(expect.anything(), {
    type: "lyre.owner.admit",
    credential: initial.credential,
  });
  expect(transport.getConnectionRoute?.()).toEqual({
    type: "directTcp",
    endpoint: "192.168.1.2:6792",
  });
  transport.close();
  expect(transport.getConnectionRoute?.()).toBeUndefined();
});

test("native discovered LAN admission denial never retries relay", async () => {
  exchange.mockRejectedValue(new Error("OWNER_ADMISSION_DENIED"));
  const open = vi.fn(async () => channel()),
    error = vi.fn();
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial, offer: relayOffer }),
    open,
    discover: async () => [{ address: "192.168.1.2", port: 6792, transport: "http" }],
  });
  transport.onError(error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect(open).toHaveBeenCalledOnce();
  expect(transport.getConnectionRoute?.()).toBeUndefined();
});

test("an existing Nearby pairing learns its relay and reconnects off-network with the same credential", async () => {
  let record = initial;
  let nearby = true;
  const open = vi.fn(async (offer: EnrollmentRecord["offer"]) => {
    if ("kind" in offer && !nearby) throw new Error("PREVIEW_DISCONNECTED");
    return channel();
  });
  exchange.mockResolvedValue({ type: "lyre.owner.ready", relayOffer });
  const create = () =>
    createOwnerTransport("host", {
      read: async () => record,
      open,
      expectedEndpoint: "192.168.1.2:6792",
      saveRelayOffer: async (expected, relay) => {
        expect(expected.credential).toBe("saved-credential");
        record = { ...record, ...(relay ? { relayOffer: relay } : {}) };
      },
    });
  const local = create(),
    onLocal = vi.fn();
  local.onOpen(onLocal);
  await vi.waitFor(() => expect(onLocal).toHaveBeenCalledOnce());
  expect(record.relayOffer).toEqual(relayOffer);
  local.close();
  nearby = false;
  const remote = create(),
    onRemote = vi.fn();
  remote.onOpen(onRemote);
  await vi.waitFor(() => expect(onRemote).toHaveBeenCalledOnce());
  expect(open.mock.calls.map(([offer]) => offer)).toEqual([
    initial.offer,
    initial.offer,
    relayOffer,
  ]);
  expect(exchange.mock.calls.map(([, request]) => request)).toEqual([
    { type: "lyre.owner.admit", credential: "saved-credential" },
    { type: "lyre.owner.admit", credential: "saved-credential" },
  ]);
  remote.send("workspace request");
  remote.close();
});

test("revoked admission closes the selected channel without retrying another route", async () => {
  const opened = channel(),
    open = vi.fn(async () => opened);
  exchange.mockResolvedValue({ type: "lyre.identity.denied", code: "OWNER_ADMISSION_DENIED" });
  const save = vi.fn(),
    error = vi.fn();
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial, relayOffer }),
    open,
    saveRelayOffer: save,
  });
  transport.onError(error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect(open).toHaveBeenCalledOnce();
  expect(opened.close).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
});

test("closing during connection establishment aborts networking", async () => {
  let signal: AbortSignal | undefined;
  const open = vi.fn(async (_offer, currentSignal) => {
    signal = currentSignal;
    return new Promise<ReturnType<typeof channel>>(() => {});
  });
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial, relayOffer }),
    open,
  });
  await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  transport.close();
  expect(signal?.aborted).toBe(true);
  expect(exchange).not.toHaveBeenCalled();
});

test("a refused admission keeps its exact code for the UI", async () => {
  const opened = channel();
  exchange.mockRejectedValueOnce(new Error("OWNER_ACCOUNT_DENIED"));
  const error = vi.fn();
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial }),
    open: vi.fn(async () => opened),
  });
  transport.onError(error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("OWNER_ACCOUNT_DENIED");
  expect(opened.close).toHaveBeenCalledOnce();
});

test("an unreachable host keeps its offline code distinct from a denial", async () => {
  const error = vi.fn();
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial }),
    open: vi.fn(async () => {
      throw new Error("PREVIEW_CONNECTION_TIMEOUT");
    }),
  });
  transport.onError(error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("PREVIEW_CONNECTION_TIMEOUT");
});

test("an unrecognised raw transport failure never leaks its text", async () => {
  const error = vi.fn();
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial }),
    open: vi.fn(async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.5:443");
    }),
  });
  transport.onError(error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect((error.mock.calls[0]![0] as Error).message).toBe("PREVIEW_TRANSPORT_DISCONNECTED");
});

test("closing after a failure neither double-reports nor re-closes the channel", async () => {
  const opened = channel();
  exchange.mockRejectedValueOnce(new Error("OWNER_ADMISSION_DENIED"));
  const error = vi.fn(),
    closed = vi.fn();
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial }),
    open: vi.fn(async () => opened),
  });
  transport.onError(error);
  transport.onClose(closed);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  transport.close();
  transport.close();
  expect(error).toHaveBeenCalledOnce();
  expect(closed).toHaveBeenCalledOnce();
  expect(opened.close).toHaveBeenCalledOnce();
});

test("a Nearby pairing learns and prefers its overlay route over the relay", async () => {
  const overlayOffer: OwnerOverlayOffer = {
    kind: "amble-owner-overlay-v1",
    ...identity,
    endpoint: { address: "100.101.102.103", port: 6792 },
  };
  let record: EnrollmentRecord = initial;
  let nearby = true;
  const open = vi.fn(async (offer: EnrollmentRecord["offer"]) => {
    if ("kind" in offer && offer.kind.endsWith("owner-lan-v1") && !nearby)
      throw new Error("PREVIEW_DISCONNECTED");
    return channel();
  });
  exchange.mockResolvedValue({ type: "lyre.owner.ready", relayOffer, overlayOffer });
  const create = () =>
    createOwnerTransport("host", {
      read: async () => record,
      open,
      expectedEndpoint: "192.168.1.2:6792",
      saveRelayOffer: async (expected, relay) => {
        record = { ...record, ...(relay ? { relayOffer: relay } : {}) };
      },
      saveOverlayOffer: async (expected, overlay) => {
        record = { ...record, ...(overlay ? { overlayOffer: overlay } : {}) };
      },
    });
  const local = create(),
    onLocal = vi.fn();
  local.onOpen(onLocal);
  await vi.waitFor(() => expect(onLocal).toHaveBeenCalledOnce());
  expect(record.relayOffer).toEqual(relayOffer);
  expect(record.overlayOffer).toEqual(overlayOffer);
  local.close();
  nearby = false;
  const remote = create(),
    onRemote = vi.fn();
  remote.onOpen(onRemote);
  await vi.waitFor(() => expect(onRemote).toHaveBeenCalledOnce());
  expect(open.mock.calls.map(([offer]) => offer)).toEqual([
    initial.offer,
    initial.offer,
    overlayOffer,
  ]);
  remote.close();
});

test("native owner transport persists a pinned LAN route from authenticated server info", async () => {
  let receive: ((data: string | ArrayBuffer) => void) | undefined;
  const openedChannel = {
    ...channel(),
    message: vi.fn((handler: (data: string | ArrayBuffer) => void) => {
      receive = handler;
      return vi.fn();
    }),
  };
  const learnedLan = {
    kind: "amble-owner-lan-v1" as const,
    ...identity,
    endpoint: { address: "192.168.1.44", port: 6792 },
  };
  const saveLanOffer = vi.fn(async () => {});
  exchange.mockResolvedValue({ type: "lyre.owner.ready" });
  const transport = createOwnerTransport("host", {
    read: async () => ({ ...initial, offer: relayOffer }),
    open: vi.fn(async () => openedChannel),
    discover: async () => [],
    saveLanOffer,
  });
  const onOpen = vi.fn(),
    onMessage = vi.fn();
  transport.onOpen(onOpen);
  transport.onMessage(onMessage);
  await vi.waitFor(() => expect(onOpen).toHaveBeenCalledOnce());
  receive?.(
    JSON.stringify({
      type: "session",
      message: {
        type: "status",
        payload: { status: "server_info", serverId: "host", authenticatedLanOffer: learnedLan },
      },
    }),
  );
  await vi.waitFor(() =>
    expect(saveLanOffer).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ credential: initial.credential }),
      learnedLan,
    ),
  );
  expect(onMessage).toHaveBeenCalledOnce();
  transport.close();
});
