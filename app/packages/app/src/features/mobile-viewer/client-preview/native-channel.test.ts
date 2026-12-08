import { expect, test, vi } from "vitest";
import { exchange, openNativeChannel, type NativeChannel } from "./native-channel";
import { createWebSocketTransportFactory } from "@getpaseo/client/internal/daemon-client-websocket-transport";
const cryptoFixture = vi.hoisted(() => ({ direct: false, respond: true }));
vi.mock("@getpaseo/relay/e2ee", async () => {
  const {
    PreviewDirectFrames,
    PREVIEW_DIRECT_CHALLENGE,
    PREVIEW_DIRECT_PROOF,
    PREVIEW_DIRECT_ACCEPTED,
  } = await import("@getpaseo/protocol/preview-direct");
  // The preview opens a protected secure channel; this stand-in plays the host's side of it.
  return {
    openClientSecureChannel: async (
      _transport: unknown,
      options: {
        minimumMode?: string;
        events: { onmessage(data: string | ArrayBuffer): void; onopen?(): void };
      },
    ) => {
      expect(options.minimumMode).toBe("protected");
      const events = options.events;
      const direct = cryptoFixture.direct;
      queueMicrotask(() => events.onopen?.());
      const records = new PreviewDirectFrames("ab".repeat(32), "server");
      if (direct && cryptoFixture.respond)
        setTimeout(
          () =>
            events.onmessage(
              JSON.stringify({ type: PREVIEW_DIRECT_CHALLENGE, nonce: "ab".repeat(32) }),
            ),
          0,
        );
      return {
        send: async (data: string | ArrayBuffer) => {
          if (direct && cryptoFixture.respond) {
            expect(records.decode(data)).toBe(PREVIEW_DIRECT_PROOF);
            setTimeout(() => events.onmessage(records.encode(PREVIEW_DIRECT_ACCEPTED)), 0);
          }
        },
      };
    },
  };
});
vi.mock("@getpaseo/client/internal/daemon-client-websocket-transport", () => ({
  createWebSocketTransportFactory: vi.fn(),
  nativeWebSocketFactory: vi.fn(),
}));

test("manual close settles a pending exchange immediately and notifies once", async () => {
  let onClose: ((event: unknown) => void) | undefined;
  vi.mocked(createWebSocketTransportFactory).mockReturnValue(() => ({
    send() {},
    close() {
      onClose?.({ code: 1000 });
    },
    onMessage: () => () => {},
    onClose(fn) {
      onClose = fn;
      return () => {
        onClose = undefined;
      };
    },
    onError: () => () => {},
    onOpen(fn) {
      queueMicrotask(fn);
      return () => {};
    },
  }));
  const channel = await openNativeChannel({
    serverId: "host",
    daemonPublicKeyB64: "key",
    relayEndpoint: "localhost:1234",
    relayUseTls: false,
  });
  const closed = vi.fn();
  channel.closed(closed);
  const pending = exchange(channel, {});
  const rejection = expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
  channel.close();
  channel.close();
  await rejection;
  expect(closed).toHaveBeenCalledTimes(1);
});

test("native cancellation closes a pending socket without waiting for a JS timer", async () => {
  const close = vi.fn();
  vi.mocked(createWebSocketTransportFactory).mockReturnValue(() => ({
    send() {},
    close,
    onMessage: () => () => {},
    onClose: () => () => {},
    onError: () => () => {},
    onOpen: () => () => {},
  }));
  const abort = new AbortController();
  const pending = openNativeChannel(
    {
      serverId: "host",
      daemonPublicKeyB64: "key",
      relayEndpoint: "localhost:1234",
      relayUseTls: false,
    },
    abort.signal,
  );
  const rejected = expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
  abort.abort();
  await rejected;
  expect(close).toHaveBeenCalledTimes(1);
});

