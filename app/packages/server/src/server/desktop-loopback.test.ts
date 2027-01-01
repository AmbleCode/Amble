import { request as httpRequest, createServer, type Server } from "node:http";
import pino from "pino";
import { afterEach, describe, expect, test } from "vitest";
import { createPaseoDaemon } from "./bootstrap.js";
import { BuiltinPluginLoader } from "./plugins/builtin/index.js";
import { BundledAddonLoader } from "./plugins/builtin/addons.js";
import { startDesktopLoopback, wantsDesktopLoopback } from "./desktop-loopback.js";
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

async function target(): Promise<Server> {
  const server = createServer((_request, response) => response.end("ok"));
  server.on("upgrade", (_request, socket) =>
    socket.end("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n"),
  );
  return server;
}

describe("the loopback port beside a desktop host's pipe", () => {
  test("answers only the health check until a password is set", async () => {
    let password = false;
    const loopback = await startDesktopLoopback({
      target: await target(),
      hasPassword: () => password,
      isPreviewHost: (host) => host === "web--repo.example.com",
      port: 0,
      logger,
    });
    if (!loopback) throw new Error("no port");
    cleanups.push(() => loopback.close());

    expect(await get(loopback.port, "/api/health")).toBe(200);
    expect(await get(loopback.port, "/api/status")).toBe(403);
    expect(await get(loopback.port, "/ws", upgrade)).toBe(403);
    expect(await get(loopback.port, "/api/health", upgrade)).toBe(403);
    password = true;
    expect(await get(loopback.port, "/api/status")).toBe(200);
    expect(await get(loopback.port, "/ws", upgrade)).toBe(101);
    // Previews are served before authentication, so never through this port.
    expect(await get(loopback.port, "/", { host: "web--repo.example.com" })).toBe(403);
    expect(await get(loopback.port, "/", { host: "web--repo.localhost:6777" })).toBe(403);
    expect(await get(loopback.port, "/ws", { ...upgrade, host: "web--repo.localhost" })).toBe(403);
  });

  test("only a desktop-managed host on a pipe or socket adds it, unless turned off", () => {
    const desktop = { desktopManaged: true, listenType: "pipe" as const, setting: undefined };
    expect(wantsDesktopLoopback(desktop)).toBe(true);
    expect(wantsDesktopLoopback({ ...desktop, listenType: "socket" })).toBe(true);
    expect(wantsDesktopLoopback({ ...desktop, listenType: "tcp" })).toBe(false);
    expect(wantsDesktopLoopback({ ...desktop, desktopManaged: false })).toBe(false);
    expect(wantsDesktopLoopback({ ...desktop, setting: "0" })).toBe(false);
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
        hasPassword: () => true,
        isPreviewHost: () => false,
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

      expect(await get(port, "/api/health")).toBe(200);
      // Owner routes stay on the private endpoint, and a foreign Host is still refused.
      const authorization: Record<string, string> = password
        ? { authorization: `Bearer ${password}` }
        : {};
      expect(await get(port, "/api/remote-access/status", authorization)).toBe(403);
      expect(await get(port, "/api/status", { ...authorization, host: "evil.example" })).toBe(403);
      if (password) {
        expect(await get(port, "/api/status")).toBe(401);
        expect(await get(port, "/api/status", { authorization: "Bearer wrong" })).toBe(401);
        expect(await get(port, "/api/status", authorization)).toBe(200);
      } else {
        expect(await get(port, "/api/status")).toBe(403);
        expect(await get(port, "/ws", upgrade)).toBe(403);
      }
    },
    60_000,
  );
});
