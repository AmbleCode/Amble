import { afterEach, expect, test, vi } from "vitest";
import {
  generateKeyPair,
  exportPublicKey,
  openDaemonSecureChannel,
  type Transport,
} from "@amble/relay/e2ee";
import { exchange, openNativeChannel, openPinnedEncryptedChannel } from "./native-encrypted-relay";
import { nativeWebSocketFactory } from "@amble/client/internal/daemon-client-websocket-transport";
import type { WebSocketFactory } from "@amble/client/internal/daemon-client-transport-types";

// Every frame the client sends, and an optional in-memory host. Without a host the
// fixture answers each frame with a legacy-only ready, as a pre-Noise host would.
const wire = vi.hoisted(() => ({
  sent: [] as Array<string | ArrayBuffer>,
  host: null as null | {
    connect(toClient: (data: string | ArrayBuffer, binary: boolean) => void): void;
    receive(data: string | ArrayBuffer): void;
  },
}));

afterEach(() => {
  wire.sent.length = 0;
  wire.host = null;
});

vi.mock("@amble/client/internal/daemon-client-websocket-transport", () => ({
  nativeWebSocketFactory: vi.fn(),
  createWebSocketTransportFactory:
    (factory: WebSocketFactory) =>
    ({ url }: { url: string }) => {
      factory(url);
      let message: (data: string | ArrayBuffer, binary: boolean) => void = () => {};
      let close: (event: unknown) => void = () => {};
      const host = wire.host;
      host?.connect((data, binary) => message(data, binary));
      return {
        send(data: string | ArrayBuffer) {
          wire.sent.push(data);
          if (host) {
            queueMicrotask(() => host.receive(data));
            return;
          }
          queueMicrotask(() => message(JSON.stringify({ type: "e2ee_ready" }), false));
        },
        close(code = 1000) {
          close({ code });
        },
        onOpen(handler: () => void) {
          queueMicrotask(handler);
          return () => {};
        },
        onMessage(handler: typeof message) {
          message = handler;
          return () => {};
        },
        onClose(handler: typeof close) {
          close = handler;
          return () => {};
        },
        onError() {
          return () => {};
        },
      };
    },
}));

test("a bare numeric close reports disconnection without claiming denial or revocation", async () => {
  let close!: (code: number) => void;
  const pending = exchange(
    {
      closed: (fn) => {
        close = fn;
        return () => {};
      },
      message: () => () => {},
      send: async () => {},
    },
    { type: "amble.preview.status" },
  );
  close(4003);
  await expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
});

test("an authenticated denial still surfaces its exact code", async () => {
  let receive!: (data: string | ArrayBuffer) => void;
  const pending = exchange(
    {
      closed: () => () => {},
      message: (fn) => {
        receive = fn;
        return () => {};
      },
      send: async () => {},
    },
    { type: "amble.preview.status" },
  );
  receive(JSON.stringify({ type: "amble.preview.denied", code: "PREVIEW_PAID_REQUIRED" }));
  await expect(pending).rejects.toThrow("PREVIEW_PAID_REQUIRED");
});

test("an admission denial surfaces its exact bounded identity code", async () => {
  let receive!: (data: string | ArrayBuffer) => void;
  const pending = exchange(
    {
      closed: () => () => {},
      message: (fn) => {
        receive = fn;
        return () => {};
      },
      send: async () => {},
    },
    { type: "amble.owner.admit", credential: "saved" },
  );
  receive(JSON.stringify({ type: "amble.identity.denied", code: "OWNER_ACCOUNT_DENIED" }));
  await expect(pending).rejects.toThrow("OWNER_ACCOUNT_DENIED");
});

test("an identity denial with an unbounded code still fails closed", async () => {
  let receive!: (data: string | ArrayBuffer) => void;
  const pending = exchange(
    {
      closed: () => () => {},
      message: (fn) => {
        receive = fn;
        return () => {};
      },
      send: async () => {},
    },
    { type: "amble.owner.admit", credential: "saved" },
  );
  receive(JSON.stringify({ type: "amble.identity.denied", code: "raw text with spaces" }));
  await expect(pending).rejects.toThrow("OWNER_ADMISSION_DENIED");
});

