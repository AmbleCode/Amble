import { afterEach, expect, it, vi } from "vitest";
import {
  callBotsHttpTool,
  discoverBotsHttpSources,
  readBotsHttpResource,
  botsMcpCapabilities,
} from "./index.js";
import { withBotsHttpClient } from "./sources.js";

// Network admission has its own tests; these fixtures drive the stubbed global fetch.
vi.mock("../../features/safety/mcp-network-admission/index.js", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../features/safety/mcp-network-admission/index.js")
  >()),
  createMcpAdmittedFetch: () => (input: RequestInfo | URL, init?: RequestInit) =>
    globalThis.fetch(input, init),
}));
const config = {
  type: "http" as const,
  url: "https://registered.test/mcp",
  headers: { Authorization: "Bearer PRIVATE" },
};
afterEach(() => vi.unstubAllGlobals());
function server(
  capabilities: Record<string, unknown>,
  response: (message: { id: number; method: string; params?: unknown }) => unknown,
) {
  return vi.fn(async (_input: unknown, init?: RequestInit) => {
    expect(init?.redirect).toBe("error");
    if (!init?.body) return new Response(null, { status: 405 });
    const message = JSON.parse(String(init.body));
    if (message.method === "initialize")
      return Response.json({
        jsonrpc: "2.0",
        id: message.id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities,
          serverInfo: { name: "fixture", version: "1" },
        },
      });
    if (message.id === undefined) return new Response(null, { status: 202 });
    return Response.json({ jsonrpc: "2.0", id: message.id, result: response(message) });
  });
}
it("returns bounded structured-only results and never follows returned links", async () => {
  const fetch = server({ tools: {} }, () => ({
    content: [],
    structuredContent: { inbox: ["PRIVATE"], url: "https://do-not-fetch.test/" },
  }));
  vi.stubGlobal("fetch", fetch);
  const result = await callBotsHttpTool(config, "read", {}, () => {}, new AbortController().signal);
  expect(JSON.parse(result.text)).toEqual({
    inbox: ["[redacted]"],
    url: "https://do-not-fetch.test/",
  });
  expect(result).toMatchObject({ truncated: false, contentKinds: ["structured"] });
  expect(result.incomplete).not.toBe(true);
  expect(fetch.mock.calls.every(([input]) => String(input) === config.url)).toBe(true);
});
it("marks empty, non-text and truncated results incomplete rather than unchanged", async () => {
  for (const content of [
    [],
    [{ type: "image", data: "YQ==", mimeType: "image/png" }],
    [{ type: "text", text: "x".repeat(16001) }],
  ]) {
    vi.stubGlobal(
      "fetch",
      server({ tools: {} }, () => ({ content })),
    );
    const result = await callBotsHttpTool(
      config,
      "read",
      {},
      () => {},
      new AbortController().signal,
    );
    expect(result.incomplete).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(16000);
  }
});
it("discovers resource-only MCP and reads exact URIs without a tools/list call", async () => {
  const methods: string[] = [];
  const fetch = server({ resources: {} }, (message) => {
    methods.push(message.method);
    if (message.method === "resources/list")
      return { resources: [{ uri: "device://status", name: "Status" }] };
    expect(message.params).toEqual({ uri: "device://status" });
    return {
      contents: [{ uri: "device://status", text: "ready PRIVATE", mimeType: "text/plain" }],
    };
  });
  vi.stubGlobal("fetch", fetch);
  expect(
    await discoverBotsHttpSources(config, () => {}, new AbortController().signal),
  ).toMatchObject({ tools: [], resources: [{ uri: "device://status" }], partial: false });
  expect(
    await readBotsHttpResource(config, "device://status", () => {}, new AbortController().signal),
  ).toMatchObject({ text: "ready [redacted]", truncated: false });
  expect(methods).toEqual(["resources/list", "resources/read"]);
});
it.each([
  { label: "empty-array", extraTools: [] },
  { label: "non-array", extraTools: { ignored: true } },
])("keeps resource-only discovery with a legal $label tools catchall", async ({ extraTools }) => {
  const methods: string[] = [];
  const fetch = server({ resources: {} }, (message) => {
    methods.push(message.method);
    expect(message.method).toBe("resources/list");
    return {
      resources: [{ uri: "device://status", name: "Status" }],
      tools: extraTools,
    };
  });
  vi.stubGlobal("fetch", fetch);
  expect(await discoverBotsHttpSources(config, () => {}, new AbortController().signal)).toEqual({
    tools: [],
    resources: [{ uri: "device://status", name: "Status" }],
    partial: false,
  });
  expect(methods).toEqual(["resources/list"]);
});

