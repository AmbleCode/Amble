import { afterEach, expect, it, vi } from "vitest";
import { callBotsParallelReadTool } from "./index.js";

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
  url: "https://search.parallel.ai/mcp",
  headers: { Authorization: "Bearer HOST_ONLY_SECRET" },
};
afterEach(() => vi.unstubAllGlobals());
function transport(call: (message: Record<string, unknown>) => Response | Promise<Response>) {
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
it("preserves bounded structured search results beyond the legacy16k text limit and redacts host credentials", async () => {
  const fetch = transport((message) =>
    Response.json({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        content: [],
        structuredContent: {
          results: [
            {
              url: "https://example.org/source",
              excerpts: ["x".repeat(24000), "HOST_ONLY_SECRET"],
            },
          ],
        },
      },
    }),
  );
  vi.stubGlobal("fetch", fetch);
  const result = await callBotsParallelReadTool(
    config,
    "web_search",
    { objective: "Topic", search_queries: ["topic facts"] },
    () => {},
    new AbortController().signal,
  );
  expect(JSON.stringify(result)).toContain("x".repeat(24000));
  expect(JSON.stringify(result)).toContain("[redacted]");
  expect(JSON.stringify(result)).not.toContain("HOST_ONLY_SECRET");
  expect(
    fetch.mock.calls.filter(([, init]) => String(init?.body).includes('"tools/call"')),
  ).toHaveLength(1);
});
it("authorizes before parsing config and refuses alternate/local endpoint, redirects and unadvertised write tools", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(
    callBotsParallelReadTool(
      null as never,
      "web_search",
      {},
      () => {
        throw new Error("DENIED");
      },
      new AbortController().signal,
    ),
  ).rejects.toThrow("DENIED");
  for (const url of [
    "http://127.0.0.1/mcp",
    "https://search.parallel.ai/mcp?key=secret",
    "https://other.example.org/mcp",
    "https://user:pass@search.parallel.ai/mcp",
  ])
    await expect(
      callBotsParallelReadTool(
        { ...config, url },
        "web_search",
        {},
        () => {},
        new AbortController().signal,
      ),
    ).rejects.toThrow("SONG_RESEARCH_SEARCH_UNAVAILABLE");
  await expect(
    callBotsParallelReadTool(
      config,
      "write_anything" as never,
      {},
      () => {},
      new AbortController().signal,
    ),
  ).rejects.toThrow("SONG_RESEARCH_SEARCH_UNAVAILABLE");
  expect(fetch).not.toHaveBeenCalled();
});
it("checks revocation after awaited response before exposing source bytes and never retries", async () => {
  let current = true;
  let calls = 0;
  vi.stubGlobal(
    "fetch",
    transport((message) => {
      calls++;
      current = false;
      return Response.json({
        jsonrpc: "2.0",
        id: message.id,
        result: { content: [{ type: "text", text: '{"results":[]}' }] },
      });
    }),
  );
  await expect(
    callBotsParallelReadTool(
      config,
      "web_search",
      {},
      () => {
        if (!current) throw new Error("SONG_RESEARCH_CHANGED");
      },
      new AbortController().signal,
    ),
  ).rejects.toThrow("SONG_RESEARCH_CHANGED");
  expect(calls).toBe(1);
});
it("rejects oversized structured results and SSE responses with a redacted diagnostic", async () => {
  vi.stubGlobal(
    "fetch",
    transport((message) =>
      Response.json({
        jsonrpc: "2.0",
        id: message.id,
        result: { content: [], structuredContent: { text: "x".repeat(132000) } },
      }),
    ),
  );
  await expect(
    callBotsParallelReadTool(config, "web_search", {}, () => {}, new AbortController().signal),
  ).rejects.toThrow("SONG_RESEARCH_SOURCE_FAILED");
  vi.stubGlobal(
    "fetch",
    transport(
      () => new Response("never forwarded", { headers: { "Content-Type": "text/event-stream" } }),
    ),
  );
  await expect(
    callBotsParallelReadTool(config, "web_search", {}, () => {}, new AbortController().signal),
  ).rejects.toThrow("SONG_RESEARCH_SOURCE_FAILED");
});

it("rechecks async current authority after a held handshake before tools/call, without relying on a sync flag", async () => {
  let allowed = true;
  let release!: () => void;
  let started!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const initialized = new Promise<void>((resolve) => {
    started = resolve;
  });
  const fetch = transport(async () => {
    throw new Error("No tools/call expected");
  });
  const ordinary = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (url, init) => {
    if (init?.body && JSON.parse(String(init.body)).method === "initialize") {
      started();
      await held;
    }
    return ordinary(url, init);
  });
  vi.stubGlobal("fetch", fetch);
  const authorize = vi.fn(async () => {
    if (!allowed) throw new Error("SONG_RESEARCH_DENIED");
  });
  const pending = callBotsParallelReadTool(
    config,
    "web_search",
    {},
    () => {},
    new AbortController().signal,
    authorize,
  );
  await initialized;
  allowed = false;
  release();
  await expect(pending).rejects.toThrow("SONG_RESEARCH_DENIED");
  expect(fetch.mock.calls.some(([, init]) => String(init?.body).includes('"tools/call"'))).toBe(
    false,
  );
  expect(authorize.mock.calls.length).toBeGreaterThan(1);
});

it("checks cancellation after awaited admission and denies before parsing or making requests", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const controller = new AbortController();
  await expect(
    callBotsParallelReadTool(
      null as never,
      "web_search",
      {},
      () => {},
      controller.signal,
      async () => {
        controller.abort();
      },
    ),
  ).rejects.toThrow("SONG_RESEARCH_CANCELLED");
  expect(fetch).not.toHaveBeenCalled();
});
