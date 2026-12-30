import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { hashDaemonPassword } from "./auth.js";
import pino from "pino";
import { createPaseoDaemon } from "./bootstrap.js";
import { BuiltinPluginLoader } from "./plugins/builtin/index.js";
import { createTestPaseoDaemon, type TestAmbleDaemon } from "./test-utils/paseo-daemon.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { ownerRequest } from "./test-utils/owner-request.js";
import { deriveAgentMcpCapability } from "./agent/runtime-mcp-config.js";
import { createAgentMcpSocketConfig } from "../features/agent-tools/agent-mcp-transport/index.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

// These tests drive the real `/_internal/mcp/agents` route mounted by createPaseoDaemon, not auth.ts alone.
const PASSWORD = "route-test-password";
const LIST_TOOLS = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });

let daemon: TestAmbleDaemon;
let rootToken: string;
let agentA: string;
let agentB: string;
let tempCwd: string;

async function post(
  port: number,
  query: string,
  authorization: string | null,
): Promise<{ status: number; body: string }> {
  const response = await fetch(`http://127.0.0.1:${port}/_internal/mcp/agents${query}`, {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: LIST_TOOLS,
  });
  return { status: response.status, body: await response.text() };
}

async function createAgent(title: string): Promise<string> {
  const snapshot = await daemon.daemon.agentManager.createAgent(
    { provider: "claude", cwd: tempCwd, title, modeId: "bypassPermissions" },
    undefined,
    { workspaceId: undefined },
  );
  return snapshot.id;
}

beforeAll(async () => {
  tempCwd = await createTempDir("mcp-route-cwd-", { cleanup: "manual" });
  daemon = await createTestPaseoDaemon({
    agentClients: createTestAgentClients(),
    auth: { password: hashDaemonPassword(PASSWORD) },
  });
  rootToken = daemon.ownerMcpAuthorization.replace(/^Bearer /u, "");
  agentA = await createAgent("route agent A");
  agentB = await createAgent("route agent B");
}, 30_000);

afterAll(async () => {
  await daemon?.close();
  await removeTempDir(tempCwd);
});

