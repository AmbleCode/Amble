import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "../test-utils/paseo-daemon.js";

// Compact Amble daemon-level coverage for the outside-client MCP Server.
// Paseo's full e2e needs helpers Amble does not carry; the pieces below cover
// the route contract: off by default, token gate, Origin gate and the moved
// agent bridge at /_internal/mcp/agents.
const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "mcp-server-e2e", version: "0.0.0" },
  },
};

describe("MCP Server daemon routes", () => {
  let daemon: TestPaseoDaemon;
  let owner: DaemonClient;

  beforeAll(async () => {
    daemon = await createTestPaseoDaemon();
    owner = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
    await owner.connect();
  }, 60_000);

  afterAll(async () => {
    await owner?.close().catch(() => undefined);
    await daemon?.close();
  });

  function post(path: string, headers: Record<string, string> = {}) {
    return fetch(`http://127.0.0.1:${daemon.port}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify(INITIALIZE),
    });
  }

  test("is off until enabled, then gates on token and Origin", async () => {
    expect((await post("/mcp")).status).toBe(404);

    const status = await owner.configureMcpServer({ enabled: true });
    expect(status.enabled).toBe(true);

    expect((await post("/mcp")).status).toBe(401);

    const { token } = await owner.createMcpServerToken({
      label: "e2e",
      permissions: ["daemon.read", "workspace.read"],
    });
    const ok = await post("/mcp", { authorization: `Bearer ${token}` });
    expect(ok.status).toBe(200);

    const browserOrigin = await post("/mcp", {
      authorization: `Bearer ${token}`,
      origin: "https://example.invalid",
    });
    expect(browserOrigin.status).toBe(403);

    await owner.configureMcpServer({ enabled: false });
    expect((await post("/mcp")).status).toBe(404);
  }, 60_000);

  test("keeps the agent bridge on the internal route", async () => {
    const res = await post("/_internal/mcp/agents", {
      authorization: daemon.ownerMcpAuthorization,
    });
    expect(res.status).toBe(200);
    expect((await post("/_internal/mcp/agents")).status).toBe(401);
  }, 60_000);
});
