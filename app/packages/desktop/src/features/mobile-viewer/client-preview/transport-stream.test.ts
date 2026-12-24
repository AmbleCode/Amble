import { once } from "node:events";
import { setImmediate as nextTurn } from "node:timers/promises";
import { createHash } from "node:crypto";
import { createServer, get } from "node:http";
import type { Socket } from "node:net";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { PREVIEW_CREDIT_WINDOW, PREVIEW_FRAME_BYTES } from "@amble/protocol/client-preview";
import { creditPreviewDuplex } from "../../../../../server/src/features/mobile-viewer/client-preview/credit-channel.js";
import { bridgePreviewService } from "../../../../../server/src/features/mobile-viewer/client-preview/connect.js";
import { PreviewSessions } from "../../../../../server/src/features/mobile-viewer/client-preview/sessions.js";

const f = vi.hoisted(() => ({ open: vi.fn(), exchange: vi.fn() }));
vi.mock("../../pairing/client-identity/index.js", () => ({ installationIdentity: vi.fn() }));
vi.mock("./local-channel.js", () => ({ matchingLocalSocket: vi.fn() }));
vi.mock("./direct-channel.js", () => ({ openDirectPreviewChannel: f.open }));
vi.mock("../../../daemon/encrypted-relay.js", () => ({
  openEncryptedRelayChannel: f.open,
  exchange: f.exchange,
}));
import { previewStream } from "./transport.js";
import { createPreviewStream } from "./credit-stream.js";

const route = {
  kind: "relay" as const,
  offer: {
    serverId: "host",
    daemonPublicKeyB64: "key",
    relayEndpoint: "relay",
    relayUseTls: true,
  },
};
function wire() {
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const closes = new Set<(code: number) => void>();
  const send = vi.fn(async (_data: string | ArrayBuffer) => {});
  const close = vi.fn();
  const channel = {
    send,
    close,
    message(fn: (data: string | ArrayBuffer) => void) {
      messages.add(fn);
      return () => {
        messages.delete(fn);
      };
    },
    closed(fn: (code: number) => void) {
      closes.add(fn);
      return () => {
        closes.delete(fn);
      };
    },
  };
  return {
    channel,
    send,
    close,
    emit(data: string | ArrayBuffer) {
      for (const fn of messages) fn(data);
    },
    closed(code: number) {
      for (const fn of closes) fn(code);
    },
  };
}
beforeEach(() => {
  vi.resetAllMocks();
});

test("a continuously flowing desktop reader returns credit for every consumed frame", async () => {
  const link = wire();
  let outstanding = 0;
  link.send.mockImplementation(async (data) => {
    if (typeof data !== "string") throw new Error("Expected receive credit");
    const value = JSON.parse(data) as { type: string; bytes: number };
    expect(value.type).toBe("amble.preview.credit");
    outstanding -= value.bytes;
  });
  const stream = createPreviewStream(link.channel, vi.fn(), true);
  let received = 0;
  stream.on("error", () => {});
  stream.on("data", (chunk: Buffer) => {
    received += chunk.length;
  });
  const total = PREVIEW_CREDIT_WINDOW * 3;
  try {
    await nextTurn();
    for (
      let sent = 0;
      sent < total && outstanding + PREVIEW_FRAME_BYTES <= PREVIEW_CREDIT_WINDOW;
      sent += PREVIEW_FRAME_BYTES
    ) {
      outstanding += PREVIEW_FRAME_BYTES;
      link.emit(new ArrayBuffer(PREVIEW_FRAME_BYTES));
    }
    expect(received).toBe(total);
    expect(outstanding).toBe(0);
    expect(link.send).toHaveBeenCalledTimes(total / PREVIEW_FRAME_BYTES);
    expect(stream.readableLength).toBe(0);
    expect(stream.destroyed).toBe(false);
  } finally {
    stream.destroy();
  }
});

test("desktop negotiates the host's bounded credit window for its exact target", async () => {
  const link = wire();
  f.open.mockResolvedValue(link.channel);
  f.exchange.mockResolvedValue({
    ready: true,
    flowControl: "credit-v1",
    receiveWindow: PREVIEW_CREDIT_WINDOW,
  });
  const stream = await previewStream(route, "credential", "lease", vi.fn(), {
    workspaceId: "w",
    scriptName: "desktop-test",
  });
  try {
    expect(f.exchange).toHaveBeenCalledWith(link.channel, {
      type: "amble.preview.connect",
      credential: "credential",
      token: "lease",
      remote: { workspaceId: "w", scriptName: "desktop-test" },
      flowControl: "credit-v1",
      receiveWindow: PREVIEW_CREDIT_WINDOW,
    });
  } finally {
    stream.destroy();
  }
});

