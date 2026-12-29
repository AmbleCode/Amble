import { afterEach, expect, it, vi } from "vitest";
import { createStudioTransportBridge, type SelectedStudioConnection } from "./bridge";
import { createStudioTransportFactory, studioTransportUrl } from "./browser";
import {
  envelope,
  MAX_PENDING_FRAMES,
  type DaemonTransport,
  type StudioTransportMessage,
} from "./wire";

const identity = { sessionId: "panel-1", channelId: "channel-1", generation: 1 };
const local: SelectedStudioConnection = {
  kind: "local",
  home: "explicit-home",
  listen: "pipe://fixture",
  socketPath: "fixture",
};
const hello = JSON.stringify({
  type: "hello",
  clientId: "fixture",
  clientType: "browser",
  protocolVersion: 1,
  capabilities: { "future.feature": true },
});
const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const off of cleanup.splice(0)) off();
  vi.useRealTimers();
});

// A password connection is the one whose hello gains a secret, so it drives the privacy tests.
const password: SelectedStudioConnection = { kind: "password", connectionId: "explicit-choice" };
function fixture(selected: SelectedStudioConnection = password) {
  const handlers = {
    open: new Set<() => void>(),
    message: new Set<(data: unknown, binary: boolean) => void>(),
    close: new Set<(event?: unknown) => void>(),
    error: new Set<(event?: unknown) => void>(),
  };
  const bind = <T>(set: Set<T>, handler: T) => {
    set.add(handler);
    return () => {
      set.delete(handler);
    };
  };
  const send = vi.fn();
  const close = vi.fn();
  const proof = vi.fn(() => Promise.resolve("private-owner-proof"));
  const transport: DaemonTransport = {
    send,
    close,
    onOpen: (h) => bind(handlers.open, h),
    onMessage: (h) => bind(handlers.message, h),
    onClose: (h) => bind(handlers.close, h),
    onError: (h) => bind(handlers.error, h),
  };
  let trusted = true;
  const posted: StudioTransportMessage[] = [];
  const create = vi.fn(() => transport);
  const bridge = createStudioTransportBridge({
    identity,
    selected,
    isTrusted: () => trusted,
    createTransport: create,
    readPassword: proof,
    postMessage: (m) => {
      posted.push(m);
    },
  });
  cleanup.push(() => bridge.dispose());
  const frame = (sequence: number, value = hello) => ({
    ...envelope(identity, 1),
    kind: "send",
    sequence,
    data: { encoding: "text", value },
    isBinary: false,
  });
  const open = () => {
    bridge.receive({ ...envelope(identity, 1), kind: "open" });
    for (const h of handlers.open) h();
  };
  return {
    bridge,
    posted,
    send,
    close,
    proof,
    create,
    handlers,
    frame,
    open,
    untrust: () => {
      trusted = false;
    },
  };
}
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
it("exposes only validated server_info after hello and clears metadata on retirement", async () => {
  const f = fixture();
  f.open();
  const metadata = JSON.stringify({
    type: "session",
    message: {
      type: "status",
      payload: {
        status: "server_info",
        serverId: "fixture-host",
        hostname: "Fixture",
        features: { previewRendered: true },
      },
    },
  });
  for (const h of f.handlers.message) h(metadata, false);
  expect(f.bridge.getServerInfo()).toBeNull();
  expect(f.bridge.isConnected()).toBe(false);
  f.bridge.receive(f.frame(1));
  await settle();
  for (const h of f.handlers.message) h(metadata, false);
  expect(f.bridge.getServerInfo()).toMatchObject({ serverId: "fixture-host" });
  expect(f.bridge.isConnected()).toBe(true);
  f.bridge.dispose();
  expect(f.bridge.getServerInfo()).toBeNull();
  expect(f.bridge.isConnected()).toBe(false);
});