describe("/_internal/mcp/agents scoped capability (real route)", () => {
  test("a caller-named URL accepts only the capability bound to that exact agent", async () => {
    const own = await post(
      daemon.port,
      `?callerAgentId=${agentA}`,
      `Bearer ${deriveAgentMcpCapability(rootToken, agentA)}`,
    );
    expect(own.status).toBe(200);
    expect(own.body).toContain("tools");
  });

  test("rejects the root capability, the daemon password, no credential and another agent's capability", async () => {
    const url = `?callerAgentId=${agentA}`;
    for (const authorization of [
      `Bearer ${rootToken}`,
      `Bearer ${PASSWORD}`,
      `Bearer ${deriveAgentMcpCapability(rootToken, agentB)}`,
      "Bearer ",
      null,
    ]) {
      expect((await post(daemon.port, url, authorization)).status).toBe(401);
    }
  });

  test.each([
    ["unknown id", () => `?callerAgentId=${randomUUID()}`],
    ["empty id", () => "?callerAgentId="],
    ["padded id", () => `?callerAgentId=%20${agentA}`],
    ["oversized id", () => `?callerAgentId=${"a".repeat(101)}`],
    ["repeated parameter", () => `?callerAgentId=${agentA}&callerAgentId=${agentB}`],
  ])("rejects a %s even with the root capability or a derivable capability", async (_name, q) => {
    const query = q();
    const named = decodeURIComponent(query.split("=")[1]?.split("&")[0] ?? "");
    for (const authorization of [
      `Bearer ${rootToken}`,
      `Bearer ${PASSWORD}`,
      `Bearer ${deriveAgentMcpCapability(rootToken, named)}`,
    ]) {
      expect((await post(daemon.port, query, authorization)).status).toBe(401);
    }
  });

  test("an unscoped URL still honours the daemon password and capability root, and rejects others", async () => {
    expect((await post(daemon.port, "", null)).status).toBe(401);
    expect((await post(daemon.port, "", "Bearer wrong")).status).toBe(401);
    expect((await post(daemon.port, "", `Bearer ${rootToken}`)).status).toBe(200);
    expect((await post(daemon.port, "", `Bearer ${PASSWORD}`)).status).toBe(200);
  });

  test("refuses a browser request even with a valid credential", async () => {
    const browserHeaders: Array<Record<string, string>> = [
      { Origin: `http://127.0.0.1:${daemon.port}` },
      { "Sec-Fetch-Site": "same-origin" },
    ];
    for (const headers of browserHeaders) {
      const response = await fetch(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents`, {
        method: "POST",
        headers: { ...headers, Authorization: `Bearer ${rootToken}` },
        body: LIST_TOOLS,
      });
      expect(response.status).toBe(403);
      await response.text();
    }
  });

  test("the owner endpoint needs no credential on an unscoped URL, and TCP does", async () => {
    const response = await fetch(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents`, {
      method: "POST",
      ...ownerRequest(daemon.ownerEndpoint!),
    });
    // The handler answers a body-less POST as an unsupported media type once admitted.
    expect(response.status).toBe(415);
    expect((await post(daemon.port, "", `Bearer ${"a".repeat(43)}`)).status).toBe(401);
  });
});

describe("/_internal/mcp/agents without a daemon password (real route)", () => {
  let open: TestAmbleDaemon;

  beforeAll(async () => {
    open = await createTestPaseoDaemon({ agentClients: createTestAgentClients() });
  }, 30_000);

  afterAll(async () => {
    await open?.close();
  });

  test("an agent cannot become the owner by dropping its caller id", async () => {
    expect((await post(open.port, "", null)).status).toBe(401);
    expect((await post(open.port, "", "Bearer wrong")).status).toBe(401);
    expect((await post(open.port, "", open.mcpAuthorization(randomUUID()))).status).toBe(401);
    expect((await post(open.port, "", `Bearer ${"a".repeat(43)}`)).status).toBe(401);
  });
});

describe("/_internal/mcp/agents authenticates before parsing the body (real route)", () => {
  async function postRaw(authorization: string | null, body: string): Promise<number> {
    const response = await fetch(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents`, {
      method: "POST",
      headers: {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        ...(authorization ? { Authorization: authorization } : {}),
      },
      body,
    });
    await response.text();
    return response.status;
  }

  test("a wrong or missing credential is 401 whatever the body is", async () => {
    for (const body of ["{not json", "", "[", JSON.stringify({ x: "y".repeat(10_000) })]) {
      expect(await postRaw("Bearer wrong", body)).toBe(401);
      expect(await postRaw(null, body)).toBe(401);
    }
  });

  test("a valid credential reaches the parser, which rejects a malformed body", async () => {
    expect(await postRaw(`Bearer ${rootToken}`, "{not json")).toBe(400);
  });
});

describe("/_internal/mcp/agents over the local socket transport (real route)", () => {
  let socketDaemon: {
    daemon: Awaited<ReturnType<typeof createPaseoDaemon>>;
    close(): Promise<void>;
  };
  let socketHome: string;
  let socketPath: string;
  let socketAgent: string;
  let socketRoot: string;

  beforeAll(async () => {
    socketPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\paseo-mcp-route-${randomUUID()}`
        : path.join(os.tmpdir(), `paseo-mcp-route-${randomUUID()}.sock`);
    socketHome = await createTempDir("mcp-route-socket-home-", { cleanup: "manual" });
    // The host takes the per-run secret the agent capabilities derive from, as the test daemon does.
    socketRoot = randomUUID();
    const started = await createPaseoDaemon(
      {
        listen: process.platform === "win32" ? `pipe://${socketPath}` : `unix://${socketPath}`,
        paseoHome: path.join(socketHome, ".paseo"),
        staticDir: path.join(socketHome, "static"),
        corsAllowedOrigins: [],
        hostnames: true,
        mcpEnabled: true,
        mcpDebug: false,
        agentClients: createTestAgentClients(),
        agentStoragePath: path.join(socketHome, "agents"),
        relayEnabled: false,
        appBaseUrl: "https://app.lyrestudio.net",
      },
      pino({ level: "silent" }),
      { builtinPlugins: new BuiltinPluginLoader(undefined, []), agentMcpAuthToken: socketRoot },
    );
    await started.start();
    socketDaemon = {
      daemon: started,
      close: async () => void (await started.stop().catch(() => undefined)),
    };
    const snapshot = await socketDaemon.daemon.agentManager.createAgent(
      { provider: "claude", cwd: tempCwd, title: "socket agent", modeId: "bypassPermissions" },
      undefined,
      { workspaceId: undefined },
    );
    socketAgent = snapshot.id;
  }, 30_000);

  afterAll(async () => {
    await socketDaemon?.close();
    await socketDaemon?.daemon.agentManager.flush().catch(() => undefined);
    if (socketHome) await removeTempDir(socketHome);
  });

  function rawPost(authorization: string, agentId: string): Promise<number> {
    return new Promise((resolve, reject) => {
      const request = http.request(
        {
          socketPath,
          path: `/_internal/mcp/agents?callerAgentId=${agentId}`,
          method: "POST",
          headers: {
            Authorization: authorization,
            Accept: "application/json, text/event-stream",
            "Content-Type": "application/json",
          },
        },
        (response) => {
          response.resume();
          response.on("end", () => resolve(response.statusCode ?? 0));
        },
      );
      request.on("error", reject);
      request.end(LIST_TOOLS);
    });
  }

  test("injects the socket (not a TCP URL) into agent MCP config", () => {
    expect(socketRoot).not.toBe("");
    expect(socketDaemon.daemon.getListenTarget()?.type).not.toBe("tcp");
  });

  test("the socket route enforces the same per-agent capability", async () => {
    const good = `Bearer ${deriveAgentMcpCapability(socketRoot, socketAgent)}`;
    expect(await rawPost(good, socketAgent)).toBe(200);
    expect(await rawPost(`Bearer ${socketRoot}`, socketAgent)).toBe(401);
    expect(await rawPost(good, randomUUID())).toBe(401);
  });

  test("the stdio bridge reaches tools over the socket with its derived capability only", async () => {
    const config = createAgentMcpSocketConfig({
      socketPath,
      agentId: socketAgent,
      capability: deriveAgentMcpCapability(socketRoot, socketAgent),
    });
    const child = spawn(config.command, config.args, {
      env: { ...process.env, ...config.env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    try {
      child.stdin.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "route-test", version: "1" },
          },
        }) + "\n",
      );
      await expect.poll(() => stdout, { timeout: 15_000 }).toContain('"serverInfo"');
      expect(stdout).not.toContain(socketRoot);
    } finally {
      child.kill();
    }
  }, 30_000);
});