test("a pre-credit host keeps its legacy stream on the same pinned route", async () => {
  const first = wire();
  const legacy = wire();
  f.open.mockResolvedValueOnce(first.channel).mockResolvedValueOnce(legacy.channel);
  f.exchange
    .mockResolvedValueOnce({ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" })
    .mockResolvedValueOnce({ ready: true });
  const target = { workspaceId: "w", scriptName: "web" };
  const stream = await previewStream(route, "credential", "lease", vi.fn(), target);
  try {
    expect(first.close).toHaveBeenCalledOnce();
    expect(f.open).toHaveBeenNthCalledWith(2, route.offer, undefined);
    expect(f.exchange).toHaveBeenNthCalledWith(2, legacy.channel, {
      type: "amble.preview.connect",
      credential: "credential",
      token: "lease",
      remote: target,
    });
    legacy.emit(Uint8Array.from(Buffer.from("legacy bytes")).buffer);
    expect(stream.read()?.toString()).toBe("legacy bytes");
    expect(legacy.send).not.toHaveBeenCalled();
  } finally {
    stream.destroy();
  }
});

test("the Node HTTP consumer delivers a large response through bounded credited traffic", async () => {
  const payload = Buffer.alloc(12 * 1024 * 1024, 43);
  const app = createServer((_req, res) => {
    res.end(payload);
  });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const address = app.address();
  if (!address || typeof address === "string") throw new Error("fixture");
  const sessions = new PreviewSessions({
    allows: (id) => id === "viewer",
    resolve: () => ({ port: address.port, runtimeId: "app" }),
    now: Date.now,
    schedule: (expire, delay) => {
      const timer = setTimeout(expire, delay);
      return () => clearTimeout(timer);
    },
  });
  const lease = sessions.issue({
    principalId: "viewer",
    target: { workspaceId: "w", scriptName: "web" },
  });
  const link = wire();
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const host = creditPreviewDuplex({
    send(data) {
      queueMicrotask(() =>
        link.emit(
          typeof data === "string"
            ? data
            : Uint8Array.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data).buffer,
        ),
      );
    },
    close() {
      queueMicrotask(() => link.closed(1005));
    },
    on(event, listener) {
      listeners.set(event, listener);
    },
  });
  link.send.mockImplementation(async (data) => {
    listeners.get("message")?.(data);
  });
  const stream = createPreviewStream(link.channel, vi.fn(), true);
  let hostFailure: Error | null | undefined;
  bridgePreviewService({
    sessions,
    principalId: "viewer",
    token: lease.token,
    channel: host.channel,
    onServiceWrite: host.acknowledgeWritten,
    onClose: (error) => {
      hostFailure = error;
    },
  });
  let request: ReturnType<typeof get> | undefined;
  try {
    const response = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
      request = get(
        {
          hostname: "localhost",
          path: "/bundle",
          headers: { Connection: "close" },
          signal: AbortSignal.timeout(8000),
          createConnection: () => stream as Socket,
        },
        resolve,
      );
      request.on("error", reject);
    });
    let bytes = 0;
    const hash = createHash("sha256");
    for await (const chunk of response) {
      bytes += chunk.length;
      hash.update(chunk);
      await new Promise((resolve) => setTimeout(resolve, 2));
      expect(stream.readableLength).toBeLessThanOrEqual(PREVIEW_CREDIT_WINDOW);
    }
    expect(response.complete).toBe(true);
    if (hostFailure) throw hostFailure;
    expect(bytes).toBe(payload.length);
    expect(hash.digest("hex")).toBe(createHash("sha256").update(payload).digest("hex"));
  } finally {
    request?.destroy();
    stream.destroy();
    host.channel.destroy();
    sessions.close();
    app.closeAllConnections();
    await new Promise<void>((resolve) => {
      app.close(() => resolve());
    });
  }
}, 10000);

test.each(["PREVIEW_ACCESS_DENIED", "PAIRING_IDENTITY_DENIED", "PREVIEW_PAID_REQUIRED"])(
  "%s cannot admit a stream during negotiation",
  async (code) => {
    const first = wire();
    const second = wire();
    f.open.mockResolvedValueOnce(first.channel).mockResolvedValueOnce(second.channel);
    f.exchange.mockResolvedValue({ type: "amble.preview.denied", code });
    await expect(previewStream(route, "credential", "lease", vi.fn())).rejects.toThrow(code);
    expect(first.close).toHaveBeenCalledOnce();
    expect(f.exchange).toHaveBeenCalledTimes(code === "PREVIEW_ACCESS_DENIED" ? 2 : 1);
    if (code === "PREVIEW_ACCESS_DENIED") expect(second.close).toHaveBeenCalledOnce();
  },
);

test("a malformed flow-control acknowledgment cannot become a legacy stream", async () => {
  const link = wire();
  f.open.mockResolvedValue(link.channel);
  f.exchange.mockResolvedValue({
    ready: true,
    flowControl: "credit-v1",
    receiveWindow: PREVIEW_CREDIT_WINDOW * 2,
  });
  await expect(previewStream(route, "credential", "lease", vi.fn())).rejects.toThrow(
    "PREVIEW_CREDIT_DENIED",
  );
  expect(f.open).toHaveBeenCalledOnce();
  expect(link.close).toHaveBeenCalledOnce();
});