it("reads no proof or host until explicit open; proof is target-bound and never posted", async () => {
  const f = fixture();
  expect(f.create).not.toHaveBeenCalled();
  expect(f.proof).not.toHaveBeenCalled();
  f.open();
  expect(f.proof).not.toHaveBeenCalled();
  f.bridge.receive(f.frame(1));
  await settle();
  expect(f.proof).toHaveBeenCalledExactlyOnceWith(password);
  expect(JSON.parse(f.send.mock.calls[0][0])).toMatchObject({
    auth: { kind: "password", password: "private-owner-proof" },
    capabilities: { "future.feature": true },
  });
  expect(JSON.stringify(f.posted)).not.toContain("private-owner-proof");
});

it("sends a local host's hello without any credential over its owner endpoint", async () => {
  const f = fixture(local);
  f.open();
  f.bridge.receive(f.frame(1));
  await settle();
  expect(f.proof).not.toHaveBeenCalled();
  expect(JSON.parse(f.send.mock.calls[0][0])).not.toHaveProperty("auth");
});

it.each(["sessionId", "channelId", "generation"])(
  "denies a foreign %s without networking",
  (field) => {
    const f = fixture();
    expect(f.bridge.receive({ ...envelope(identity, 1), [field]: "foreign", kind: "open" })).toBe(
      false,
    );
    expect(f.create).not.toHaveBeenCalled();
  },
);
it("denies URLs/headers/selector injection in open", () => {
  const f = fixture();
  f.bridge.receive({
    ...envelope(identity, 1),
    kind: "open",
    url: "ws://wrong-host",
    headers: { Authorization: "proof" },
  });
  expect(f.create).not.toHaveBeenCalled();
  expect(f.posted.at(-1)?.kind).toBe("closed");
});
it("denies workspace trust loss on incoming and outgoing operations", async () => {
  const f = fixture();
  f.open();
  f.untrust();
  f.bridge.receive(f.frame(1));
  await settle();
  expect(f.proof).not.toHaveBeenCalled();
  expect(f.send).not.toHaveBeenCalled();
  expect(f.close).toHaveBeenCalled();
  const denied = fixture();
  denied.untrust();
  denied.open();
  expect(denied.create).not.toHaveBeenCalled();
});
it("denies TCP owner fallback and mismatch before creation", () => {
  for (const changed of [{ listen: "ws://127.0.0.1/ws" }, { socketPath: "other" }])
    expect(() =>
      createStudioTransportBridge({
        identity,
        selected: { ...local, ...changed },
        isTrusted: () => true,
        createTransport: vi.fn(),
        postMessage: vi.fn(),
      }),
    ).toThrow("AMBLE_STUDIO_INVALID_TARGET");
});
it.each([
  JSON.stringify({ type: "session", message: { type: "terminal.input" } }),
  JSON.stringify({
    type: "hello",
    clientId: "x",
    clientType: "browser",
    protocolVersion: 1,
    auth: { kind: "localCredential", token: "injected" },
  }),
  JSON.stringify({ type: "hello", clientId: "x", clientType: "browser", protocolVersion: 2 }),
  JSON.stringify({ type: "hello", clientId: "", clientType: "browser", protocolVersion: 1 }),
])("denies invalid/preauth frames: %s", async (data) => {
  const f = fixture();
  f.open();
  f.bridge.receive(f.frame(1, data));
  await settle();
  expect(f.send).not.toHaveBeenCalled();
  expect(f.proof).not.toHaveBeenCalled();
  expect(f.close).toHaveBeenCalled();
});
it("denies binary preauth and replayed hello", async () => {
  const binary = fixture();
  binary.open();
  binary.bridge.receive({
    ...binary.frame(1),
    data: { encoding: "bytes", value: [1] },
    isBinary: true,
  });
  await settle();
  expect(binary.send).not.toHaveBeenCalled();
  const replay = fixture();
  replay.open();
  replay.bridge.receive(replay.frame(1));
  await settle();
  replay.bridge.receive(replay.frame(2));
  await settle();
  expect(replay.send).toHaveBeenCalledTimes(1);
  expect(replay.close).toHaveBeenCalled();
});
it("disposal cancels late proof and old channel callbacks", async () => {
  const f = fixture();
  let resolve!: (value: string) => void;
  f.proof.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  f.open();
  f.bridge.receive(f.frame(1));
  const late = [...f.handlers.message][0];
  f.bridge.dispose();
  resolve("private-owner-proof");
  await settle();
  late("old", false);
  expect(f.send).not.toHaveBeenCalled();
  expect(f.posted.filter((m) => m.kind === "message")).toHaveLength(0);
  expect(f.handlers.message.size).toBe(0);
});
it("ephemeral probes coexist; stale close and replayed open cannot affect another socket", () => {
  const f = fixture();
  f.open();
  const late = [...f.handlers.close][0];
  f.bridge.receive({ ...envelope(identity, 2), kind: "open" });
  expect(f.close).not.toHaveBeenCalled();
  late({ code: 4004 });
  expect(f.bridge.receive({ ...envelope(identity, 1), kind: "close" })).toBe(false);
  expect(f.bridge.receive({ ...envelope(identity, 1), kind: "open" })).toBe(false);
  expect(f.create).toHaveBeenCalledTimes(2);
});
it("bounds concurrent probe channels without retiring existing clients", () => {
  const f = fixture();
  for (let id = 1; id <= 5; id++) f.bridge.receive({ ...envelope(identity, id), kind: "open" });
  expect(f.create).toHaveBeenCalledTimes(4);
  expect(f.close).not.toHaveBeenCalled();
  expect(f.posted.at(-1)).toMatchObject({
    kind: "closed",
    socketId: 5,
    reason: "AMBLE_STUDIO_CHANNEL_LIMIT",
  });
});
it("reflected proof and proof-reader errors cannot leak into messages", async () => {
  const f = fixture();
  f.open();
  f.bridge.receive(f.frame(1));
  await settle();
  for (const h of f.handlers.message) h(JSON.stringify({ secret: "private-owner-proof" }), false);
  expect(JSON.stringify(f.posted)).not.toContain("private-owner-proof");
  expect(f.close).toHaveBeenCalled();
  const failed = fixture();
  failed.proof.mockRejectedValueOnce(
    Object.assign(new Error("secret"), { code: "private-owner-proof" }),
  );
  failed.open();
  failed.bridge.receive(failed.frame(1));
  await settle();
  expect(JSON.stringify(failed.posted)).not.toContain("private-owner-proof");
});
it("preserves binary media and exact protocol errors/features after hello", async () => {
  const f = fixture();
  f.open();
  f.bridge.receive(f.frame(1));
  await settle();
  const payload = JSON.stringify({
    type: "session",
    message: { type: "future.feature", projectId: "other-project" },
  });
  // Host, not adapter, must make project/capability denials; do not add a second DTO policy.
  f.bridge.receive(f.frame(2, payload));
  await settle();
  expect(f.send.mock.calls[1][0]).toBe(payload);
  const hostError = JSON.stringify({
    type: "session",
    message: { type: "error", code: "PROJECT_ACCESS_DENIED", features: { future: true } },
  });
  for (const h of f.handlers.message) {
    h(hostError, false);
    h(new Uint8Array([0, 128, 255]), true);
  }
  expect(f.posted.filter((m) => m.kind === "message")).toMatchObject([
    { data: { value: hostError }, isBinary: false },
    { data: { value: [0, 128, 255] }, isBinary: true },
  ]);
});
it("requires existing admitted paired factory and does not read local proof", async () => {
  const selected: SelectedStudioConnection = {
    kind: "paired",
    hostId: "saved-host",
    connectionId: "saved-connection",
  };
  const f = fixture(selected);
  f.open();
  f.bridge.receive(f.frame(1));
  await settle();
  expect(f.create).toHaveBeenCalledWith(selected);
  expect(f.proof).not.toHaveBeenCalled();
  expect(f.send).toHaveBeenCalledWith(hello);
});
it("password mode privately injects hello auth without being mislabeled as paired", async () => {
  const f = fixture();
  const posted: StudioTransportMessage[] = [];
  const readSecret = vi.fn(async () => "private-password");
  const bridge = createStudioTransportBridge({
    identity,
    selected: { kind: "password", connectionId: "explicit-password-choice" },
    isTrusted: () => true,
    createTransport: f.create,
    readPassword: readSecret,
    postMessage: (m) => {
      posted.push(m);
    },
  });
  cleanup.push(() => bridge.dispose());
  expect(readSecret).not.toHaveBeenCalled();
  bridge.receive({ ...envelope(identity, 1), kind: "open" });
  for (const h of f.handlers.open) h();
  bridge.receive(f.frame(1));
  await settle();
  expect(JSON.parse(f.send.mock.calls[0][0])).toMatchObject({
    auth: { kind: "password", password: "private-password" },
  });
  expect(f.proof).not.toHaveBeenCalled();
  expect(JSON.stringify(posted)).not.toContain("private-password");
});
it("bounds stalled consumers and retires all pending ACK timers", () => {
  vi.useFakeTimers();
  const f = fixture();
  f.open();
  const listener = [...f.handlers.message][0];
  for (let i = 0; i <= MAX_PENDING_FRAMES; i++) listener("{}", false);
  expect(f.close).toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  const stalled = fixture();
  stalled.open();
  for (const h of stalled.handlers.message) h("{}", false);
  vi.advanceTimersByTime(30_000);
  expect(stalled.close).toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
it("denies malformed bytes and out-of-order sequences", async () => {
  const f = fixture();
  f.open();
  f.bridge.receive({ ...f.frame(1), data: { encoding: "bytes", value: [256, -1] } });
  await settle();
  expect(f.send).not.toHaveBeenCalled();
  const order = fixture();
  order.open();
  order.bridge.receive(order.frame(2));
  expect(order.proof).not.toHaveBeenCalled();
});
it("retains mandatory encryption upgrade failure without leaking raw socket details", () => {
  const f = fixture();
  f.open();
  for (const h of f.handlers.error) h(new Error("E2EE_UPDATE_REQUIRED"));
  expect(f.posted.at(-1)).toMatchObject({
    kind: "closed",
    code: 4004,
    reason: "E2EE_UPDATE_REQUIRED",
  });
  const secret = fixture();
  secret.open();
  for (const h of secret.handlers.error) h(new Error("private-owner-proof"));
  expect(JSON.stringify(secret.posted)).not.toContain("private-owner-proof");
});
it("browser factory denies target/header/protocol replacement before postMessage", () => {
  const post = vi.fn();
  const factory = createStudioTransportFactory({
    identity,
    postMessage: post,
    subscribe: () => () => {},
  });
  for (const options of [
    { url: "ws://wrong" },
    { url: studioTransportUrl(identity), headers: { Authorization: "proof" } },
    { url: studioTransportUrl(identity), protocols: ["paseo.bearer.proof"] },
  ])
    expect(() => factory(options)).toThrow("AMBLE_STUDIO_TRANSPORT_CONFIG_DENIED");
  expect(post).not.toHaveBeenCalled();
});
it("round-trips full browser transport with native event timing, ACKs and disposal", async () => {
  const f = fixture();
  const listeners = new Set<(m: unknown) => void>();
  const bridge = createStudioTransportBridge({
    identity,
    selected: local,
    isTrusted: () => true,
    createTransport: () => ({
      ...f.create(),
      onOpen: (listener) => {
        queueMicrotask(listener);
        return () => {};
      },
    }),
    readPassword: f.proof,
    postMessage: (m) => {
      for (const l of listeners) l(m);
    },
  });
  cleanup.push(() => bridge.dispose());
  const factory = createStudioTransportFactory({
    identity,
    postMessage: (m) => {
      bridge.receive(m);
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  });
  const client = factory({ url: studioTransportUrl(identity) });
  const opened = vi.fn(() => client.send(hello));
  client.onOpen(opened);
  expect(opened).not.toHaveBeenCalled();
  await settle();
  await settle();
  expect(opened).toHaveBeenCalledOnce();
  const message = vi.fn();
  client.onMessage(message);
  for (const h of f.handlers.message) h(new Uint8Array([0, 255]), true);
  expect(message).toHaveBeenCalledWith(new Uint8Array([0, 255]), true);
  client.close();
  expect(listeners.size).toBe(0);
  expect(() => client.send("{}")).toThrow("AMBLE_STUDIO_TRANSPORT_NOT_OPEN");
});