it("denies changed authority after initialize before tools/call and never retries expired credentials", async () => {
  let current = true;
  let calls = 0;
  const fetch = server({ tools: {} }, () => {
    calls++;
    return { content: [] };
  });
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const response = await fetch(input, init);
    if (String(init?.body).includes('"method":"initialize"')) current = false;
    return response;
  });
  await expect(
    callBotsHttpTool(
      config,
      "read",
      {},
      () => {},
      new AbortController().signal,
      async () => {
        if (!current) throw new Error("REVOKED");
      },
    ),
  ).rejects.toThrow();
  expect(calls).toBe(0);
  let attempts = 0;
  vi.stubGlobal("fetch", async () => {
    attempts++;
    return new Response(null, { status: 401 });
  });
  await expect(
    callBotsHttpTool(config, "read", {}, () => {}, new AbortController().signal),
  ).rejects.toThrow("SONG_CONNECTIONS_AUTHENTICATION");
  expect(attempts).toBe(1);
});
it("marks bounded partial resource catalogs and rejects URI expansion in resource results", async () => {
  vi.stubGlobal(
    "fetch",
    server({ resources: {} }, (message) =>
      message.method === "resources/list"
        ? { resources: [{ uri: "device://status", name: "Status" }], nextCursor: "same" }
        : { contents: [{ uri: "device://foreign", text: "other account" }] },
    ),
  );
  expect(
    (await discoverBotsHttpSources(config, () => {}, new AbortController().signal)).partial,
  ).toBe(true);
  await expect(
    readBotsHttpResource(config, "device://status", () => {}, new AbortController().signal),
  ).rejects.toThrow("SONG_CONNECTIONS_DENIED");
});
it("publishes an honest transport/auth matrix and starts no native commands", () => {
  expect(botsMcpCapabilities(config)).toMatchObject({
    status: "supported",
    auth: "registered-headers",
    resources: true,
    structuredContent: true,
    oauth: false,
    subscriptions: false,
  });
  for (const unsupported of [
    { type: "stdio" as const, command: "never-start" },
    { type: "sse" as const, url: config.url },
    { ...config, url: config.url + "?token=x" },
  ])
    expect(botsMcpCapabilities(unsupported)).toMatchObject({
      status: "unsupported",
      resources: false,
      code: "SONG_CONNECTIONS_UNSUPPORTED",
    });
});

it.each(["tools/call", "resources/read"] as const)(
  "fences %s at actual raw fetch after the authorizer continuation loses current proof",
  async (method) => {
    const effect = vi.fn();
    vi.stubGlobal(
      "fetch",
      server({ tools: {}, resources: {} }, () => {
        effect();
        return method === "tools/call" ? { content: [] } : { contents: [] };
      }),
    );
    let armed = false;
    let revoked = false;
    await expect(
      withBotsHttpClient(
        config,
        () => {},
        new AbortController().signal,
        [method],
        async (client) => {
          armed = true;
          return method === "tools/call"
            ? client.callTool({ name: "read", arguments: {} })
            : client.readResource({ uri: "device://status" });
        },
        async () => () => {
          if (revoked) throw new Error("SOURCE_FENCE_REVOKED");
          if (armed) {
            armed = false;
            // current() has checked this new proof; revoke before its awaiting fetch resumes.
            queueMicrotask(() => {
              revoked = true;
            });
          }
        },
      ),
    ).rejects.toThrow();
    expect(effect).not.toHaveBeenCalled();
  },
);

it("uses fresh request proofs despite a retired shared check and permits exactly one effect", async () => {
  let effects = 0;
  const fetch = server({ tools: {} }, (message) => {
    if (message.method === "tools/list") return { tools: [] };
    effects++;
    return { content: [{ type: "text", text: "one current read" }] };
  });
  vi.stubGlobal("fetch", fetch);
  const proof = vi.fn();
  const result = await withBotsHttpClient(
    config,
    () => {
      throw new Error("RETIRED_SHARED_PROOF");
    },
    new AbortController().signal,
    ["tools/list", "tools/call"],
    async (client) => {
      const [, read] = await Promise.all([
        client.listTools(),
        client.callTool({ name: "read", arguments: {} }),
      ]);
      return read;
    },
    async () => proof,
  );
  expect(result).toMatchObject({ content: [{ type: "text", text: "one current read" }] });
  expect(proof).toHaveBeenCalled();
  expect(effects).toBe(1);
});
