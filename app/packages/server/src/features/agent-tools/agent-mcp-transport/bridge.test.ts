import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { expect, test } from "vitest";
import { createAgentMcpSocketConfig } from "./index.js";

test.each([false, true])(
  "bridge closes naturally after %s denial/EOF and redacts raw errors",
  async (holdResponse) => {
    const socketPath =
      process.platform === "win32"
        ? `\\\\.\\pipe\\amble-mcp-cleanup-${randomUUID()}`
        : path.join(os.tmpdir(), `amble-mcp-${randomUUID()}.sock`);
    const capability = "private-capability-do-not-log";
    let received!: (request: http.IncomingMessage) => void;
    const requestReceived = new Promise<http.IncomingMessage>((resolve) => {
      received = resolve;
    });
    const server = http.createServer((request, response) => {
      received(request);
      request.resume();
      if (!holdResponse) response.writeHead(401).end(capability);
    });
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
    const config = createAgentMcpSocketConfig({ socketPath, agentId: "exact-caller", capability });
    const child = spawn(config.command, config.args, {
      env: { ...process.env, ...config.env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    const exited = once(child, "exit");
    try {
      child.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }) + "\n",
      );
      const request = await requestReceived;
      expect(server.address()).toBe(socketPath);
      expect(request.url).toBe("/_internal/mcp/agents?callerAgentId=exact-caller");
      expect(request.headers.authorization).toBe(`Bearer ${capability}`);
      if (holdResponse) child.stdin.end();
      // No SDK close()/SIGTERM fallback: the process must retire its own IPC request.
      const [code, signal] = await exited;
      expect(signal).toBeNull();
      expect(code).toBe(holdResponse ? 0 : 1);
      expect(stderr).not.toContain(capability);
      if (!holdResponse) expect(stderr).toContain("AGENT_MCP_TRANSPORT_UNAVAILABLE");
    } finally {
      if (child.exitCode === null) child.kill();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
  5000,
);

// `agy acp` 1.5.18 probes every stdio server with the 2026-07-28 `server/discover` first.
test("bridge survives a server/discover probe and then lists the caller's tools", async () => {
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-mcp-discover-${randomUUID()}`
      : path.join(os.tmpdir(), `amble-mcp-${randomUUID()}.sock`);
  const handler = createMcpHandler(
    () => {
      const mcp = new McpServer({ name: "amble", version: "1" });
      mcp.registerTool("browser_list_tabs", { description: "probe" }, async () => ({
        content: [],
      }));
      return mcp;
    },
    { legacy: "stateless" },
  );
  const serve = toNodeHandler(handler);
  const server = http.createServer((request, response) => void serve(request, response));
  await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  const config = createAgentMcpSocketConfig({ socketPath, agentId: "caller", capability: "c" });
  const child = spawn(config.command, config.args!, {
    env: { ...process.env, ...config.env },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (message: object) =>
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const receive = async () => {
    const next = await lines.next();
    if (next.done) throw new Error("bridge closed without answering");
    return JSON.parse(next.value);
  };
  try {
    send({
      id: 1,
      method: "server/discover",
      params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } },
    });
    expect(await receive()).toMatchObject({ id: 1, error: { code: -32601 } });
    send({
      id: 2,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "antigravity-client", version: "v1.0.0" },
      },
    });
    expect(await receive()).toMatchObject({ id: 2, result: { serverInfo: { name: "amble" } } });
    send({ method: "notifications/initialized" });
    send({ id: 3, method: "tools/list", params: {} });
    expect(await receive()).toMatchObject({
      id: 3,
      result: { tools: [{ name: "browser_list_tabs" }] },
    });
  } finally {
    child.kill();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await handler.close();
  }
}, 10000);
