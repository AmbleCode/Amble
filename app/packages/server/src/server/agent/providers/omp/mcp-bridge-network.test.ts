import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import pino from "pino";
import { afterEach, describe, expect, test } from "vitest";
import { OmpMcpBridge } from "./mcp-bridge.js";

const logger = pino({ level: "silent" });
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => new Promise<void>((done) => server.close(() => done()))),
  );
});

function listen(handler: Parameters<typeof createServer>[1]): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer(handler);
    servers.push(server);
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });
}

/** Minimal JSON-only MCP endpoint exposing one tool. */
function mcpHandler(hits: string[]): Parameters<typeof createServer>[1] {
  return (request, response) => {
    hits.push(`${request.method} ${request.url}`);
    if (request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const message = JSON.parse(body);
      if (message.id === undefined) {
        response.writeHead(202).end();
        return;
      }
      const result =
        message.method === "initialize"
          ? {
              protocolVersion: message.params.protocolVersion,
              capabilities: { tools: {} },
              serverInfo: { name: "loopback", version: "1" },
            }
          : { tools: [{ name: "ping", inputSchema: { type: "object", properties: {} } }] };
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
    });
  };
}

describe("OMP MCP bridge network admission", () => {
  test("keeps an owner-configured loopback HTTP server working", async () => {
    const hits: string[] = [];
    const port = await listen(mcpHandler(hits));
    const bridge = await OmpMcpBridge.connect({
      servers: { local: { type: "http", url: `http://127.0.0.1:${port}/mcp` } },
      cwd: process.cwd(),
      logger,
      env: {},
    });
    try {
      expect(bridge.definitions.map((tool) => tool.name)).toEqual([
        expect.stringMatching(/^mcp_local__ping_/),
      ]);
      expect(hits.length).toBeGreaterThan(0);
    } finally {
      await bridge.close();
    }
  });

  test("does not follow a configured server's redirect to another loopback endpoint", async () => {
    const targetHits: string[] = [];
    const targetPort = await listen(mcpHandler(targetHits));
    const port = await listen((_request, response) => {
      response.writeHead(307, { location: `http://127.0.0.1:${targetPort}/mcp` }).end();
    });
    const bridge = await OmpMcpBridge.connect({
      servers: { local: { type: "http", url: `http://127.0.0.1:${port}/mcp` } },
      cwd: process.cwd(),
      logger,
      env: {},
    });
    try {
      expect(bridge.definitions).toEqual([]);
      expect(targetHits).toEqual([]);
    } finally {
      await bridge.close();
    }
  });

  test("denies a metadata endpoint even when it is the configured URL", async () => {
    const bridge = await OmpMcpBridge.connect({
      servers: { meta: { type: "http", url: "http://169.254.169.254/mcp" } },
      cwd: process.cwd(),
      logger,
      env: {},
    });
    try {
      expect(bridge.definitions).toEqual([]);
    } finally {
      await bridge.close();
    }
  });
});
