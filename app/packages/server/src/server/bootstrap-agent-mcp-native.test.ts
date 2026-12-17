import http from "node:http";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { hashDaemonPassword } from "./auth.js";
import { createLoopbackAgentEndpoint } from "./loopback-agent-endpoint.js";
import { HttpResourceBudget } from "./http-resource-budget.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "./test-utils/paseo-daemon.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createAgentMcpAuthMiddleware } from "../features/agent-tools/agent-mcp-auth/index.js";

// Drives the real `/mcp/agents` composition: request headers decide admission alongside credentials.
const PASSWORD = "native-test-password";
const LIST_TOOLS = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });

// node:http, because fetch does not let a caller choose Host or every Sec-* header.
function post(
  port: number,
  headers: Record<string, string>,
  { query = "", body = LIST_TOOLS, path: route = "/mcp/agents" } = {},
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: "127.0.0.1",
        port,
        path: `${route}${query}`,
        method: "POST",
        agent: false,
        headers: {
          Accept: "application/json, text/event-stream",
          "Content-Type": "application/json",
          ...headers,
        },
      },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          text += chunk;
        });
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body: text }));
      },
    );
    request.on("error", reject);
    request.end(body);
  });
}

const browserShapes: Array<[string, (port: number) => Record<string, string>]> = [
  ["another site", () => ({ Origin: "https://untrusted.example", "Sec-Fetch-Site": "cross-site" })],
  [
    "a page at a .localhost name on the daemon port",
    (port) => ({ Origin: `http://page.localhost:${port}`, Host: `page.localhost:${port}` }),
  ],
  ["the daemon's own web origin", (port) => ({ Origin: `http://127.0.0.1:${port}` })],
  ["the desktop renderer origin", () => ({ Origin: "paseo://app" })],
  ["an opaque origin", () => ({ Origin: "null" })],
  ["an empty origin", () => ({ Origin: "" })],
  ["fetch metadata without an origin", () => ({ "Sec-Fetch-Site": "same-origin" })],
];

describe.each([
  ["without a daemon password", null],
  ["with a daemon password", PASSWORD],
])("/mcp/agents %s (real route)", (_name, password) => {
  let daemon: TestPaseoDaemon;
  let agentId: string;
  let cwd: string;
  const owner = (): Record<string, string> =>
    password ? { Authorization: `Bearer ${password}` } : {};
  const scoped = () => ({ Authorization: daemon.mcpAuthorization(agentId) });

  beforeAll(async () => {
    cwd = await mkdtemp(path.join(os.tmpdir(), "mcp-native-cwd-"));
    daemon = await createTestPaseoDaemon({
      agentClients: createTestAgentClients(),
      ...(password ? { auth: { password: hashDaemonPassword(password) } } : {}),
    });
    const agent = await daemon.daemon.agentManager.createAgent(
      { provider: "claude", cwd, title: "native agent", modeId: "bypassPermissions" },
      undefined,
      { workspaceId: undefined },
    );
    agentId = agent.id;
  }, 60_000);

  afterAll(async () => {
    await daemon?.close();
    if (cwd) await rm(cwd, { recursive: true, force: true });
  });

  test.each(browserShapes)("refuses %s, even with a valid credential", async (_label, shape) => {
    const response = await post(daemon.port, { ...owner(), ...shape(daemon.port) });
    expect(response).toMatchObject({ status: 403 });
    expect(response.body).toContain("OWNER_ADMISSION_DENIED");
  });

  test("refuses a tool call from a browser shape", async () => {
    const response = await post(
      daemon.port,
      { ...owner(), Origin: "https://untrusted.example" },
      {
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "list_agents", arguments: {} },
        }),
      },
    );
    expect(response).toMatchObject({ status: 403 });
    expect(response.body).not.toContain(agentId);
  });

  test("refuses before the body is parsed", async () => {
    const response = await post(
      daemon.port,
      { ...owner(), Origin: "https://untrusted.example" },
      { body: "{not json" },
    );
    expect(response.status).toBe(403);
  });

  test.each(["/mcp/agents/", "/MCP/Agents"])("refuses the route spelled %s", async (route) => {
    // With a password these spellings are not bearer-exempt, so either layer may refuse.
    const response = await post(
      daemon.port,
      { ...owner(), Origin: "https://untrusted.example" },
      { path: route },
    );
    expect(response.status).toBe(403);
  });

  test("refuses a browser shape that carries an agent's own capability", async () => {
    const response = await post(
      daemon.port,
      { ...scoped(), Origin: "https://untrusted.example" },
      { query: `?callerAgentId=${agentId}` },
    );
    expect(response.status).toBe(403);
  });

  test("serves a local client that sends no browser headers", async () => {
    const response = await post(daemon.port, owner());
    expect(response.status).toBe(200);
    expect(response.body).toContain("tools");
  });

  test("serves an agent's own scoped tool calls", async () => {
    const response = await post(daemon.port, scoped(), { query: `?callerAgentId=${agentId}` });
    expect(response.status).toBe(200);
    expect(response.body).toContain("tools");
  });

  test("serves the MCP SDK client over its ordinary fetch", async () => {
    const client = new Client({ name: "native-test", version: "1" });
    const url = new URL(`http://127.0.0.1:${daemon.port}/mcp/agents?callerAgentId=${agentId}`);
    await client.connect(
      new StreamableHTTPClientTransport(url, { requestInit: { headers: scoped() } }),
    );
    try {
      expect((await client.listTools()).tools.length).toBeGreaterThan(0);
    } finally {
      await client.close();
    }
  });
});

describe("/mcp/agents on the dedicated loopback listener", () => {
  const endpoint = createLoopbackAgentEndpoint({
    authorizeAgentMcpRequest: createAgentMcpAuthMiddleware({
      enabled: () => true,
      password: undefined,
      capabilityRoot: "native-test-root",
      agentExists: () => false,
      budget: new HttpResourceBudget(),
      onError: () => {},
    }),
    handleAgentMcpRequest: (_req, res) => {
      res.json({ dispatched: true });
    },
    handleTerminalActivityRequest: (_req, res) => {
      res.status(204).end();
    },
  });
  let port: number;

  beforeAll(async () => {
    const started = await endpoint.start({ type: "tcp", host: "192.0.2.1", port: 6767 });
    expect(started.dedicated).toBe(true);
    port = started.target.port;
  });

  afterAll(async () => {
    await endpoint.stop();
  });

  test.each(browserShapes)("refuses %s", async (label, shape) => {
    const response = await post(port, shape(port));
    expect(response.status).toBe(403);
    expect(response.body).not.toContain("dispatched");
    // That listener's own Host check refuses a non-loopback name first.
    if (!label.includes(".localhost")) expect(response.body).toContain("OWNER_ADMISSION_DENIED");
  });

  test("serves a local client that sends no browser headers", async () => {
    expect(await post(port, {})).toEqual({ status: 200, body: '{"dispatched":true}' });
  });
});
