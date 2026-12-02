import { expect, test, vi } from "vitest";
import type { SongConnectionTarget } from "@getpaseo/protocol/song-connections";
import { BotsPagesService, registerBotsPageToolsInScope } from "../pages/index.js";
import {
  BotsKnowledgeService,
  registerBotsKnowledgeToolsInScope,
} from "../knowledge/index.js";
import {
  BotsConnectionsService,
  registerBotsConnectionToolsInScope,
} from "../connections/index.js";
import type { BotsSlackToolContext, BotsWorkflowsService } from "../workflows/index.js";
import { createBotsSlackToolsHost } from "./index.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";

function heldAccess() {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    release,
    resolve: async () => {
      await held;
      return { ...owner, actor: "agent" as const, agentId: "agent", callerId: "agent" };
    },
  };
}
function toolCollector() {
  const tools = new Map<string, PaseoToolDefinition["handler"]>();
  return {
    tools,
    register: (name: string, _config: unknown, handler: PaseoToolDefinition["handler"]) => {
      tools.set(name, handler);
    },
  };
}

const owner = {
  ownerId: "owner",
  actor: "owner" as const,
  callerId: "owner-client",
  authorize: async () => true,
  authorizeAgent: async () => true,
};
async function fixture() {
  let host: ReturnType<typeof createBotsSlackToolsHost> | undefined;
  let pageDisk: unknown = null,
    knowledgeDisk: unknown = null,
    connectionsDisk: unknown = null;
  const reservations = new Map<string, SongConnectionTarget>();
  const pages = new BotsPagesService({
    agentCeiling: async (id) => (await host?.pagesCeiling(id)) ?? null,
    persistence: {
      load: async () => structuredClone(pageDisk),
      save: async (_owner, state) => {
        pageDisk = structuredClone(state);
      },
    },
  });
  await pages.execute(owner, {
    action: "link_space",
    spaceId: "space",
    name: "Approved",
    description: "",
  });
  await pages.execute(owner, {
    action: "link_space",
    spaceId: "extra",
    name: "Other",
    description: "",
  });
  const binding = async (agentId: string) => {
    const result = await pages.execute(owner, { action: "list_bindings" });
    return result.type === "bindings"
      ? (result.bindings.find((row) => row.agentId === agentId) ?? null)
      : null;
  };
  const knowledge = new BotsKnowledgeService({
    agentCeiling: async (id) => (await host?.knowledgeCeiling(id)) ?? null,
    persistence: {
      load: async () => structuredClone(knowledgeDisk),
      save: async (_owner, state) => {
        knowledgeDisk = structuredClone(state);
      },
    },
    resolveBinding: async (_access, id) => binding(id),
    readThreadStamp: async () => ({ epoch: "epoch", sequence: 0 }),
  });
  let privateCurrent = true,
    nativeCurrent = true;
  const connections = new BotsConnectionsService({
    agentCeiling: async (id) => (await host?.connectionsCeiling(id)) ?? null,
    persistence: {
      load: async () => structuredClone(connectionsDisk),
      save: async (_owner, state) => {
        connectionsDisk = structuredClone(state);
      },
      loadReservation: async (_owner, id) => reservations.get(id) ?? null,
      reserve: async (_owner, target) => {
        reservations.set(target.agentId, structuredClone(target));
      },
    },
    registrySnapshot: () => ({ revision: "registry", servers: {} }),
    authorizeAgent: async () => privateCurrent,
    getBinding: async (_owner, id) => {
      const page = await binding(id);
      return page ? { ...page, workspaceId: "workspace" } : null;
    },
    nativeMcpSuppressed: async () => nativeCurrent,
    cancelAgentRun: async () => {},
  });
  const context: BotsSlackToolContext = {
    prepared: true,
    target: {
      agentId: "agent",
      dotId: "dot",
      workspaceId: "workspace",
      principalId: "slack:private",
      connectionId: "connection",
      channelId: "CHAN",
      revision: 1,
      creationId: "a".repeat(64),
    },
    binding: {
      connectionId: "connection",
      channelId: "CHAN",
      ownerId: "owner",
      specialist: { dotId: "dot", name: "Writer", instructions: "Concise" },
      revision: 1,
      enabled: true,
      updatedAt: 1,
    },
    grant: {
      model: "claude-sonnet-4-6",
      spaceIds: ["space"],
      defaultSpaceId: "space",
      pageMode: "read",
      policy: { research: true, memory: false, learning: false, skillDelivery: false },
      connectedApps: false,
    },
  };
  let current: BotsSlackToolContext | null = context;
  const workflows = {
    getToolTarget: vi.fn(async (id: string) => {
      if (id === "retired") throw new Error("SONG_SLACK_TOOLS_RETIRED");
      return current;
    }),
  } as unknown as BotsWorkflowsService;
  const runtime = {
    enrollAgent: vi.fn(async () => ({})),
    assertAgentAllowed: vi.fn(async () => {}),
  };
  host = createBotsSlackToolsHost({
    pages,
    knowledge,
    connections,
    runtime: runtime as never,
    workflows,
    models: async () => [{ id: "claude-sonnet-4-6", label: "Sonnet" }],
    workspaceCurrent: async () => privateCurrent,
    nativeProfileVerified: async () => nativeCurrent,
    invalidateAgent: vi.fn(),
    readAgent: async (id) => ({
      id,
      workspaceId: "workspace",
      principalId: "slack:private",
      provider: "claude",
      model: context.grant.model,
      connectionId: "connection",
      mode: "chat",
      active: privateCurrent,
    }),
  });
  return {
    pages,
    knowledge,
    connections,
    host,
    context,
    runtime,
    binding,
    privateCurrent(value: boolean) {
      privateCurrent = value;
    },
    nativeCurrent(value: boolean) {
      nativeCurrent = value;
    },
    current(value: BotsSlackToolContext | null) {
      current = value;
    },
  };
}

