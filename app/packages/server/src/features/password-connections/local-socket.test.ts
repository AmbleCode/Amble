import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import express, { type RequestHandler } from "express";
import { WebSocket } from "ws";
import { afterEach, describe, expect, test, vi } from "vitest";
import { mountLocalNativePreview } from "../app-development/native-app-preview/local-viewer.js";
import {
  LOCAL_PREVIEW_PATH,
  mountLocalPreview,
} from "../mobile-viewer/client-preview/local-ipc.js";
import { requirePreviewLocalOwner } from "../mobile-viewer/client-preview/owner-routes.js";
import { requireDirectOwner } from "../remote-routes/remote-access/direct.js";
import { createTestPaseoDaemon } from "../../server/test-utils/paseo-daemon.js";
import { refusesDirectSocket, requirePasswordForNetworkHttp } from "./index.js";

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

function track(server: http.Server) {
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return server;
}

async function listenTcp(server: http.Server): Promise<number> {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as net.AddressInfo).port;
}

async function listenIpc(server: http.Server): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "local-socket-"));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-local-socket-${randomUUID()}`
      : path.join(directory, "test.sock");
  server.listen(socketPath);
  await once(server, "listening");
  return socketPath;
}

/** Accepted TCP sockets on `port` report no peer address, as they do once the peer has reset. */
function withoutPeerAddress(port: () => number) {
  const emit = net.Server.prototype.emit;
  vi.spyOn(net.Server.prototype, "emit").mockImplementation(function (
    this: net.Server,
    event: string | symbol,
    ...args: unknown[]
  ) {
    const socket = args[0];
    if (event === "connection" && socket instanceof net.Socket && socket.localPort === port())
      Object.defineProperty(socket, "remoteAddress", { value: undefined });
    return emit.call(this, event, ...args);
  });
}

function status(options: http.RequestOptions): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = http.request({ path: "/", agent: false, ...options }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    request.on("error", reject);
    request.end();
  });
}

function guarded(guard: RequestHandler) {
  const app = express();
  app.use(guard, (_req, res) => void res.status(200).end());
  return track(http.createServer(app));
}

describe.each([
  ["owner routes", requirePreviewLocalOwner, 200],
  ["password-less network rule", requirePasswordForNetworkHttp(() => undefined), 200],
  // Past the listener check this route still wants its own bearer, so local answers 401.
  [
    "direct owner routes",
    requireDirectOwner(() => {
      throw new Error("no access store");
    }),
    401,
  ],
])("%s", (_name, guard, localStatus) => {
  test("admit a connection from the pipe or Unix socket", async () => {
    const socketPath = await listenIpc(guarded(guard));
    expect(await status({ socketPath })).toBe(localStatus);
  });

  test("refuse a TCP connection that reports no peer address", async () => {
    let port = 0;
    withoutPeerAddress(() => port);
    port = await listenTcp(guarded(guard));
    expect(await status({ host: "127.0.0.1", port })).toBe(403);
  });

  test("refuse a TCP connection accepted elsewhere and handed to a pipe server", async () => {
    const server = guarded(guard);
    await listenIpc(server);
    const extra = net.createServer((socket) => server.emit("connection", socket));
    cleanups.push(() => void extra.close());
    let port = 0;
    withoutPeerAddress(() => port);
    extra.listen(0, "127.0.0.1");
    await once(extra, "listening");
    port = (extra.address() as net.AddressInfo).port;
    expect(await status({ host: "127.0.0.1", port, headers: { Connection: "close" } })).toBe(403);
  });
});

test("owner routes refuse a TCP client that reset before the check ran", async () => {
  let arrived!: () => void;
  const requestArrived = new Promise<void>((resolve) => (arrived = resolve));
  let report!: (reached: boolean) => void;
  const reached = new Promise<boolean>((resolve) => (report = resolve));
  const app = express();
  app.use((req, _res, next) => {
    arrived();
    const poll = () => (req.socket.destroyed ? next() : void setTimeout(poll, 5));
    poll();
  });
  app.use((req, res) => {
    res.status = (() => {
      report(false);
      return { json: () => res.end() };
    }) as never;
    requirePreviewLocalOwner(req, res, () => {
      report(true);
      res.end();
    });
  });
  const port = await listenTcp(track(http.createServer(app)));
  const client = net.connect(port, "127.0.0.1");
  client.on("error", () => {});
  client.write("POST / HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n");
  await requestArrived;
  client.resetAndDestroy();
  expect(await reached).toBe(false);
});

test("a socket with neither an address nor a handle is not local", () => {
  expect(
    refusesDirectSocket({ socket: {}, passwordConfigured: false, hasBearerProtocol: false }),
  ).toBe(true);
});

const identity = { serverId: "host", daemonPublicKeyB64: "host-key" };
const headers = { "x-amble-server-id": "host", "x-amble-host-key": "host-key" };

function opens(url: string): Promise<boolean> {
  const ws = new WebSocket(url, { headers });
  cleanups.push(() => ws.terminate());
  return new Promise((resolve) => {
    ws.once("open", () => resolve(true));
    ws.on("error", () => resolve(false));
  });
}

describe.each([
  [
    "preview channel",
    LOCAL_PREVIEW_PATH,
    (server: http.Server, admitted: () => void) =>
      mountLocalPreview(server, { attachLocal: admitted } as never, identity),
  ],
  [
    "native preview channel",
    null,
    (server: http.Server) => mountLocalNativePreview(server, {} as never, identity),
  ],
])("%s", (_name, knownPath, mount) => {
  test("refuses a TCP upgrade that reports no peer address", async () => {
    const upgradePath =
      knownPath ??
      (await import("../app-development/native-app-preview/local-viewer.js"))
        .LOCAL_NATIVE_PREVIEW_PATH;
    const server = track(http.createServer());
    const admitted = vi.fn();
    const stop = mount(server, admitted);
    cleanups.push(() => void (typeof stop === "function" && stop()));
    let port = 0;
    withoutPeerAddress(() => port);
    port = await listenTcp(server);
    expect(await opens(`ws://127.0.0.1:${port}${upgradePath}`)).toBe(false);
    expect(admitted).not.toHaveBeenCalled();
  });
});

describe("a whole daemon with no password", () => {
  test("refuses owner routes, HTTP and the websocket to a TCP client with no peer address", async () => {
    const daemon = await createTestPaseoDaemon({});
    cleanups.push(() => daemon.close());
    const { port } = daemon;
    // Controls: the same requests from an ordinary loopback client.
    expect(await status({ host: "127.0.0.1", port, path: "/api/status" })).toBe(200);
    withoutPeerAddress(() => port);
    expect(await status({ host: "127.0.0.1", port, path: "/api/remote-access/" })).toBe(403);
    expect(await status({ host: "127.0.0.1", port, path: "/api/status" })).toBe(403);
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.on("error", () => {});
    cleanups.push(() => ws.terminate());
    const code = await new Promise<number | "still open">((resolve) => {
      ws.once("close", (value) => resolve(value));
      setTimeout(() => resolve("still open"), 3000);
    });
    expect(code).toBe(4003);
  });
});
