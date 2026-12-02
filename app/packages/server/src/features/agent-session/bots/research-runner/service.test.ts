import { expect, it, vi } from "vitest";
import type { AgentClient, AgentSession } from "../../../../server/agent/agent-sdk-types.js";
import type { SongKnowledgeSnapshot, SongResearchCapture } from "@getpaseo/protocol/song-knowledge";
import type { SongResearchRequest } from "@getpaseo/protocol/song-research";
import { BotsResearchRunner, type BotsResearchRunnerPorts } from "./index.js";
import { BotsKnowledgeService, type BotsKnowledgeState } from "../knowledge/index.js";

const target = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" };
const runId = "11111111-1111-4111-8111-111111111111";
const request: Extract<SongResearchRequest, { action: "run" }> = {
  ...target,
  action: "run",
  runId,
  stamp: {
    bindingRevision: 1,
    pageBindingRevision: 2,
    knowledgeGeneration: 0,
    configurationRevision: "config1",
  },
  provider: "claude",
  model: "research-model",
  searchServer: "Parallel",
  input: {
    topic: "Research question",
    queries: ["research question facts"],
    urls: [],
    includeMemories: false,
  },
};
function fixture() {
  const pause = new AbortController();
  let allowed = true;
  let configurationRevision = "config1";
  const snapshot: SongKnowledgeSnapshot = {
    generation: 0,
    binding: {
      agentId: target.agentId,
      dotId: target.dotId,
      revision: 1,
      pageBindingRevision: 2,
      policy: { research: true, memory: true, learning: false, skillDelivery: false },
      enrollment: { id: "enroll", enabled: false, epoch: null, sequence: null, createdAt: 0 },
    },
    latestCapture: null,
    archive: [],
    memories: [
      {
        id: "memory",
        title: "Private memory",
        text: "OPTED_IN_MEMORY",
        revision: 1,
        enabled: true,
        deleted: false,
        updatedAt: 0,
        origin: {
          agentId: "agent",
          dotId: "dot",
          bindingRevision: 1,
          pageBindingRevision: 2,
          enrollmentId: "enroll",
          createdAt: 0,
          method: "explicit-save",
        },
      },
    ],
    proposals: [],
  };
  const access = {
    ownerId: "owner",
    actor: "owner" as const,
    current: () => allowed,
    authorize: async () => allowed,
    authorizeAgent: async () => true,
  };
  const session = {
    id: "research-session",
    provider: "claude",
    subscribe: () => () => {},
    close: vi.fn(async () => undefined),
    interrupt: vi.fn(async () => undefined),
    run: vi.fn(async (_prompt: string) => ({
      sessionId: "research-session",
      finalText: JSON.stringify({
        text: JSON.stringify({ brief: "Grounded answer [1].", citations: [1], limitations: [] }),
        toolCalls: [],
      }),
      timeline: [],
    })),
  } as unknown as AgentSession;
  const client = {
    provider: "claude",
    createSession: vi.fn(async () => session),
  } as unknown as AgentClient;
  const searchCall = vi.fn(
    async (
      _name: string,
      _args: Record<string, unknown>,
      check: () => void,
      _signal: AbortSignal,
    ): Promise<unknown> => {
      check();
      return {
        results: [
          {
            url: "https://example.org/source",
            title: "Actual source",
            excerpts: ["Actual source excerpt"],
          },
        ],
      };
    },
  );
  const execute = vi.fn(
    async (
      _access: unknown,
      input: { action: string; draft?: SongResearchCapture["draft"]; requestId?: string },
    ) => {
      if (input.action === "snapshot")
        return { type: "snapshot", snapshot: structuredClone(snapshot) };
      return {
        type: "capture",
        capture: {
          id: "capture",
          requestId: input.requestId!,
          digest: "a".repeat(64),
          draft: input.draft!,
          origin: snapshot.memories[0]!.origin,
          archived: false,
          learningEligible: false,
        },
      };
    },
  );
  const used = new Set<string>();
  const ports: BotsResearchRunnerPorts = {
    serverId: "host",
    knowledge: {
      service: { execute } as never,
      resolveAccess: async (agentId) => ({
        ownerId: "owner",
        actor: "agent",
        agentId,
        authorize: async () => allowed,
      }),
    },
    agentScope: async () => ({ workspaceId: "workspace" }),
    configuration: async () => ({
      revision: configurationRevision,
      models: [{ provider: "claude", model: "research-model", label: "Separate Research Model" }],
      searchServers: [{ name: "Parallel" }],
    }),
    configurationCurrent: (revision) => revision === configurationRevision,
    beginOperation: async (_agentId, signal) => ({
      signal: AbortSignal.any([pause.signal, ...(signal ? [signal] : [])]),
      assertCurrent: async () => {
        if (pause.signal.aborted) throw new Error("SONG_RUNTIME_PAUSED");
      },
      release: vi.fn(),
    }),
    search: () => ({ call: searchCall }),
    source: (assertAuthorized) => ({
      getClient: () => client,
      getCatalog: async () => [{ provider: "claude", id: "research-model", label: "Research" }],
      getInferenceConfig: () => ({ isolation: "claude", providerOptions: {} }),
      assertAuthorized,
    }),
    reserveRun: vi.fn(async (_owner, id) => {
      if (used.has(id)) throw new Error("SONG_RESEARCH_RUN_ALREADY_USED");
      used.add(id);
    }),
  };
  return {
    service: new BotsResearchRunner(ports),
    ports,
    searchCall,
    execute,
    client,
    session,
    snapshot,
    pause,
    access,
    revoke: () => {
      allowed = false;
    },
    changeConfig: () => {
      configurationRevision = "config2";
    },
  };
}
it("runs real search/extract, then canonical independent no-tool inference, then saves actual evidence", async () => {
  const f = fixture();
  const status = await f.service.request(f.access, { ...target, action: "status" });
  expect(status.type).toBe("status");
  expect(f.searchCall).not.toHaveBeenCalled();
  expect(f.client.createSession).not.toHaveBeenCalled();
  const result = await f.service.request(f.access, request);
  expect(f.searchCall.mock.calls.map((call) => call[0])).toEqual(["web_search", "web_fetch"]);
  expect(f.client.createSession).toHaveBeenCalledWith(
    expect.objectContaining({
      model: "research-model",
      internal: true,
      remoteInference: true,
      mcpServers: {},
      toolPolicy: { preapproved: [] },
    }),
    undefined,
    { persistSession: false },
  );
  expect(f.session.run).toHaveBeenCalledOnce();
  expect(f.session.close).toHaveBeenCalledOnce();
  expect(JSON.stringify(vi.mocked(f.session.run).mock.calls)).not.toContain("OPTED_IN_MEMORY");
  expect(result).toMatchObject({
    type: "completed",
    model: "research-model",
    capture: {
      draft: {
        brief: "Grounded answer [1].",
        status: "complete",
        sources: [{ url: "https://example.org/source", excerpt: "Actual source excerpt" }],
      },
    },
  });
  await expect(f.service.request(f.access, request)).rejects.toThrow(
    "SONG_RESEARCH_RUN_ALREADY_USED",
  );
  expect(f.session.run).toHaveBeenCalledOnce();
});
it("shares enabled memory only with an explicitly selected research model, never with Parallel", async () => {
  const f = fixture();
  await f.service.request(f.access, {
    ...request,
    input: { ...request.input, includeMemories: true },
  });
  expect(JSON.stringify(vi.mocked(f.session.run).mock.calls)).toContain("OPTED_IN_MEMORY");
  expect(JSON.stringify(f.searchCall.mock.calls)).not.toContain("OPTED_IN_MEMORY");
});
it.each([
  { serverId: "other" },
  { workspaceId: "other" },
  { dotId: "other" },
  { stamp: { ...request.stamp, pageBindingRevision: 3 } },
  { model: "not-configured" },
  { searchServer: "unknown" },
])(
  "denies stale/cross-host/cross-specialist/model/service request before external work: %j",
  async (change) => {
    const f = fixture();
    await expect(f.service.request(f.access, { ...request, ...change })).rejects.toThrow();
    expect(f.searchCall).not.toHaveBeenCalled();
    expect(f.client.createSession).not.toHaveBeenCalled();
  },
);
it("admits owner before parsing and denies current research policy", async () => {
  const f = fixture();
  f.revoke();
  await expect(f.service.request(f.access, null)).rejects.toThrow("SONG_RESEARCH_DENIED");
  const g = fixture();
  g.snapshot.binding!.policy.research = false;
  await expect(g.service.request(g.access, request)).rejects.toThrow("SONG_RESEARCH_CHANGED");
  expect(g.searchCall).not.toHaveBeenCalled();
});
it.each(["pause", "binding", "configuration", "owner"] as const)(
  "stops model dispatch after search when %s changes",
  async (change) => {
    const f = fixture();
    f.searchCall.mockImplementation(async (_name, _args, check) => {
      if (change === "pause") f.pause.abort();
      if (change === "binding") {
        f.snapshot.binding!.pageBindingRevision++;
        f.service.invalidateAgent("agent");
      }
      if (change === "configuration") f.changeConfig();
      if (change === "owner") f.revoke();
      check();
      return { results: [] };
    });
    await expect(f.service.request(f.access, request)).rejects.toThrow();
    expect(f.client.createSession).not.toHaveBeenCalled();
    expect(f.execute.mock.calls.some((call) => call[1].action === "record_research")).toBe(false);
  },
);
it("rejects fabricated citation indices before saving a capture", async () => {
  const f = fixture();
  vi.mocked(f.session.run).mockResolvedValue({
    sessionId: "x",
    finalText: JSON.stringify({
      text: JSON.stringify({ brief: "Invented source [5]", citations: [5], limitations: [] }),
      toolCalls: [],
    }),
    timeline: [],
  });
  await expect(f.service.request(f.access, request)).rejects.toThrow(
    "SONG_RESEARCH_GROUNDING_INVALID",
  );
  expect(f.execute.mock.calls.some((call) => call[1].action === "record_research")).toBe(false);
});
it("cancels a held native provider catalog before session dispatch and releases its operation", async () => {
  const f = fixture();
  let enter!: () => void;
  const entered = new Promise<void>((resolve) => {
    enter = resolve;
  });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = f.ports.source;
  f.ports.source = (check) => ({
    ...original(check),
    getCatalog: async () => {
      enter();
      await held;
      return [{ provider: "claude", id: "research-model", label: "Research" }];
    },
  });
  const run = f.service.request(f.access, request);
  const assertion = expect(run).rejects.toThrow();
  await entered;
  await f.service.request(f.access, { ...target, action: "cancel", runId });
  release();
  await assertion;
  expect(f.client.createSession).not.toHaveBeenCalled();
});
it.each(["owner", "configuration", "binding", "pause"] as const)(
  "refuses late SDK allocation when %s changes during native catalog admission",
  async (change) => {
    const f = fixture();
    let enter!: () => void;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = f.ports.source;
    f.ports.source = (check) => ({
      ...original(check),
      getCatalog: async () => {
        enter();
        await held;
        return [{ provider: "claude", id: "research-model", label: "Research" }];
      },
    });
    const pending = f.service.request(f.access, request);
    const assertion = expect(pending).rejects.toThrow();
    await entered;
    if (change === "owner") f.revoke();
    if (change === "configuration") f.changeConfig();
    if (change === "binding") f.service.invalidateAgent(target.agentId);
    if (change === "pause") f.pause.abort();
    release();
    await assertion;
    expect(f.client.createSession).not.toHaveBeenCalled();
    expect(f.execute.mock.calls.some((call) => call[1].action === "record_research")).toBe(false);
  },
);
it.each(["disable", "delete"] as const)(
  "a real same-specialist memory %s from another conversation aborts held native model admission",
  async (action) => {
    const f = fixture();
    const originAgentId = "memory-origin-agent";
    let stored: BotsKnowledgeState = {
      version: 1,
      generation: 0,
      lastCleanup: null,
      bindings: [f.snapshot.binding!, { ...f.snapshot.binding!, agentId: originAgentId }],
      captures: [],
      proposals: [],
      memories: [
        {
          ...f.snapshot.memories[0]!,
          origin: { ...f.snapshot.memories[0]!.origin, agentId: originAgentId },
        },
      ],
    };
    const invalidated: string[] = [];
    const knowledge = new BotsKnowledgeService({
      persistence: {
        load: async () => structuredClone(stored),
        save: async (_owner, state) => {
          stored = structuredClone(state);
        },
      },
      resolveBinding: async (_access, agentId) => ({
        agentId,
        dotId: target.dotId,
        revision: 2,
        spaceIds: ["shared-space"],
      }),
      invalidateAgent: (agentId) => {
        invalidated.push(agentId);
        f.service.invalidateAgent(agentId);
      },
    });
    f.ports.knowledge.service = knowledge;
    let enter!: () => void;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = f.ports.source;
    f.ports.source = (check) => ({
      ...original(check),
      getCatalog: async () => {
        enter();
        await held;
        return [{ provider: "claude", id: "research-model", label: "Research" }];
      },
    });
    const pending = f.service.request(f.access, {
      ...request,
      input: { ...request.input, includeMemories: true },
    });
    const assertion = expect(pending).rejects.toThrow();
    await entered;
    const memory = stored.memories[0]!;
    if (action === "disable")
      await knowledge.execute(f.access, {
        action: "save_memory",
        agentId: originAgentId,
        memoryId: memory.id,
        expectedRevision: memory.revision,
        generation: 0,
        title: memory.title,
        text: memory.text,
        enabled: false,
      });
    else
      await knowledge.execute(f.access, {
        action: "delete_memory",
        agentId: originAgentId,
        memoryId: memory.id,
        expectedRevision: memory.revision,
      });
    release();
    await assertion;
    expect(invalidated).toEqual(expect.arrayContaining([target.agentId, originAgentId]));
    expect(f.client.createSession).not.toHaveBeenCalled();
    expect(f.session.run).not.toHaveBeenCalled();
    expect(stored.captures).toEqual([]);
  },
);