test("real page/knowledge/connections owners admit the private launch without owner promotion, and dispatch rechecks frozen grants", async () => {
  const f = await fixture();
  const signal = new AbortController().signal;
  try {
    await f.host.workflowPorts.prepare(f.context, signal);
    expect(await f.binding("agent")).toBeNull();
    await f.host.workflowPorts.admit(f.context, signal);
    expect(f.runtime.enrollAgent).toHaveBeenCalledOnce();
    await expect(f.host.assertTool("agent", "read_space_page", {})).resolves.toBeUndefined();
    await expect(f.host.assertTool("agent", "review_space_page", {})).rejects.toThrow(
      "SONG_SLACK_TOOLS_DENIED",
    );
    await expect(f.host.assertTool("agent", "create_agent", {})).rejects.toThrow(
      "SONG_SLACK_TOOLS_DENIED",
    );
    await expect(f.host.assertTool("agent", "run_bot_connection_action", {})).rejects.toThrow(
      "SONG_SLACK_TOOLS_DENIED",
    );
    const original = (await f.binding("agent"))!;
    await f.pages.execute(owner, {
      action: "bind_agent",
      agentId: "agent",
      dotId: "dot",
      spaceIds: ["space", "extra"],
      defaultSpaceId: "space",
      mode: "write",
      expectedRevision: original.revision,
    });
    await expect(f.host.assertTool("agent", "read_space_page", {})).rejects.toThrow(
      "SONG_SLACK_TOOLS_DENIED",
    );
  } finally {
    f.connections.dispose();
  }
});

test("policy drift and replaced native/private identity revoke channel execution; retired targets never pass ordinary fence", async () => {
  const f = await fixture();
  try {
    await f.host.workflowPorts.prepare(f.context, new AbortController().signal);
    await f.host.workflowPorts.admit(f.context, new AbortController().signal);
    const snapshot = await f.knowledge.execute(owner, { action: "snapshot", agentId: "agent" });
    if (snapshot.type !== "snapshot" || !snapshot.snapshot.binding)
      throw new Error("missing binding");
    await f.knowledge.execute(owner, {
      action: "bind_policy",
      agentId: "agent",
      expectedRevision: snapshot.snapshot.binding.revision,
      policy: { ...f.context.grant.policy, memory: true },
    });
    await expect(f.host.assertTool("agent", "read_bot_knowledge", {})).rejects.toThrow(
      "SONG_SLACK_TOOLS_DENIED",
    );
    f.nativeCurrent(false);
    expect(
      await f.host.authorizeScopedAgent({
        agentId: "agent",
        principalId: "slack:private",
        workspaceId: "workspace",
        active: true,
        foreignExecution: false,
      }),
    ).toBe(false);
    f.nativeCurrent(true);
    f.privateCurrent(false);
    expect(await f.host.workflowPorts.authorize(f.context)).toBe(false);
    await expect(f.host.nativeProfile("retired")).rejects.toThrow("SONG_SLACK_TOOLS_RETIRED");
    await expect(f.host.assertTool("retired", "read_space_page", {})).rejects.toThrow(
      "SONG_SLACK_TOOLS_RETIRED",
    );
    f.current(null);
    await expect(f.host.assertTool("ordinary", "ordinary_tool", {})).resolves.toBeUndefined();
  } finally {
    f.connections.dispose();
  }
});

test("unavailable model or foreign Space is denied during review before native preparation", async () => {
  const f = await fixture();
  try {
    await expect(
      f.host.workflowPorts.validate(owner, { ...f.context.grant, model: "unsupported" }),
    ).rejects.toThrow("SONG_SLACK_TOOLS_MODEL_UNAVAILABLE");
    await expect(
      f.host.workflowPorts.validate(owner, {
        ...f.context.grant,
        spaceIds: ["foreign"],
        defaultSpaceId: null,
      }),
    ).rejects.toThrow("SONG_SLACK_TOOLS_SPACE_DENIED");
    expect(await f.binding("agent")).toBeNull();
  } finally {
    f.connections.dispose();
  }
});