test("a paused desktop reader receives a full large bundle without overflowing", async () => {
  const link = wire();
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const host = creditPreviewDuplex({
    send(data) {
      queueMicrotask(() =>
        link.emit(
          typeof data === "string"
            ? data
            : Uint8Array.from(
                new Uint8Array(
                  data instanceof ArrayBuffer ? data : data.buffer,
                  data instanceof ArrayBuffer ? 0 : data.byteOffset,
                  data.byteLength,
                ),
              ).buffer,
        ),
      );
    },
    close() {},
    on(event, listener) {
      listeners.set(event, listener);
    },
  });
  link.send.mockImplementation(async (data) => {
    listeners.get("message")?.(data);
  });
  f.open.mockResolvedValue(link.channel);
  f.exchange.mockResolvedValue({
    ready: true,
    flowControl: "credit-v1",
    receiveWindow: PREVIEW_CREDIT_WINDOW,
  });
  const stream = await previewStream(route, "credential", "lease", vi.fn());
  const payload = Buffer.alloc(10 * 1024 * 1024, 42);
  const expected = createHash("sha256").update(payload).digest("hex");
  const hash = createHash("sha256");
  let bytes = 0;
  host.channel.on("error", () => {});
  stream.on("error", () => {});
  const sending = (async () => {
    for (let offset = 0; offset < payload.length; offset += PREVIEW_FRAME_BYTES)
      await new Promise<void>((resolve, reject) => {
        host.channel.write(payload.subarray(offset, offset + PREVIEW_FRAME_BYTES), (error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
  })();
  try {
    await expect.poll(() => stream.readableLength).toBe(PREVIEW_CREDIT_WINDOW);
    await nextTurn();
    expect(stream.destroyed).toBe(false);
    expect(link.send).not.toHaveBeenCalled();
    const sink = new Writable({
      write(chunk: Buffer, _encoding, done) {
        bytes += chunk.length;
        hash.update(chunk);
        setImmediate(done);
      },
    });
    const reading = pipeline(stream, sink);
    await sending;
    await expect.poll(() => bytes).toBe(payload.length);
    stream.push(null);
    await reading;
    expect(hash.digest("hex")).toBe(expected);
  } finally {
    stream.destroy();
    host.channel.destroy();
    await sending.catch(() => {});
  }
});

test("writes wait for host destination credit and close releases a blocked writer", async () => {
  const link = wire();
  const stream = createPreviewStream(link.channel, vi.fn(), true);
  stream.on("error", () => {});
  const pending = new Promise<Error | null | undefined>((resolve) => {
    stream.write(Buffer.alloc(PREVIEW_CREDIT_WINDOW + PREVIEW_FRAME_BYTES), resolve);
  });
  await expect.poll(() => link.send.mock.calls.length).toBe(4);
  await nextTurn();
  expect(link.send).toHaveBeenCalledTimes(4);
  link.emit(JSON.stringify({ type: "amble.preview.credit", bytes: PREVIEW_FRAME_BYTES }));
  expect(await pending).toBeNull();
  const blocked = new Promise<Error | null | undefined>((resolve) => {
    stream.write(Buffer.alloc(PREVIEW_CREDIT_WINDOW), resolve);
  });
  await nextTurn();
  stream.destroy();
  expect((await blocked)?.message).toBe("PREVIEW_DISCONNECTED");
  expect(link.close).toHaveBeenCalledOnce();
});

test.each([
  JSON.stringify({ type: "amble.preview.credit", bytes: 1 }),
  JSON.stringify({ type: "amble.preview.credit", bytes: 0 }),
  Buffer.alloc(PREVIEW_FRAME_BYTES + 1).buffer,
])("unearned credit and oversized frames retain fail-closed behavior", async (frame) => {
  const link = wire();
  const stream = createPreviewStream(link.channel, vi.fn(), true);
  const failure = once(stream, "error");
  link.emit(frame);
  expect((await failure)[0].message).toBe("PREVIEW_CREDIT_DENIED");
  expect(stream.destroyed).toBe(true);
});

test("an over-window sender is denied before any reader can return credit", async () => {
  const link = wire();
  const stream = createPreviewStream(link.channel, vi.fn(), true);
  const failure = once(stream, "error");
  for (let i = 0; i < 5; i++) link.emit(Buffer.alloc(PREVIEW_FRAME_BYTES).buffer);
  expect((await failure)[0].message).toBe("PREVIEW_CREDIT_DENIED");
  expect(link.send).not.toHaveBeenCalled();
});

test.each([
  ["amble.preview.revoked", 4003],
  ["amble.preview.source-changed", 4001],
] as const)("%s still terminates the exact stream", async (type, code) => {
  const link = wire();
  const onClose = vi.fn();
  const stream = createPreviewStream(link.channel, onClose, true);
  link.emit(JSON.stringify({ type }));
  expect(stream.destroyed).toBe(true);
  expect(onClose).toHaveBeenCalledWith(code);
});