test("larger enrollment responses are opt-in and still bounded", async () => {
  let message!: (data: string) => void;
  const channel = {
    selectedOffer: {
      serverId: "host",
      daemonPublicKeyB64: "key",
      relayEndpoint: "localhost:1234",
      relayUseTls: false,
    },
    send: async () => {},
    close() {},
    closed: () => () => {},
    message(fn: typeof message) {
      message = fn;
      return () => {};
    },
  } as NativeChannel;
  const large = JSON.stringify({
    projectIds: Array.from(
      { length: 64 },
      (_, i) => String(i).padStart(4, "0") + "\u0001".repeat(124),
    ),
  });
  expect(large.length).toBeGreaterThan(4096);
  expect(large.length).toBeLessThan(65536);
  const accepted = exchange(channel, {}, 65536);
  message(large);
  expect(await accepted).toEqual(JSON.parse(large));
  const ordinary = exchange(channel, {});
  const ordinaryDenial = expect(ordinary).rejects.toThrow("PREVIEW_RESPONSE_INVALID");
  message(large);
  await ordinaryDenial;
  const excessive = exchange(channel, {}, 65536);
  const excessiveDenial = expect(excessive).rejects.toThrow("PREVIEW_RESPONSE_INVALID");
  message(" ".repeat(65537));
  await excessiveDenial;
});