test("private topic search requires the frozen channel research permission", async () => {
  const f = await fixture();
  f.context.grant.policy.research = false;
  try {
    await f.host.workflowPorts.prepare(f.context, new AbortController().signal);
    await f.host.workflowPorts.admit(f.context, new AbortController().signal);
    await expect(
      f.host.assertTool("agent", "search_bot_public_sources", { objective: "Topic" }),
    ).rejects.toThrow("SONG_SLACK_TOOLS_DENIED");
    await expect(
      f.host.assertTool("agent", "read_bot_public_sources", { urls: ["https://example.com"] }),
    ).rejects.toThrow("SONG_SLACK_TOOLS_DENIED");
  } finally {
    f.connections.dispose();
  }
});

test("held canonical page tool cannot use a later owner-expanded mode, default or Space grant", async () => {
  const f = await fixture();
  try {
    await f.host.workflowPorts.prepare(f.context, new AbortController().signal);
    await f.host.workflowPorts.admit(f.context, new AbortController().signal);
    const held = heldAccess(),
      collected = toolCollector();
    registerBotsPageToolsInScope(
      { callerAgentId: "agent" },
      { service: f.pages, resolveAccess: held.resolve },
      collected.register,
    );
    const pending = collected.tools.get("create_space_page")!(
      { requestId: "create", title: "Unauthorized write", content: "No", parentId: null },
      {},
    );
    const original = (await f.binding("agent"))!;
    await f.pages.execute(owner, {
      action: "bind_agent",
      agentId: "agent",
      dotId: "dot",
      spaceIds: ["space", "extra"],
      defaultSpaceId: "extra",
      mode: "write",
      expectedRevision: original.revision,
    });
    held.release();
    expect(await pending).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_PAGES_DENIED" },
    });
    expect(await f.pages.execute(owner, { action: "list_pages", spaceId: "extra" })).toMatchObject({
      type: "pages",
      pages: [],
    });
  } finally {
    f.connections.dispose();
  }
});

test("held canonical research write cannot inherit a later generic owner policy expansion", async () => {
  const f = await fixture();
  f.context.grant.policy.research = false;
  try {
    await f.host.workflowPorts.prepare(f.context, new AbortController().signal);
    await f.host.workflowPorts.admit(f.context, new AbortController().signal);
    const held = heldAccess(),
      collected = toolCollector();
    registerBotsKnowledgeToolsInScope(
      { callerAgentId: "agent" },
      { service: f.knowledge, resolveAccess: held.resolve },
      collected.register,
    );
    const pending = collected.tools.get("record_bot_research")!(
      {
        requestId: "capture",
        draft: {
          title: "Evidence",
          query: "Question",
          brief: "Claim",
          sources: [{ title: "Source", url: "https://example.com", excerpt: "Content" }],
          status: "complete",
          limitations: [],
          errorCode: null,
        },
      },
      {},
    );
    const old = await f.knowledge.execute(owner, { action: "snapshot", agentId: "agent" });
    if (old.type !== "snapshot" || !old.snapshot.binding) throw new Error("missing binding");
    await f.knowledge.execute(owner, {
      action: "bind_policy",
      agentId: "agent",
      expectedRevision: old.snapshot.binding.revision,
      policy: { ...f.context.grant.policy, research: true },
    });
    held.release();
    expect(await pending).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_KNOWLEDGE_DENIED" },
    });
    expect(
      await f.knowledge.execute(owner, { action: "snapshot", agentId: "agent" }),
    ).toMatchObject({ type: "snapshot", snapshot: { latestCapture: null, archive: [] } });
  } finally {
    f.connections.dispose();
  }
});

test("held canonical connected action cannot inherit later generic global or specialist enablement", async () => {
  const f = await fixture();
  try {
    await f.host.workflowPorts.prepare(f.context, new AbortController().signal);
    await f.host.workflowPorts.admit(f.context, new AbortController().signal);
    const held = heldAccess(),
      collected = toolCollector();
    const target = { agentId: "agent", dotId: "dot", workspaceId: "workspace" };
    registerBotsConnectionToolsInScope(
      { callerAgentId: "agent" },
      { service: f.connections, resolveAccess: held.resolve },
      collected.register,
    );
    const pending = collected.tools.get("prepare_bot_connection_action")!(
      {
        serverName: "mail",
        toolName: "send",
        expectedCatalogRevision: 0,
        expectedConfigRevision: "a".repeat(64),
        arguments: {},
      },
      {},
    );
    const snapshot = await f.connections.execute(owner, { action: "snapshot", target });
    if (snapshot.type !== "snapshot") throw new Error("missing snapshot");
    await f.connections.execute(owner, {
      action: "set_global",
      target,
      expectedRevision: snapshot.snapshot.global.revision,
      enabled: true,
    });
    await f.connections.execute(owner, {
      action: "set_specialist",
      target,
      expectedRevision: snapshot.snapshot.specialist.revision,
      enabled: true,
    });
    held.release();
    expect(await pending).toMatchObject({
      isError: true,
      structuredContent: { code: "SONG_CONNECTIONS_DENIED" },
    });
    expect(await f.connections.execute(owner, { action: "snapshot", target })).toMatchObject({
      type: "snapshot",
      snapshot: { actions: [] },
    });
  } finally {
    f.connections.dispose();
  }
});
