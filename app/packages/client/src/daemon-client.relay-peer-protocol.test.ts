import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { exportPublicKey, generateKeyPair } from "@getpaseo/relay/e2ee";
import { DaemonClient, type DaemonClientConfig } from "./daemon-client.js";
import type { DaemonTransport } from "./daemon-client-transport-types.js";

// The validator chunk loads lazily; prepare it outside case timing.
beforeAll(async () => {
  await import("@getpaseo/protocol/validation/ws-outbound");
}, 60_000);

// ADR-0123: a previous-release Amble host answers a Noise hello with close 4004
// E2EE_UPDATE_REQUIRED; the client retries once as endpoint protocol v2 and reports the choice.

const RELAY_URL = "ws://relay.test/ws?role=client&serverId=srv_test&v=2";
const logger = { trace() {}, debug() {}, info() {}, warn() {}, error() {}, child: () => logger };
const clients: DaemonClient[] = [];

function createBase() {
  const sent: string[] = [];
  let onOpen: () => void = () => {};
  let onClose: (event?: unknown) => void = () => {};
  const transport: DaemonTransport = {
    send: (data) => {
      if (typeof data === "string") sent.push(data);
    },
    close: () => {},
    onMessage: () => () => {},
    onOpen: (handler) => {
      onOpen = handler;
      return () => {};
    },
    onClose: (handler) => {
      onClose = handler;
      return () => {};
    },
    onError: () => () => {},
  };
  return {
    transport,
    sent,
    open: () => onOpen(),
    close: (event: unknown) => onClose(event),
  };
}

function createClient(extra: Partial<NonNullable<DaemonClientConfig["e2ee"]>> = {}) {
  const bases: Array<ReturnType<typeof createBase>> = [];
  const onPeerProtocol = vi.fn();
  const client = new DaemonClient({
    url: RELAY_URL,
    clientId: "clsk_peer_protocol",
    logger,
    connectTimeoutMs: 5_000,
    e2ee: {
      enabled: true,
      daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey),
      onPeerProtocol,
      ...extra,
    },
    reconnect: { enabled: true, baseDelayMs: 60_000, maxDelayMs: 60_000 },
    transportFactory: () => {
      const base = createBase();
      bases.push(base);
      return base.transport;
    },
  });
  clients.push(client);
  return { client, bases, onPeerProtocol };
}

async function firstHello(base: ReturnType<typeof createBase>): Promise<Record<string, unknown>> {
  base.open();
  await vi.waitFor(() => expect(base.sent.length).toBeGreaterThan(0));
  return JSON.parse(base.sent[0]!) as Record<string, unknown>;
}

// These peers are admitted only before the v2 retirement date, so the date is pinned.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
});

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(clients.map((client) => client.close()));
  clients.length = 0;
});

test("retries once as amble-v2 after close 4004 E2EE_UPDATE_REQUIRED and reports the choice", async () => {
  const { client, bases, onPeerProtocol } = createClient();
  void client.connect().catch(() => {});
  await vi.waitFor(() => expect(bases).toHaveLength(1), { timeout: 15_000 });
  const noise = await firstHello(bases[0]!);
  expect(noise.protected).toBeDefined();
  expect(noise.version).toBeUndefined();

  bases[0]!.close({ code: 4004, reason: "E2EE_UPDATE_REQUIRED" });

  // The retry does not wait for the 60s reconnect backoff.
  await vi.waitFor(() => expect(bases).toHaveLength(2), { timeout: 15_000 });
  expect(onPeerProtocol).toHaveBeenCalledExactlyOnceWith("amble-v2");
  const v2 = await firstHello(bases[1]!);
  expect(v2.version).toBe(2);
  expect(v2.protected).toBeUndefined();
});

test("a remembered amble-v2 host is contacted with v2 from the first attempt", async () => {
  const { client, bases, onPeerProtocol } = createClient({ peerProtocol: "amble-v2" });
  void client.connect().catch(() => {});
  await vi.waitFor(() => expect(bases).toHaveLength(1), { timeout: 15_000 });
  const hello = await firstHello(bases[0]!);
  expect(hello.version).toBe(2);
  expect(onPeerProtocol).not.toHaveBeenCalled();
});

test("a second E2EE_UPDATE_REQUIRED after the v2 retry stops reconnecting", async () => {
  const { client, bases } = createClient({ peerProtocol: "amble-v2" });
  const pending = expect(client.connect()).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  await vi.waitFor(() => expect(bases).toHaveLength(1), { timeout: 15_000 });
  await firstHello(bases[0]!);
  bases[0]!.close({ code: 4004, reason: "E2EE_UPDATE_REQUIRED" });
  await pending;
  expect(bases).toHaveLength(1);
});

test("a protected minimum refuses the v2 retry", async () => {
  const { client, bases, onPeerProtocol } = createClient({ minimumMode: "protected" });
  const pending = expect(client.connect()).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  await vi.waitFor(() => expect(bases).toHaveLength(1), { timeout: 15_000 });
  await firstHello(bases[0]!);
  bases[0]!.close({ code: 4004, reason: "E2EE_UPDATE_REQUIRED" });
  await pending;
  expect(bases).toHaveLength(1);
  expect(onPeerProtocol).not.toHaveBeenCalled();
});