test("authenticated admission denial survives a relay-normalized close code", async () => {
  let message!: (data: string) => void;
  let closed!: (code: number) => void;
  const channel = {
    selectedOffer: {
      serverId: "host",
      daemonPublicKeyB64: "key",
      relayEndpoint: "localhost:1234",
      relayUseTls: false,
    },
    send: async () => {},
    close: vi.fn(),
    message: (fn: typeof message) => {
      message = fn;
      return () => {};
    },
    closed: (fn: typeof closed) => {
      closed = fn;
      return () => {};
    },
  } as NativeChannel;
  const response = exchange(channel, {});
  const denied = expect(response).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  message(JSON.stringify({ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" }));
  closed(1012);
  await denied;
});

function closableChannel() {
  let closed!: (code: number, reason?: string) => void;
  const channel = {
    selectedOffer: {
      serverId: "host",
      daemonPublicKeyB64: "key",
      relayEndpoint: "localhost:1234",
      relayUseTls: false,
    },
    send: async () => {},
    close: vi.fn(),
    message: () => () => {},
    closed: (fn: typeof closed) => {
      closed = fn;
      return () => {};
    },
  } as NativeChannel;
  return { channel, close: (code: number, reason?: string) => closed(code, reason) };
}

test("a 4003 close that keeps the paid-required reason says remote viewing was refused", async () => {
  const { channel, close } = closableChannel();
  const response = exchange(channel, {});
  const refused = expect(response).rejects.toThrow("PREVIEW_PAID_REQUIRED");
  close(4003, "PREVIEW_PAID_REQUIRED");
  await refused;
});

test("a bare 4003 close or another reason stays a disconnect", async () => {
  for (const reason of [undefined, "", "PREVIEW_ACCESS_REVOKED", "arbitrary text"]) {
    const { channel, close } = closableChannel();
    const response = exchange(channel, {});
    const disconnected = expect(response).rejects.toThrow("PREVIEW_DISCONNECTED");
    close(4003, reason);
    await disconnected;
  }
  // The reason text only matters on the host's own refusal code.
  const { channel, close } = closableChannel();
  const response = exchange(channel, {});
  const other = expect(response).rejects.toThrow("PREVIEW_DISCONNECTED");
  close(1012, "PREVIEW_PAID_REQUIRED");
  await other;
});

test("unknown denial codes are not promoted to trusted diagnostics", async () => {
  let message!: (data: string) => void;
  const channel = {
    selectedOffer: {
      serverId: "host",
      daemonPublicKeyB64: "key",
      relayEndpoint: "localhost:1234",
      relayUseTls: false,
    },
    send: async () => {},
    close: vi.fn(),
    message: (fn: typeof message) => {
      message = fn;
      return () => {};
    },
    closed: () => () => {},
  } as NativeChannel;
  const response = exchange(channel, {});
  const unknown = { type: "lyre.preview.denied", code: "arbitrary text" };
  message(JSON.stringify(unknown));
  expect(await response).toEqual(unknown);
});

test("an overlay selection stays on the overlay when the LAN is unreachable", async () => {
  const urls: string[] = [];
  vi.mocked(createWebSocketTransportFactory).mockReturnValue(({ url }) => {
    urls.push(url);
    cryptoFixture.direct = true;
    const errors = new Set<() => void>();
    return {
      send() {},
      close() {},
      onMessage: () => () => {},
      onClose: () => () => {},
      onError: (fn) => {
        const notify = () => fn(new Error("offline"));
        errors.add(notify);
        return () => {
          errors.delete(notify);
        };
      },
      onOpen: (fn) => {
        queueMicrotask(() => {
          // Away from home: only the owner overlay address answers.
          if (url.includes("192.168.1.2")) for (const error of errors) error();
          else fn();
        });
        return () => {};
      },
    };
  });
  const endpoint = (address: string) => ({
    kind: "lan-e2ee-v1" as const,
    address,
    port: 6791,
  });
  const identity = { version: 2 as const, serverId: "host", daemonPublicKeyB64: "key" };
  const channel = await openNativeChannel({
    ...identity,
    direct: endpoint("192.168.1.2"),
    overlay: endpoint("100.64.0.2"),
    relay: { endpoint: "relay.example:443", useTls: true },
  });
  expect(channel.selectedOffer).toStrictEqual({
    ...identity,
    direct: undefined,
    overlay: endpoint("100.64.0.2"),
    relay: undefined,
  });
  channel.close();
  urls.length = 0;
  const next = await openNativeChannel(channel.selectedOffer);
  expect(urls).toEqual(["ws://100.64.0.2:6791/api/client-preview/direct"]);
  next.close();
  cryptoFixture.direct = false;
});

test("v2 direct selection is pinned and offline offers never contact relay", async () => {
  const urls: string[] = [];
  let failDirect = false;
  vi.mocked(createWebSocketTransportFactory).mockReturnValue(({ url }) => {
    urls.push(url);
    cryptoFixture.direct = url.includes("/api/client-preview/direct");
    const errors = new Set<() => void>();
    return {
      send() {},
      close() {},
      onMessage: () => () => {},
      onClose: () => () => {},
      onError: (fn) => {
        const notify = () => fn(new Error("offline"));
        errors.add(notify);
        return () => {
          errors.delete(notify);
        };
      },
      onOpen: (fn) => {
        queueMicrotask(() => {
          if (failDirect && url.includes("/api/client-preview/direct"))
            for (const error of errors) error();
          else fn();
        });
        return () => {};
      },
    };
  });
  const direct = {
    version: 2 as const,
    serverId: "host",
    daemonPublicKeyB64: "key",
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
  };
  const channel = await openNativeChannel({
    ...direct,
    relay: { endpoint: "relay.example:443", useTls: true },
  });
  expect(channel.selectedOffer).toEqual({ ...direct, relay: undefined });
  channel.close();
  failDirect = true;
  await expect(openNativeChannel(channel.selectedOffer)).rejects.toThrow("PREVIEW_DISCONNECTED");
  expect(urls).toEqual([
    "ws://192.168.1.2:6791/api/client-preview/direct",
    "ws://192.168.1.2:6791/api/client-preview/direct",
  ]);
  const fallback = await openNativeChannel({
    ...direct,
    relay: { endpoint: "relay.example:443", useTls: true },
  });
  expect(fallback.selectedOffer).toEqual({
    serverId: "host",
    daemonPublicKeyB64: "key",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  });
  fallback.close();
  expect(urls.at(-1)).toContain("relay.example");
  cryptoFixture.respond = false;
  failDirect = false;
  vi.useFakeTimers();
  const blackhole = openNativeChannel({
    ...direct,
    relay: { endpoint: "relay.example:443", useTls: true },
  });
  await vi.advanceTimersByTimeAsync(5001);
  const recovered = await blackhole;
  expect(recovered.selectedOffer).toEqual({
    serverId: "host",
    daemonPublicKeyB64: "key",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  });
  recovered.close();
  vi.useRealTimers();
  cryptoFixture.direct = false;
  cryptoFixture.respond = true;
});
