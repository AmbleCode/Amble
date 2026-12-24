import { createServer } from "node:http";
import { afterEach, expect, test } from "vitest";
afterEach((ctx) => { if (ctx.task.result?.state === "fail") console.error("MCPDIAG " + JSON.stringify((globalThis as any).__mcpDiag)); });
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";
import { createMcpAppsSessionHandler } from "./session.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { Session } from "../../../server/session.js";

test("real daemon → shared client → SDK → local MCP reads declared HTML with host-only credentials", async () => {
  const methods: string[] = [];
  const headers: string[] = [];
  const fixture = createServer(async (request, response) => {
    if (request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    let body = "";
    for await (const chunk of request) body += chunk;
    const message = JSON.parse(body);
    methods.push(message.method);
    headers.push(String(request.headers.authorization));
    if (message.id === undefined) {
      response.writeHead(202).end();
      return;
    }
    let result: unknown;
    if (message.method === "initialize")
      result = {
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "local MCP fixture", version: "1" },
      };
    else if (message.method === "tools/list")
      result = {
        tools: [
          {
            name: "totals",
            inputSchema: { type: "object" },
            _meta: { ui: { resourceUri: "ui://fixture/totals" } },
          },
        ],
      };
    else
      result = {
        contents: [
          {
            uri: message.params.uri,
            mimeType: "text/html;profile=mcp-app",
            text: "<button>Sort totals</button>",
            _meta: { ui: { permissions: { camera: {} } } },
          },
        ],
      };
    response
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
  });
  await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve));
  const address = fixture.address() as { port: number };
  const ctx = await createDaemonTestContext({
    pluginsEnabled: false,
    mcpEnabled: false,
    autoArchiveAfterMerge: false,
  });
  try {
    await ctx.client.setMcpRegistry({
      servers: {
        fixture: {
          type: "http",
          url: `http://127.0.0.1:${address.port}/mcp`,
          headers: { Authorization: "fixture-private-auth" },
        },
      },
    });
    expect(await ctx.client.listMcpApps("fixture")).toEqual([
      { toolName: "totals", resourceUri: "ui://fixture/totals" },
    ]);
    const document = await ctx.client.readMcpApp("fixture", "totals", "ui://fixture/totals");
    expect(document).toMatchObject({
      serverName: "fixture",
      toolName: "totals",
      resourceUri: "ui://fixture/totals",
      provenance: "tools/list → resources/read",
      html: "<button>Sort totals</button>",
    });
    expect(JSON.stringify(document)).not.toContain("fixture-private-auth");
    expect(JSON.stringify(document)).not.toContain("camera");
    expect(headers).toContain("fixture-private-auth");
    expect(methods).not.toContain("tools/call");
    await expect(
      ctx.client.readMcpApp("fixture", "wrong", "ui://fixture/totals"),
    ).rejects.toMatchObject({ requestType: "mcp.apps.read.request", code: "MCP_APPS_UNDECLARED" });
    await ctx.client.setMcpRegistry({
      servers: {
        query: { type: "http", url: `http://127.0.0.1:${address.port}/mcp?token=private-query` },
      },
    });
    await expect(ctx.client.listMcpApps("query")).rejects.toMatchObject({
      requestType: "mcp.apps.list.request",
      code: "MCP_APPS_UNSUPPORTED",
    });
    const aborted = new AbortController();
    aborted.abort();
    await expect(ctx.client.listMcpApps("fixture", aborted.signal)).rejects.toThrow(
      "MCP_APPS_DENIED",
    );
  } finally {
    await ctx.cleanup();
    fixture.closeAllConnections();
    await new Promise<void>((resolve) => fixture.close(() => resolve()));
  }
});

test("owner handler denies developer/viewer before registry and every error names its request", async () => {
  for (const allowed of [false, true]) {
    let registryReads = 0;
    const messages: SessionOutboundMessage[] = [];
    const handler = createMcpAppsSessionHandler({
      sessionId: "authenticated",
      allowed: () => allowed,
      server: () => {
        registryReads++;
        return { type: "stdio", command: "never-run" };
      },
      emit: (message) => messages.push(message),
    });
    await handler.handle({
      type: "mcp.apps.list.request",
      requestId: "read",
      operationId: "operation",
      serverName: "legacy.server with spaces",
    });
    expect(messages).toMatchObject([
      {
        type: "rpc_error",
        payload: {
          requestId: "read",
          requestType: "mcp.apps.list.request",
          code: allowed ? "MCP_APPS_UNSUPPORTED" : "MCP_APPS_DENIED",
        },
      },
    ]);
    expect(registryReads).toBe(allowed ? 1 : 0);
    handler.dispose();
  }
  const viewer = new SessionAuthorization(["daemon.read"], true);
  const developer = new SessionAuthorization(["workspace.read", "workspace.write"]);
  const request = {
    type: "mcp.apps.list.request" as const,
    requestId: "request",
    operationId: "operation",
    serverName: "fixture",
  };
  expect(viewer.allowsInbound(request)).toBe(false);
  expect(developer.allowsInbound(request)).toBe(false);
  expect(
    viewer.allowsOutbound({
      type: "mcp.apps.list.response",
      payload: { requestId: "request", declarations: [] },
    }),
  ).toBe(false);
});

test("production owner gate denies app-only and cleaned-up sessions and follows permission changes", () => {
  const authorization = new SessionAuthorization(["daemon.manage", "workspace.read"]);
  const session = Object.assign(Object.create(Session.prototype), {
    isCleanedUp: false,
    authorization,
    isRemote: false,
  }) as unknown as { allowsOwnerAdmin(): boolean; isCleanedUp: boolean };
  expect(session.allowsOwnerAdmin()).toBe(true);
  authorization.replacePermissions(["workspace.read", "workspace.write"]);
  expect(session.allowsOwnerAdmin()).toBe(false);
  authorization.replacePermissions(["daemon.manage"]);
  expect(session.allowsOwnerAdmin()).toBe(false);
  authorization.replacePermissions(["daemon.manage", "workspace.read"]);
  expect(session.allowsOwnerAdmin()).toBe(true);
  session.isCleanedUp = true;
  expect(session.allowsOwnerAdmin()).toBe(false);
});
