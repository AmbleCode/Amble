import { createServer, type Server } from "node:http";
import { afterEach, expect, test, vi } from "vitest";
import { createMcpAppsService } from "./service.js";

const scope = { kind: "project" as const, sessionId: "owner", projectId: "approved" };
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});
async function fixture(
  options: {
    html?: string;
    uri?: string;
    afterRead?: () => void;
    tools?: number;
    secret?: string;
    beforeTools?: () => Promise<void>;
    search?: string;
  } = {},
) {
  const methods: string[] = [];
  const headers: string[] = [];
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    let raw = "";
    for await (const part of req) raw += part;
    const message = JSON.parse(raw);
    methods.push(message.method);
    headers.push(String(req.headers.authorization));
    if (message.id === undefined) {
      res.writeHead(202).end();
      return;
    }
    let result: unknown;
    if (message.method === "initialize")
      result = {
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "local fixture", version: "1" },
      };
    if (message.method === "tools/list") {
      await options.beforeTools?.();
      result = {
        tools: Array.from({ length: options.tools ?? 1 }, (_, i) => ({
          name: `table${i}`,
          inputSchema: { type: "object" },
          _meta: { ui: { resourceUri: "ui://fixture/table" } },
        })),
      };
    }
    if (message.method === "resources/read") {
      options.afterRead?.();
      result = {
        contents: [
          {
            uri: options.uri ?? message.params.uri,
            mimeType: "text/html;profile=mcp-app",
            text: options.html ?? "<button>Sort table</button>",
          },
        ],
      };
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  let allowed = true;
  let revision = "1";
  const service = createMcpAppsService({
    authorize: (input) => allowed && input.projectId === "approved" && input.sessionId === "owner",
    resolveServer: () => ({
      type: "http",
      url: `http://127.0.0.1:${address.port}/mcp${options.search ?? ""}`,
      headers: { authorization: options.secret ?? "fixture-secret" },
      revision,
    }),
  });
  return {
    service,
    methods,
    headers,
    revoke: () => {
      allowed = false;
    },
    edit: () => {
      revision = "2";
    },
  };
}
test("real local HTTP MCP declaration/read preserves provenance and never calls tools", async () => {
  const f = await fixture();
  expect(await f.service.list(scope, "fixture")).toEqual([
    { toolName: "table0", resourceUri: "ui://fixture/table" },
  ]);
  const document = await f.service.read(scope, "fixture", "table0", "ui://fixture/table");
  expect(document.provenance).toBe("tools/list → resources/read");
  expect(JSON.stringify(document)).not.toContain("fixture-secret");
  expect(f.headers).toContain("fixture-secret");
  expect(f.methods).not.toContain("tools/call");
  f.service.dispose();
});
test("denies viewer and other project before reading registry or network", async () => {
  const f = await fixture();
  await expect(f.service.list({ ...scope, sessionId: "viewer" }, "fixture")).rejects.toMatchObject({
    code: "MCP_APPS_DENIED",
  });
  await expect(f.service.list({ ...scope, projectId: "other" }, "fixture")).rejects.toMatchObject({
    code: "MCP_APPS_DENIED",
  });
  expect(f.methods).toEqual([]);
});
test("rejects arbitrary HTML URL and tool/resource mismatch before resources/read", async () => {
  const f = await fixture();
  await expect(
    f.service.read(scope, "fixture", "table0", "https://evil.invalid"),
  ).rejects.toMatchObject({ code: "MCP_APPS_UNDECLARED" });
  await expect(
    f.service.read(scope, "fixture", "other", "ui://fixture/table"),
  ).rejects.toMatchObject({ code: "MCP_APPS_UNDECLARED" });
  expect(f.methods).not.toContain("resources/read");
});
test("rejects malicious response URI and oversized HTML", async () => {
  const mismatch = await fixture({ uri: "ui://evil/other" });
  await expect(
    mismatch.service.read(scope, "fixture", "table0", "ui://fixture/table"),
  ).rejects.toMatchObject({ code: "MCP_APPS_RESOURCE" });
  const large = await fixture({ html: "x".repeat(270 * 1024) });
  await expect(
    large.service.read(scope, "fixture", "table0", "ui://fixture/table"),
  ).rejects.toMatchObject({ code: "MCP_APPS_LIMIT" });
  const wire = await fixture({ html: "x".repeat(600 * 1024) });
  await expect(
    wire.service.read(scope, "fixture", "table0", "ui://fixture/table"),
  ).rejects.toMatchObject({ code: "MCP_APPS_LIMIT" });
});
test("bounds tool list", async () => {
  const f = await fixture({ tools: 129 });
  await expect(f.service.list(scope, "fixture")).rejects.toMatchObject({ code: "MCP_APPS_LIMIT" });
});
test("rejects server reflection of host authorization in outgoing HTML", async () => {
  const f = await fixture({ html: "<p>fixture-secret</p>" });
  await expect(
    f.service.read(scope, "fixture", "table0", "ui://fixture/table"),
  ).rejects.toMatchObject({ code: "MCP_APPS_RESOURCE" });
});
test.each(["revoke", "edit", "dispose"] as const)(
  "%s during asynchronous resource read denies outgoing HTML",
  async (change) => {
    let f: Awaited<ReturnType<typeof fixture>>;
    f = await fixture({
      afterRead: () => (change === "dispose" ? f.service.dispose() : f[change]()),
    });
    await expect(
      f.service.read(scope, "fixture", "table0", "ui://fixture/table"),
    ).rejects.toMatchObject({ code: "MCP_APPS_DENIED" });
  },
);
test("stdio has truthful unsupported fallback and never starts a process", async () => {
  const service = createMcpAppsService({
    authorize: () => true,
    resolveServer: () => ({ type: "stdio", revision: "1" }),
  });
  await expect(service.list(scope, "local")).rejects.toMatchObject({
    code: "MCP_APPS_UNSUPPORTED",
  });
});
test("bounds simultaneous reads and disposes pending transports", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const f = await fixture({ beforeTools: () => gate });
  const pending = Array.from({ length: 4 }, () =>
    f.service.list(scope, "fixture").catch((error) => error.code),
  );
  await expect(f.service.list(scope, "fixture")).rejects.toMatchObject({ code: "MCP_APPS_LIMIT" });
  f.service.dispose();
  release();
  expect(await Promise.all(pending)).toEqual(Array(4).fill("MCP_APPS_DENIED"));
});
test("overall deadline aborts a stalled network request", async () => {
  const f = await fixture();
  vi.useFakeTimers();
  try {
    const request = f.service.list(scope, "fixture").catch((error) => error.code);
    await vi.advanceTimersByTimeAsync(10_001);
    expect(await request).toBe("MCP_APPS_LIMIT");
  } finally {
    vi.useRealTimers();
    f.service.dispose();
  }
});
test("credential-bearing query is rejected before network and legacy exact server names are preserved", async () => {
  const query = await fixture({ search: "?token=secret" });
  await expect(query.service.list(scope, "fixture")).rejects.toMatchObject({
    code: "MCP_APPS_UNSUPPORTED",
  });
  expect(query.methods).toEqual([]);
  const legacy = await fixture();
  expect(await legacy.service.list(scope, "legacy.server with spaces")).toHaveLength(1);
});
test("cancellation denies pending outgoing resources", async () => {
  const controller = new AbortController();
  const f = await fixture({ afterRead: () => controller.abort() });
  await expect(
    f.service.read(scope, "fixture", "table0", "ui://fixture/table", controller.signal),
  ).rejects.toMatchObject({ code: "MCP_APPS_DENIED" });
});
