import { randomBytes } from "node:crypto";
import { request as httpRequest, createServer, type Server } from "node:http";
import pino from "pino";
import { afterEach, describe, expect, test } from "vitest";
import { WebSocket } from "ws";
import { createPaseoDaemon } from "./bootstrap.js";
import { BuiltinPluginLoader } from "./plugins/builtin/index.js";
import { BundledAddonLoader } from "./plugins/builtin/addons.js";
import { desktopLoopbackPort, startDesktopLoopback } from "./desktop-loopback.js";
import { desktopDaemonListen } from "./desktop-daemon-listen.js";
import { hashDaemonPassword } from "./auth.js";
import { createTestPaseoDaemon } from "./test-utils/paseo-daemon.js";

const logger = pino({ level: "silent" });
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

function get(port: number, path: string, headers: Record<string, string> = {}) {
  return new Promise<number>((resolve, reject) => {
    httpRequest({ host: "127.0.0.1", port, path, headers, agent: false }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    })
      .on("upgrade", (response, socket) => {
        socket.destroy();
        resolve(response.statusCode ?? 0);
      })
      .on("error", reject)
      .end();
  });
}

const upgrade = { connection: "Upgrade", upgrade: "websocket" };

/** What a client that offers no password gets for its greeting. */
function greet(port: number) {
  return new Promise<"admitted" | "refused">((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    socket.on("open", () =>
      socket.send(
        JSON.stringify({ type: "hello", clientId: "probe", clientType: "cli", protocolVersion: 1 }),
      ),
    );
    socket.on("message", () => {
      resolve("admitted");
      socket.close();
    });
    socket.on("close", () => resolve("refused"));
    socket.on("error", reject);
  });
}

async function target(): Promise<Server> {
  const server = createServer((_request, response) => response.end("ok"));
  server.on("upgrade", (_request, socket) =>
    socket.end("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n"),
  );
  return server;
}

describe("the loopback port beside a desktop host's pipe", () => {
  test("hands every request and upgrade to the daemon's server", async () => {
    const loopback = await startDesktopLoopback({ target: await target(), port: 0, logger });
    if (!loopback) throw new Error("no port");
    cleanups.push(() => loopback.close());

    expect(await get(loopback.port, "/api/status")).toBe(200);
    expect(await get(loopback.port, "/ws", upgrade)).toBe(101);
    expect(await get(loopback.port, "/", { host: "web--repo.localhost:6777" })).toBe(200);
  });

  test("only a desktop-managed host on a pipe or socket adds it, unless turned off", () => {
    const desktop = { desktopManaged: true, listenType: "pipe" as const, setting: undefined };
    expect(desktopLoopbackPort(desktop)).toBe(6777);
    expect(desktopLoopbackPort({ ...desktop, listenType: "socket" })).toBe(6777);
    expect(desktopLoopbackPort({ ...desktop, listenType: "tcp" })).toBeNull();
    expect(desktopLoopbackPort({ ...desktop, desktopManaged: false })).toBeNull();
    expect(desktopLoopbackPort({ ...desktop, setting: "0" })).toBeNull();
  });

  test("a taken port is reported and left alone", async () => {
    const holder = createServer();
    await new Promise<void>((done) => holder.listen(0, "127.0.0.1", done));
    cleanups.push(() => void holder.close());
    const address = holder.address();
    if (!address || typeof address !== "object") throw new Error("no port");

    expect(
      await startDesktopLoopback({
        target: await target(),
        port: address.port,
        logger,
      }),
    ).toBeNull();
  });

  test.each([
    ["without a password", undefined],
    ["with a password", "correct-horse"],
  ])(
    "a real desktop-managed daemon %s",
    async (_name, password) => {
      // A TCP test daemon builds a complete configuration; the same home then starts on a pipe.
      const seed = await createTestPaseoDaemon({ cleanup: false });
      await seed.daemon.stop();
      const probe = createServer();
      await new Promise<void>((done) => probe.listen(0, "127.0.0.1", done));
      const address = probe.address();
      if (!address || typeof address !== "object") throw new Error("no port");
      const port = address.port;
      await new Promise<void>((done) => probe.close(() => done()));
      const daemon = await createPaseoDaemon(
        {
          ...seed.config,
          listen: desktopDaemonListen(seed.paseoHome),
          desktopManaged: true,
          hostnames: [],
          desktopLoopbackPort: port,
          ...(password ? { auth: { password: hashDaemonPassword(password) } } : {}),
        },
        logger,
        {
          builtinPlugins: new BuiltinPluginLoader(undefined, []),
          bundledAddons: new BundledAddonLoader(""),
          lazyTerminalWorker: true,
        },
      );
      cleanups.push(() => daemon.stop());
      await daemon.start();

      const authorization: Record<string, string> = password
        ? { authorization: `Bearer ${password}` }
        : {};
      const websocket = {
        ...upgrade,
        "sec-websocket-version": "13",
        "sec-websocket-key": randomBytes(16).toString("base64"),
      };
      // Owner routes stay on the private endpoint, the Amble permissions switch among them.
      expect(await get(port, "/api/remote-access/status", authorization)).toBe(403);
      expect(await get(port, "/api/amble-permissions", authorization)).toBe(403);
      // DNS rebinding and foreign pages are refused, with or without the password.
      const foreignHost = { ...authorization, host: "evil.example" };
      expect(await get(port, "/api/status", foreignHost)).toBe(403);
      expect(await get(port, "/ws", { ...websocket, ...foreignHost })).toBe(403);
      const foreignOrigin = { ...authorization, origin: "https://evil.example" };
      expect(await get(port, "/ws", { ...websocket, ...foreignOrigin })).toBe(403);
      const ownOrigin = { ...authorization, origin: `http://localhost:${port}` };
      expect(await get(port, "/ws", { ...websocket, ...ownOrigin })).toBe(101);

      expect(await get(port, "/api/status", authorization)).toBe(200);
      if (password) {
        expect(await get(port, "/api/status")).toBe(401);
        expect(await get(port, "/api/status", { authorization: "Bearer wrong" })).toBe(401);
        expect(await greet(port)).toBe("refused");
      } else {
        expect(await greet(port)).toBe("admitted");
      }
    },
    60_000,
  );
});