test("native pinned channel rejects legacy ready before exposing owner or preview operations", async () => {
  await expect(
    openPinnedEncryptedChannel(
      { serverId: "host", daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey) },
      "ws://fixture.invalid",
    ),
  ).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  expect(nativeWebSocketFactory).toHaveBeenCalledWith("ws://fixture.invalid", {
    headers: { Origin: "amble://native", "X-Amble-Native-Transport": "owner-lan-v1" },
  });
});

test("preview LAN uses its own native marker while relay keeps its existing transport", async () => {
  const pin = {
    serverId: "host",
    daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey),
  };
  vi.mocked(nativeWebSocketFactory).mockClear();
  await expect(
    openNativeChannel({
      ...pin,
      version: 2,
      direct: { kind: "lan-e2ee-v1", address: "192.168.1.2", port: 6791 },
      relay: { endpoint: "relay.example:443", useTls: true },
    }),
  ).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  expect(nativeWebSocketFactory).toHaveBeenCalledExactlyOnceWith(
    "ws://192.168.1.2:6791/api/client-preview/direct",
    { headers: { Origin: "amble://native", "X-Amble-Native-Transport": "preview-lan-v1" } },
  );
  vi.mocked(nativeWebSocketFactory).mockClear();
  await expect(
    openNativeChannel({ ...pin, relayEndpoint: "relay.example:443", relayUseTls: true }),
  ).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  expect(nativeWebSocketFactory).toHaveBeenCalledWith(expect.stringMatching(/^wss:\/\//));
});

test("the preview client offers Noise endpoint security by default", async () => {
  await expect(
    openPinnedEncryptedChannel(
      { serverId: "host", daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey) },
      "ws://fixture.invalid",
    ),
  ).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  const hello = JSON.parse(String(wire.sent[0])) as Record<string, unknown>;
  expect(hello.type).toBe("e2ee_hello");
  expect(hello.protected).toMatchObject({ v: 1, message: expect.any(String) });
});

/** An in-memory host using the same daemon handshake every host since 0.2.2 runs. */
function installHost(onMessage: (data: string | ArrayBuffer, reply: Transport["send"]) => void) {
  const daemonKeyPair = generateKeyPair();
  let toClient: (data: string | ArrayBuffer, binary: boolean) => void = () => {};
  const transport: Transport = {
    send: (data) => {
      const payload = typeof data === "string" ? data : (data as ArrayBuffer);
      queueMicrotask(() => toClient(payload, typeof payload !== "string"));
    },
    close: () => {},
    onmessage: null,
    onclose: null,
    onerror: null,
  };
  wire.host = {
    connect(fn) {
      toClient = fn;
      // A 0.2.2 host's default: legacy admitted, Noise preferred.
      const opened = openDaemonSecureChannel(transport, {
        daemonKeyPair,
        events: {
          onmessage: (data) => onMessage(data, (out) => opened.then((c) => c.send(out))),
        },
      });
    },
    receive(data) {
      transport.onmessage?.({ data, isBinary: typeof data !== "string" });
    },
  };
  return { daemonPublicKeyB64: exportPublicKey(daemonKeyPair.publicKey) };
}

test("the preview client completes a protected channel with a 0.2.2-compatible host", async () => {
  const received: Array<string | ArrayBuffer> = [];
  const { daemonPublicKeyB64 } = installHost((data, reply) => {
    received.push(data);
    void reply(JSON.stringify({ type: "amble.preview.status", ok: true }));
  });
  const channel = await openPinnedEncryptedChannel(
    { serverId: "host", daemonPublicKeyB64 },
    "ws://fixture.invalid",
  );
  try {
    await expect(exchange(channel, { type: "amble.preview.status" })).resolves.toEqual({
      type: "amble.preview.status",
      ok: true,
    });
    expect(received).toEqual([JSON.stringify({ type: "amble.preview.status" })]);
    const hello = JSON.parse(String(wire.sent[0])) as Record<string, unknown>;
    expect(hello.protected).toMatchObject({ v: 1 });
  } finally {
    channel.close();
  }
});
