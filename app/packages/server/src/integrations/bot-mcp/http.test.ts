import { afterEach, expect, it, vi } from "vitest";
import { callBotsHttpTool, assertBotsToolArguments } from "./index.js";

// Network admission has its own tests; these fixtures drive the stubbed global fetch.
vi.mock("../../features/safety/mcp-network-admission/index.js", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../features/safety/mcp-network-admission/index.js")
  >()),
  createMcpAdmittedFetch: () => (input: RequestInfo | URL, init?: RequestInit) =>
    globalThis.fetch(input, init),
}));
afterEach(() => vi.unstubAllGlobals());
const config = {
  type: "http" as const,
  url: "https://mcp.example.test/",
  headers: { Authorization: "Bearer HOST_SECRET" },
};
function rpcTransport(call: (message: Record<string, unknown>) => Response | Promise<Response>) {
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
          capabilities: { tools: {} },
          serverInfo: { name: "Fixture", version: "1" },
        },
      });
    if (message.method === "tools/call") return call(message);
    return new Response(null, { status: 202 });
  });
}
it("makes one tools/call POST with saved arguments and redacts known credentials", async () => {
  const calls: unknown[] = [];
  const transport = rpcTransport((message) => {
    calls.push(message.params);
    return Response.json({
      jsonrpc: "2.0",
      id: message.id,
      result: { content: [{ type: "text", text: "Result HOST_SECRET" }] },
    });
  });
  vi.stubGlobal("fetch", transport);
  const result = await callBotsHttpTool(
    config,
    "send",
    { recipient: "person" },
    () => {},
    new AbortController().signal,
  );
  expect(calls).toEqual([{ name: "send", arguments: { recipient: "person" } }]);
  expect(result).toEqual({ text: "Result [redacted]", isError: false, truncated: false });
});
it("never retries tools/call after a transport failure with uncertain external effects", async () => {
  let effects = 0;
  vi.stubGlobal(
    "fetch",
    rpcTransport(() => {
      effects++;
      throw new Error("transport failed after write");
    }),
  );
  await expect(
    callBotsHttpTool(
      config,
      "send",
      { recipient: "person" },
      () => {},
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  expect(effects).toBe(1);
});
it("does not accept embedded credentials, query tokens, SSE or caller-selected native commands", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const candidate of [
    { ...config, url: "https://user:secret@example.test/" },
    { ...config, url: "https://example.test/?token=secret" },
    { type: "stdio" as const, command: "never-run" },
    { type: "sse" as const, url: config.url },
  ]) {
    await expect(
      callBotsHttpTool(candidate, "send", {}, () => {}, new AbortController().signal),
    ).rejects.toThrow("SONG_CONNECTIONS_UNSUPPORTED");
  }
  expect(fetch).not.toHaveBeenCalled();
});
it("uses real JSON Schema validation and excludes reference/regex schemas without silently weakening them", () => {
  const schema = JSON.stringify({
    type: "object",
    properties: { count: { type: "integer", minimum: 1 } },
    required: ["count"],
    additionalProperties: false,
  });
  expect(() => assertBotsToolArguments(schema, { count: 2 })).not.toThrow();
  expect(() => assertBotsToolArguments(schema, { count: "2" })).toThrow("SONG_CONNECTIONS_INVALID");
  expect(() => assertBotsToolArguments(schema, { count: 2, unreviewed: true })).toThrow(
    "SONG_CONNECTIONS_INVALID",
  );
  expect(() =>
    assertBotsToolArguments(
      JSON.stringify({ type: "object", $ref: "https://example.test/schema" }),
      {},
    ),
  ).toThrow("SONG_CONNECTIONS_UNSUPPORTED");
  expect(() =>
    assertBotsToolArguments(
      JSON.stringify({ type: "object", properties: { text: { pattern: "(a+)+$" } } }),
      {},
    ),
  ).toThrow("SONG_CONNECTIONS_UNSUPPORTED");
});
