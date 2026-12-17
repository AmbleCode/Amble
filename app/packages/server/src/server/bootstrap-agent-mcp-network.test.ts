import http from "node:http";
import net from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { hashDaemonPassword } from "./auth.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "./test-utils/paseo-daemon.js";

/** Connections accepted on `port` report this peer address. The test itself stays on loopback. */
function asPeer(port: number, address: string) {
  const emit = net.Server.prototype.emit;
  vi.spyOn(net.Server.prototype, "emit").mockImplementation(function (
    this: net.Server,
    event: string | symbol,
    ...args: unknown[]
  ) {
    const socket = args[0];
    if (event === "connection" && socket instanceof net.Socket && socket.localPort === port)
      Object.defineProperty(socket, "remoteAddress", { value: address });
    return emit.call(this, event, ...args);
  });
}

function listTools(
  port: number,
  headers: Record<string, string> = {},
  path = "/mcp/agents",
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: "POST",
        agent: false,
        headers: {
          Accept: "application/json, text/event-stream",
          "Content-Type": "application/json",
          ...headers,
        },
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    request.on("error", reject);
    request.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }));
  });
}

afterEach(() => vi.restoreAllMocks());

describe("/mcp/agents on a daemon with no password", () => {
  let daemon: TestPaseoDaemon;
  beforeAll(async () => {
    daemon = await createTestPaseoDaemon({});
  }, 60_000);
  afterAll(async () => {
    await daemon?.close();
  });

  describe.each(["192.168.1.50", "100.101.102.103", "203.0.113.9", "2001:db8::7"])(
    "from another device at %s",
    (address) => {
      test.each(["/mcp/agents", "/mcp/agents/", "/MCP/Agents", "/mcp/agents?callerAgentId=x"])(
        "%s is refused without a credential",
        async (path) => {
          asPeer(daemon.port, address);
          const response = await listTools(daemon.port, {}, path);
          expect(response.status).toBe(403);
          expect(response.body).not.toContain("create_terminal");
        },
      );

      test("is refused even with this computer's owner credential", async () => {
        asPeer(daemon.port, address);
        const response = await listTools(daemon.port, {
          Authorization: daemon.ownerMcpAuthorization,
        });
        expect(response.status).toBe(403);
      });

      test("is refused when it claims to be loopback in forwarding headers", async () => {
        asPeer(daemon.port, address);
        const response = await listTools(daemon.port, {
          "X-Forwarded-For": "127.0.0.1",
          Forwarded: "for=127.0.0.1",
        });
        expect(response.status).toBe(403);
      });
    },
  );

  test("still needs a credential from this computer", async () => {
    expect((await listTools(daemon.port)).status).toBe(401);
    expect((await listTools(daemon.port, { Authorization: "Bearer wrong" })).status).toBe(401);
  });

  test("still serves this computer's owner credential", async () => {
    const response = await listTools(daemon.port, { Authorization: daemon.ownerMcpAuthorization });
    expect(response.status).toBe(200);
    expect(response.body).toContain("create_terminal");
  });
});

describe("/mcp/agents on a daemon with a password", () => {
  test("refuses another device that does not know it", async () => {
    const daemon = await createTestPaseoDaemon({
      auth: { password: hashDaemonPassword("correct horse") },
    });
    try {
      asPeer(daemon.port, "192.168.1.50");
      expect((await listTools(daemon.port)).status).toBe(401);
      expect((await listTools(daemon.port, { Authorization: "Bearer wrong" })).status).toBe(401);
    } finally {
      await daemon.close();
    }
  });
});
