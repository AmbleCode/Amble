import { afterEach, expect, it, vi } from "vitest";
import { registerBotsResearchToolsInScope, type BotsResearchToolPort } from "./index.js";
import { callBotsParallelReadTool } from "../../../../integrations/song-mcp/index.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";

afterEach(() => vi.unstubAllGlobals());
const input = { objective: "Public facts", search_queries: ["public topic facts"] };
const evidence = {
  results: [{ url: "https://example.org/source", title: "Source", excerpts: ["Actual evidence"] }],
};
function fixture() {
  let allowed = true;
  let actor: "agent" | "owner" = "agent";
  let currentAgent = "agent";
  let revision = 1;
  let configuration = "config-1";
  let names = ["parallel"];
  const controller = new AbortController();
  const release = vi.fn();
  const resolveAccess = vi.fn(async () => ({
    ownerId: "owner",
    actor,
    agentId: currentAgent,
    authorize: async () => allowed,
  }));
  const execute = vi.fn(async (_access: unknown, _request: { action: string }) => ({
    type: "snapshot",
    snapshot: {
      generation: 0,
      binding: {
        dotId: "dot",
        revision,
        pageBindingRevision: revision,
        policy: { research: allowed, memory: false, learning: false, skillDelivery: false },
      },
    },
  }));
  const call = vi.fn(
    async (
      _tool: "web_search" | "web_fetch",
      _args: Record<string, unknown>,
      check: () => void,
      _signal: AbortSignal,
      authorize?: () => Promise<void>,
    ) => {
      check();
      await authorize?.();
      return evidence;
    },
  );
  const search = vi.fn(() => ({ call }));
  const beginOperation = vi.fn(async () => ({
    signal: controller.signal,
    assertCurrent: async () => {
      if (controller.signal.aborted) throw new Error("SONG_RUNTIME_PAUSED");
    },
    release,
  }));
  const config = vi.fn(() => ({
    revision: configuration,
    searchServers: names.map((name) => ({ name })),
  }));
  const port = {
    knowledge: { resolveAccess, service: { execute } },
    topicSearch: {
      configuration: config,
      configurationCurrent: (expected: string) => expected === configuration,
      beginOperation,
      search,
    },
  } as unknown as BotsResearchToolPort;
  const tools = new Map<string, PaseoToolDefinition["handler"]>();
  registerBotsResearchToolsInScope({ callerAgentId: "agent" }, port, (name, _config, handler) =>
    tools.set(name, handler),
  );
  return {
    tools,
    call,
    execute,
    config,
    search,
    beginOperation,
    release,
    port,
    run: (value: unknown = input, signal?: AbortSignal) =>
      tools.get("search_bot_public_sources")!(value, { signal }),
    deny: () => {
      allowed = false;
    },
    rebind: () => {
      revision++;
    },
    reconfigure: () => {
      configuration = "config-2";
    },
    wrongActor: () => {
      actor = "owner";
    },
    wrongAgent: () => {
      currentAgent = "foreign";
    },
    servers: (value: string[]) => {
      names = value;
    },
    pause: () => {
      controller.abort();
    },
  };
}

it("keeps the old URL reader and registers topic search only for a configured canonical agent", () => {
  const f = fixture();
  expect([...f.tools.keys()]).toEqual(["search_bot_public_sources", "read_bot_public_sources"]);
  const names: string[] = [];
  registerBotsResearchToolsInScope(
    { callerAgentId: "agent" },
    { ...f.port, topicSearch: undefined },
    (name) => names.push(name),
  );
  expect(names).toEqual(["read_bot_public_sources"]);
  const register = vi.fn();
  registerBotsResearchToolsInScope({}, f.port, register);
  registerBotsResearchToolsInScope({ callerAgentId: "agent", voiceOnly: true }, f.port, register);
  expect(register).not.toHaveBeenCalled();
});

it("denies missing research permission, wrong actor and wrong target before parsing/configuration/network", async () => {
  for (const mutation of ["deny", "wrongActor", "wrongAgent"] as const) {
    const f = fixture();
    f[mutation]();
    const value = Object.defineProperty({}, "objective", {
      get: () => {
        throw new Error("Input must not be parsed");
      },
    });
    expect(await f.run(value)).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_RESEARCH_DENIED" },
    });
    expect(f.beginOperation).not.toHaveBeenCalled();
    expect(f.config).not.toHaveBeenCalled();
    expect(f.call).not.toHaveBeenCalled();
  }
});

it("bounds objectives/queries and refuses arbitrary endpoints, keys and unavailable service names", async () => {
  for (const value of [
    { ...input, objective: " " },
    { ...input, objective: "x".repeat(4001) },
    { ...input, search_queries: [] },
    { ...input, search_queries: Array(4).fill("query") },
    { ...input, search_queries: ["x".repeat(201)] },
    { ...input, endpoint: "https://unreviewed.example.org" },
    { ...input, apiKey: "UNAPPROVED" },
  ]) {
    const f = fixture();
    expect(await f.run(value)).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_RESEARCH_INVALID" },
    });
    expect(f.call).not.toHaveBeenCalled();
    expect(f.release).toHaveBeenCalledOnce();
  }
  for (const names of [[], ["parallel", "other"]]) {
    const f = fixture();
    f.servers(names);
    expect(await f.run()).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_RESEARCH_SEARCH_UNAVAILABLE" },
    });
    expect(f.search).not.toHaveBeenCalled();
  }
  const f = fixture();
  expect(await f.run({ ...input, searchServer: "https://unreviewed.example.org" })).toMatchObject({
    isError: true,
    structuredContent: { code: "SONG_RESEARCH_SEARCH_UNAVAILABLE" },
  });
});

