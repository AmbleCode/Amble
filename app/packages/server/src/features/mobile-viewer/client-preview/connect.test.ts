import { createServer, Socket } from "node:net";
import { once } from "node:events";
import { createServer as createHttpServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { expect, test, vi } from "vitest";
import { Duplex } from "node:stream";
import { setImmediate as immediate } from "node:timers/promises";
import { PreviewSessions } from "./sessions.js";
import { bridgePreviewService, connectPreviewService } from "./connect.js";

test("revocation closes a real preview connection without disconnecting another viewer", async () => {
  const peers = new Set<Socket>();
  const server = createServer((socket) => {
    peers.add(socket);
    socket.on("close", () => peers.delete(socket));
    socket.pipe(socket);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP listener");
  const sessions = new PreviewSessions({
    allows: () => true,
    resolve: () => ({ port: address.port, runtimeId: "running-service" }),
    now: Date.now,
    schedule: (expire, delay) => {
      const timer = setTimeout(expire, delay);
      return () => clearTimeout(timer);
    },
  });
  const target = { workspaceId: "workspace", scriptName: "app" };
  const a = sessions.issue({ principalId: "a", target });
  const b = sessions.issue({ principalId: "b", target });
  const first = connectPreviewService({ sessions, principalId: "a", token: a.token });
  const second = connectPreviewService({ sessions, principalId: "b", token: b.token });
  const errors: Error[] = [];
  first.on("error", (error) => errors.push(error));
  second.on("error", (error) => errors.push(error));
  try {
    await Promise.all([once(first, "connect"), once(second, "connect")]);
    expect(() => connectPreviewService({ sessions, principalId: "b", token: a.token })).toThrow();
    const firstClosed = new Promise<void>((resolve) => first.once("close", () => resolve()));
    sessions.revokePrincipal("a");
    await firstClosed;
    expect(first.destroyed).toBe(true);
    expect(second.destroyed).toBe(false);
    const echoed = once(second, "data");
    second.write("preview still interactive");
    const [bytes] = await echoed;
    expect(bytes.toString()).toBe("preview still interactive");
    expect(errors.map((error) => error.name)).toEqual(["AbortError"]);
  } finally {
    first.destroy();
    second.destroy();
    sessions.close();
    for (const peer of peers) peer.destroy();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      }),
    );
  }
});

test.each([false, true])(
  "the preview bridge carries HTTP and WebSocket app traffic and closes on revocation (metered: %s)",
  async (metered) => {
    const app = createHttpServer((request, response) => {
      response.setHeader("Connection", "close");
      response.setHeader("Content-Type", "text/plain; charset=utf-8");
      response.end(`app:${request.url}`);
    });
    const upgrades = new WebSocketServer({ server: app });
    upgrades.on("connection", (socket) => {
      socket.on("message", (data, binary) => socket.send(data, { binary }));
    });
    app.listen(0, "127.0.0.1");
    await once(app, "listening");
    const address = app.address();
    if (!address || typeof address === "string") throw new Error("Expected app listener");
    const sessions = new PreviewSessions({
      allows: (principal) => principal === "viewer",
      resolve: () => ({ port: address.port, runtimeId: "app-process" }),
      now: Date.now,
      schedule: (expire, delay) => {
        const timer = setTimeout(expire, delay);
        return () => clearTimeout(timer);
      },
    });
    const lease = sessions.issue({
      principalId: "viewer",
      target: { workspaceId: "project", scriptName: "app" },
    });
    let incomingBytes = 0;
    let creditedBytes = 0;
    const channels = new Set<Socket>();
    const gateway = createServer((channel) => {
      channels.add(channel);
      channel.on("data", (chunk: Buffer) => {
        incomingBytes += chunk.length;
      });
      channel.on("close", () => channels.delete(channel));
      bridgePreviewService({
        sessions,
        principalId: "viewer",
        token: lease.token,
        channel,
        onServiceWrite: metered
          ? (bytes) => {
              creditedBytes += bytes;
            }
          : undefined,
        onClose: () => undefined,
      });
    });
    gateway.listen(0, "127.0.0.1");
    await once(gateway, "listening");
    const gatewayAddress = gateway.address();
    if (!gatewayAddress || typeof gatewayAddress === "string") throw new Error("Expected gateway");
    const url = `127.0.0.1:${gatewayAddress.port}`;
    let viewer: WebSocket | null = null;
    try {
      const response = await fetch(`http://${url}/asset.js?version=2`);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe("app:/asset.js?version=2");
      viewer = new WebSocket(`ws://${url}/live`);
      await once(viewer, "open");
      const message = once(viewer, "message");
      viewer.send("interactive update");
      const [bytes] = await message;
      expect(bytes.toString()).toBe("interactive update");
      if (metered) {
        await expect.poll(() => creditedBytes, { timeout: 10_000 }).toBe(incomingBytes);
        expect(creditedBytes).toBeGreaterThan(Buffer.byteLength("interactive update"));
      }
      const closed = once(viewer, "close");
      sessions.revokePrincipal("viewer");
      await closed;
      expect(viewer.readyState).toBe(WebSocket.CLOSED);
    } finally {
      viewer?.terminate();
      sessions.close();
      for (const channel of channels) channel.destroy();
      for (const socket of upgrades.clients) socket.terminate();
      const gatewayClosed = once(gateway, "close");
      gateway.close();
      await gatewayClosed;
      const upgradesClosed = once(upgrades, "close");
      upgrades.close();
      await upgradesClosed;
      const appClosed = once(app, "close");
      app.close();
      await appClosed;
    }
  },
);

