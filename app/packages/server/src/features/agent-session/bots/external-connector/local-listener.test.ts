// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// A desktop-managed host listens only on a pipe or Unix socket; the Connector then needs a
// loopback port of its own for the user's tunnel.
import { createServer, request } from "node:http";
import path from "node:path";
import pino from "pino";
import { describe, expect, test } from "vitest";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { createTestPaseoDaemon } from "../../../../server/test-utils/paseo-daemon.js";
import { createConnectorLocalAccess } from "./local-listener.js";
import { ExternalConnectorService } from "./service.js";

const PUBLIC_HOST = "amble-connector.invalid";
const CONNECTOR = "/api/external-bots/connector";
const logger = pino({ level: "silent" });

const SERVED: Array<[method: string, path: string]> = [
  ["GET", `${CONNECTOR}/.well-known/oauth-protected-resource`],
  ["GET", `${CONNECTOR}/.well-known/oauth-authorization-server`],
  ["GET", "/api/external-bots/.well-known/oauth-authorization-server"],
  ["GET", "/.well-known/oauth-protected-resource/api/external-bots/connector"],
  ["GET", "/.well-known/oauth-authorization-server/api/external-bots"],
];

const REFUSED = [
  "/",
  "/api/health",
  "/api/status",
  "/ws",
  "/mcp",
  "/_internal/mcp/agents",
  "/api/external-bots",
  "/api/external-bots/anything",
  `${CONNECTOR}/`,
  `${CONNECTOR}/extra`,
  `${CONNECTOR}/../../status`,
];

function send(base: string, method: string, route: string, headers: Record<string, string> = {}) {
  const { port } = new URL(base);
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const outgoing = request(
      { host: "127.0.0.1", port, method, path: route, headers },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (body += chunk));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    outgoing.on("error", reject);
    outgoing.end(
      method === "POST"
        ? JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
        : undefined,
    );
  });
}

const mcpHeaders = (token: string) => ({
  accept: "application/json, text/event-stream",
  "content-type": "application/json",
  authorization: `Bearer ${token}`,
});

async function createService(directory: string, port: number, tcp: number | null = null) {
  let service: ExternalConnectorService | undefined;
  const localAccess = createConnectorLocalAccess({
    service: () => service,
    getDaemonAddress: () => (tcp === null ? null : { host: "0.0.0.0", port: tcp }),
    logger,
    port,
  });
  service = new ExternalConnectorService({
    directory,
    logger,
    localAccess,
    autoProcessDeliveries: false,
  });
  await service.start();
  return service;
}

const localUrl = async (service: ExternalConnectorService) => (await service.status()).localUrl;

describe("Connector on a host without a TCP address", () => {
  test("serves only the Connector routes on loopback, only while on", async () => {
    const directory = await createTempDir("connector-local-");
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, "127.0.0.1", resolve));
    const taken = (blocker.address() as { port: number }).port;
    const service = await createService(directory, taken);
    try {
      expect(await localUrl(service)).toBeNull();
      await service.configure({ enabled: true, publicBaseUrl: `https://${PUBLIC_HOST}` });
      const url = (await localUrl(service))!;
      expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/u);
      // The preferred port is taken, so another one is used.
      expect(new URL(url).port).not.toBe(String(taken));
      const { token } = await service.createBot({ name: "Tunnel", vendor: "other" });

      // Both a tunnel that keeps the public Host and one that rewrites it to the local address.
      for (const host of [PUBLIC_HOST, new URL(url).host, "localhost"]) {
        expect((await send(url, "POST", CONNECTOR, { host })).status, host).toBe(401);
        const listed = await send(url, "POST", CONNECTOR, { host, ...mcpHeaders(token) });
        expect(listed.status, host).toBe(200);
        expect(listed.body).toContain("check_in");
      }
      for (const [method, route] of SERVED) {
        expect((await send(url, method, route)).status, route).toBe(200);
      }
      for (const route of REFUSED) {
        for (const method of ["GET", "POST"]) {
          expect((await send(url, method, route)).status, `${method} ${route}`).toBe(404);
        }
      }
      const rebound = await send(url, "POST", CONNECTOR, {
        host: "evil.invalid",
        ...mcpHeaders(token),
      });
      expect(rebound.status).toBe(403);

      await service.configure({ enabled: false });
      expect(await localUrl(service)).toBeNull();
      await expect(send(url, "POST", CONNECTOR)).rejects.toThrow();

      await service.configure({ enabled: true });
      const again = (await localUrl(service))!;
      expect((await send(again, "POST", CONNECTOR)).status).toBe(401);
      await service.dispose();
      await expect(send(again, "POST", CONNECTOR)).rejects.toThrow();
    } finally {
      await service.dispose();
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
      await removeTempDir(directory);
    }
  }, 60_000);

  test("opens no extra port when the daemon has a TCP address", async () => {
    const directory = await createTempDir("connector-local-");
    const service = await createService(directory, 0, 4321);
    try {
      await service.configure({ enabled: true, publicBaseUrl: `https://${PUBLIC_HOST}` });
      expect(await localUrl(service)).toBe("http://127.0.0.1:4321");
    } finally {
      await service.dispose();
      await removeTempDir(directory);
    }
  }, 60_000);

  test("is wired into a daemon that listens only on a pipe or socket", async () => {
    const root = await createTempDir("connector-pipe-");
    // The Connector was turned on in an earlier run.
    const seed = new ExternalConnectorService({
      directory: path.join(root, ".paseo", "external-bots"),
      logger,
      autoProcessDeliveries: false,
    });
    await seed.start();
    await seed.configure({ enabled: true, publicBaseUrl: `https://${PUBLIC_HOST}` });
    await seed.dispose();
    const listenPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\amble-connector-test-${process.pid}`
        : path.join(root, "daemon.sock");
    const daemon = await createTestPaseoDaemon({ listenPath, paseoHomeRoot: root, cleanup: false });
    let url: string | undefined;
    try {
      // The port is 6775, or another free one when this computer already uses it. Only loopback
      // listeners are asked: the daemon's nearby access listens on the network address alone.
      const ports = (process as unknown as { _getActiveHandles(): unknown[] })
        ._getActiveHandles()
        .flatMap((handle) => {
          const server = handle as { listening?: boolean; address?: () => unknown };
          const address = server.listening ? server.address?.() : null;
          if (!address || typeof address !== "object") return [];
          const bound = address as { address: string; port: number };
          return bound.address === "127.0.0.1" ? [bound.port] : [];
        });
      for (const port of ports) {
        const base = `http://127.0.0.1:${port}`;
        const response = await send(base, "POST", CONNECTOR, { host: PUBLIC_HOST });
        if (response.body.includes("jsonrpc")) url = base;
      }
      expect(url).toBeDefined();
      expect((await send(url!, "GET", "/api/health")).status).toBe(404);
    } finally {
      await daemon.close();
      await expect(send(url ?? "http://127.0.0.1:1", "POST", CONNECTOR)).rejects.toThrow();
      await removeTempDir(root);
    }
  }, 300_000);
});