it("returns bounded actual public evidence and extraction limits without saving or sending ambient data", async () => {
  const f = fixture();
  f.call.mockImplementation(async (tool, args, check, _signal, authorize) => {
    check();
    await authorize?.();
    expect(args).not.toHaveProperty("agentId");
    expect(args).not.toHaveProperty("memories");
    expect(args).not.toHaveProperty("transcript");
    if (tool === "web_fetch") throw new Error("SECRET_REMOTE_ERROR");
    return {
      results: [
        {
          url: "https://example.org/source#fragment",
          title: "Source",
          excerpts: ["x".repeat(9000)],
        },
        { url: "http://127.0.0.1/private", excerpts: ["PRIVATE"], title: "Private" },
      ],
    };
  });
  const result = await f.run();
  expect(result.structuredContent).toMatchObject({
    outcome: "partial",
    sources: [{ title: "Source", url: "https://example.org/source", text: "x".repeat(6000) }],
  });
  expect(JSON.stringify(result)).not.toContain("SECRET_REMOTE_ERROR");
  expect(JSON.stringify(result)).not.toContain("PRIVATE");
  expect(f.execute.mock.calls.every(([, request]) => request.action === "snapshot")).toBe(true);
  expect(
    f.execute.mock.calls.every(([access]) => (access as { actor: string }).actor === "agent"),
  ).toBe(true);
  expect(f.call.mock.calls.map(([tool]) => tool)).toEqual(["web_search", "web_fetch"]);
  expect(f.release).toHaveBeenCalledOnce();
});

it("selects only an explicitly named registered service when multiple are configured and reports missing extraction", async () => {
  const f = fixture();
  f.servers(["first", "chosen"]);
  f.call.mockImplementation(async (tool) => (tool === "web_search" ? evidence : { results: [] }));
  const result = await f.run({ ...input, searchServer: "chosen" });
  expect(f.search).toHaveBeenCalledWith("chosen", "config-1");
  expect(result.structuredContent).toMatchObject({
    outcome: "partial",
    sources: [{ url: "https://example.org/source", text: "Actual evidence" }],
    limitations: expect.arrayContaining(["Some source pages could not be extracted."]),
  });
});

it("releases a late operation lease after caller cancellation without starting a search", async () => {
  const f = fixture();
  let releaseAdmission!: () => void;
  let admitted!: () => void;
  const held = new Promise<void>((resolve) => {
    releaseAdmission = resolve;
  });
  const started = new Promise<void>((resolve) => {
    admitted = resolve;
  });
  f.beginOperation.mockImplementation(async () => {
    admitted();
    await held;
    return {
      signal: new AbortController().signal,
      assertCurrent: async () => {},
      release: f.release,
    };
  });
  const controller = new AbortController();
  const pending = f.run(input, controller.signal);
  await started;
  controller.abort();
  expect(await pending).toMatchObject({
    isError: true,
    structuredContent: { code: "SONG_RESEARCH_CANCELLED" },
  });
  releaseAdmission();
  await vi.waitFor(() => expect(f.release).toHaveBeenCalledOnce());
  expect(f.call).not.toHaveBeenCalled();
});

it("suppresses evidence after policy, exact binding, configuration, pause or caller cancellation changes", async () => {
  for (const mutation of ["deny", "rebind", "reconfigure", "pause"] as const) {
    const f = fixture();
    f.call.mockImplementation(async () => {
      f[mutation]();
      return evidence;
    });
    const result = await f.run();
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain("Actual evidence");
    expect(f.call).toHaveBeenCalledOnce();
    expect(f.release).toHaveBeenCalledOnce();
  }
  const f = fixture();
  const caller = new AbortController();
  caller.abort();
  expect(await f.run(input, caller.signal)).toMatchObject({
    isError: true,
    structuredContent: { code: "SONG_RESEARCH_CANCELLED" },
  });
  expect(f.call).not.toHaveBeenCalled();
});

it("reports no usable sources as failure and never fabricates a citation or saved capture", async () => {
  const f = fixture();
  f.call.mockResolvedValue({ results: [] });
  expect(await f.run()).toMatchObject({
    isError: true,
    structuredContent: { code: "SONG_RESEARCH_NO_SOURCES" },
  });
  expect(f.call).toHaveBeenCalledOnce();
  expect(f.execute.mock.calls.every(([, request]) => request.action === "snapshot")).toBe(true);
});

it("denies revoked current policy after a held real MCP initialize without ever sending tools/call", async () => {
  const f = fixture();
  let release!: () => void;
  let initialized!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    initialized = resolve;
  });
  const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const message = init?.body ? JSON.parse(String(init.body)) : {};
    if (message.method === "initialize") {
      initialized();
      await held;
      return Response.json({
        jsonrpc: "2.0",
        id: message.id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: { name: "Fixture", version: "1" },
        },
      });
    }
    return new Response(null, { status: 202 });
  });
  vi.stubGlobal("fetch", fetch);
  f.call.mockImplementation(
    (tool, args, check, signal, authorize) =>
      callBotsParallelReadTool(
        { type: "http", url: "https://search.parallel.ai/mcp" },
        tool,
        args,
        check,
        signal,
        authorize,
      ) as Promise<typeof evidence>,
  );
  const pending = f.run();
  await started;
  f.deny();
  release();
  expect(await pending).toMatchObject({ isError: true });
  expect(fetch.mock.calls.some(([, init]) => String(init?.body).includes('"tools/call"'))).toBe(
    false,
  );
  expect(f.release).toHaveBeenCalledOnce();
});