async function controlledBridge() {
  const writes: Array<{ chunk: Buffer; complete(error?: Error | null): void }> = [];
  const responses: Buffer[] = [];
  const service = new Socket();
  service._read = () => {};
  service._write = (chunk, _encoding, callback) => {
    writes.push({ chunk: Buffer.from(chunk), complete: callback });
  };
  const channel = new Duplex({
    read() {},
    write(chunk, _encoding, callback) {
      responses.push(Buffer.from(chunk));
      callback();
    },
  });
  const sessions = new PreviewSessions({
    allows: (principal) => principal === "viewer",
    resolve: () => ({ port: 43210, runtimeId: "controlled-service" }),
    now: Date.now,
    schedule: () => () => {},
  });
  const lease = sessions.issue({
    principalId: "viewer",
    target: { workspaceId: "project", scriptName: "app" },
  });
  const connectService = vi.fn(() => service);
  vi.doMock("node:net", () => ({ connect: connectService }));
  vi.resetModules();
  const { bridgePreviewService: bridge } = await import("./connect.js");
  const onServiceWrite = vi.fn();
  const onClose = vi.fn();
  bridge({ sessions, principalId: "viewer", token: lease.token, channel, onServiceWrite, onClose });
  expect(connectService).toHaveBeenCalledWith({
    host: "127.0.0.1",
    port: 43210,
    signal: sessions.resolve({ principalId: "viewer", token: lease.token }).signal,
  });
  return {
    writes,
    responses,
    service,
    channel,
    sessions,
    onServiceWrite,
    onClose,
    async close() {
      channel.destroy();
      service.destroy();
      for (const write of writes.splice(0)) write.complete(new Error("fixture closed"));
      sessions.close();
      vi.doUnmock("node:net");
      vi.resetModules();
      await immediate();
    },
  };
}

test("the metered bridge waits for destination writes and never credits a failed write", async () => {
  const f = await controlledBridge();
  try {
    const first = Buffer.alloc(128 * 1024, 7);
    const second = Buffer.from("second write");
    f.channel.push(first);
    f.channel.push(second);
    await expect.poll(() => f.writes.length, { timeout: 10_000 }).toBe(1);
    await immediate();
    expect(f.onServiceWrite).not.toHaveBeenCalled();
    expect(f.writes[0].chunk).toEqual(first);
    f.writes.shift()!.complete();
    await expect.poll(() => f.writes.length, { timeout: 10_000 }).toBe(1);
    expect(f.onServiceWrite.mock.calls).toEqual([[first.length]]);
    expect(f.writes[0].chunk).toEqual(second);
    const error = new Error("service write failed");
    f.writes.shift()!.complete(error);
    await expect.poll(() => f.onClose.mock.calls.length, { timeout: 10_000 }).toBe(1);
    expect(f.onClose.mock.calls[0][0]).toBe(error);
    expect(f.onServiceWrite.mock.calls).toEqual([[first.length]]);
    expect(f.channel.destroyed).toBe(true);
    expect(f.service.destroyed).toBe(true);
  } finally {
    await f.close();
  }
});

test.each(["service", "channel"] as const)(
  "the metered bridge tears down both directions on %s failure",
  async (side) => {
    const f = await controlledBridge();
    try {
      const error = new Error(`${side} failed`);
      f[side].destroy(error);
      await expect.poll(() => f.onClose.mock.calls.length, { timeout: 10_000 }).toBe(1);
      expect(f.onClose.mock.calls[0][0]).toBe(error);
      expect(f.channel.destroyed).toBe(true);
      expect(f.service.destroyed).toBe(true);
      expect(f.onServiceWrite).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  },
);

test.each(["service", "channel"] as const)("the metered bridge closes on %s EOF", async (side) => {
  const f = await controlledBridge();
  try {
    if (side === "service") f.service.push(Buffer.from("final response"));
    f[side].push(null);
    await expect.poll(() => f.onClose.mock.calls.length, { timeout: 10_000 }).toBe(1);
    if (side === "service") expect(Buffer.concat(f.responses).toString()).toBe("final response");
    expect(f.channel.destroyed).toBe(true);
    expect(f.service.destroyed).toBe(true);
  } finally {
    await f.close();
  }
});

test("the metered bridge applies byte backpressure to a blocked downstream reader", async () => {
  const f = await controlledBridge();
  let produced = 0;
  let unblock: (() => void) | undefined;
  f.channel._write = (_chunk, _encoding, callback) => {
    unblock = callback;
  };
  f.service._read = () => {
    while (produced < 100) {
      produced += 1;
      if (!f.service.push(Buffer.alloc(64 * 1024, produced))) return;
    }
  };
  try {
    await expect.poll(() => unblock !== undefined, { timeout: 10_000 }).toBe(true);
    await immediate();
    expect(produced).toBeLessThan(100);
    expect(f.service.isPaused()).toBe(true);
    const before = produced;
    unblock?.();
    await expect.poll(() => produced, { timeout: 10_000 }).toBeGreaterThan(before);
  } finally {
    await f.close();
  }
});
