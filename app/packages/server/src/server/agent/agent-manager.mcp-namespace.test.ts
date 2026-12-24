// Amble agent MCP namespace, per-agent capability and legacy-grant cases.
// Minimal local doubles stand in for the
// provider client and session.
import { expect, onTestFinished, test, vi } from "vitest";
import { join, resolve as resolvePath } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import type { StoredAgentRecord } from "./agent-storage.js";
import { toAgentPayload, toStoredAgentRecord } from "./agent-projections.js";
import { projectMcpServers } from "../../features/mcp/mcp-servers/index.js";
import type {
  AgentClient,
  AgentLaunchContext,
  AgentPromptInput,
  AgentProvider,
  AgentPersistenceHandle,
  AgentRunOptions,
  AgentRunResult,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "./agent-sdk-types.js";
import type { AmbleToolCatalog } from "./tools/types.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const logger = createTestLogger();

const TEST_CAPABILITIES = {
  supportsStreaming: false,
  supportsSessionPersistence: false,
  supportsSessionListing: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: false,
} as const;

class TestAgentClient implements AgentClient {
  readonly provider: AgentProvider;
  readonly capabilities: AgentClient["capabilities"] = TEST_CAPABILITIES;
  readonly createdConfigs: AgentSessionConfig[] = [];
  readonly resumeOverrides: Array<Partial<AgentSessionConfig> | undefined> = [];

  constructor(provider: AgentProvider = "codex") {
    this.provider = provider;
  }

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async createSession(config: AgentSessionConfig): Promise<AgentSession> {
    this.createdConfigs.push(config);
    return new TestAgentSession(config);
  }

  async fetchCatalog() {
    return {
      models: [
        { provider: this.provider, id: "gpt-5.4", label: "GPT-5.4", isDefault: true },
        { provider: this.provider, id: "gpt-5.4-mini", label: "GPT-5.4 Mini" },
        { provider: this.provider, id: "gpt-5.2-codex", label: "GPT-5.2 Codex" },
      ],
      modes: [],
    };
  }

  async resumeSession(
    _handle: AgentPersistenceHandle,
    config?: Partial<AgentSessionConfig>,
    _launchContext?: AgentLaunchContext,
  ): Promise<AgentSession> {
    this.resumeOverrides.push(config);
    return new TestAgentSession({
      provider: this.provider,
      cwd: config?.cwd ?? process.cwd(),
      daemonAppendSystemPrompt: config?.daemonAppendSystemPrompt,
    });
  }
}

class TestAgentSession implements AgentSession {
  readonly provider: AgentProvider = "codex";
  readonly capabilities: AgentSession["capabilities"] = TEST_CAPABILITIES;
  readonly id: string = randomUUID();
  private runtimeModel: string | null = null;
  private subscribers = new Set<(event: AgentStreamEvent) => void>();
  protected turnIdCounter = 0;
  protected interrupted = false;

  constructor(private readonly config: AgentSessionConfig) {}

  async run(): Promise<AgentRunResult> {
    return { sessionId: this.id ?? this.config.provider, finalText: "", timeline: [] };
  }

  async startTurn(
    _prompt?: AgentPromptInput,
    _options?: AgentRunOptions,
  ): Promise<{ turnId: string }> {
    this.interrupted = false;
    const turnId = `turn-${++this.turnIdCounter}`;
    // Use setTimeout so events arrive after the caller sets up the foreground waiter
    setTimeout(() => {
      this.pushEvent({ type: "turn_started", provider: this.provider, turnId });
      this.pushEvent({ type: "turn_completed", provider: this.provider, turnId });
      this.runtimeModel = "gpt-5.2-codex";
    }, 0);
    return { turnId };
  }

  subscribe(callback: (event: AgentStreamEvent) => void): () => void {
    this.subscribers.add(callback);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  pushEvent(event: AgentStreamEvent): void {
    for (const cb of this.subscribers) {
      try {
        cb(event);
      } catch {
        // error isolation per design
      }
    }
  }

  async *streamHistory(): AsyncGenerator<AgentStreamEvent> {}

  async getRuntimeInfo(): ReturnType<AgentSession["getRuntimeInfo"]> {
    return {
      provider: this.provider,
      sessionId: this.id,
      model: this.runtimeModel ?? this.config.model ?? null,
      modeId: this.config.modeId ?? null,
    };
  }

  async getAvailableModes(): ReturnType<AgentSession["getAvailableModes"]> {
    return [];
  }

  async getCurrentMode(): ReturnType<AgentSession["getCurrentMode"]> {
    return null;
  }

  async setMode(): Promise<void> {}

  getPendingPermissions(): ReturnType<AgentSession["getPendingPermissions"]> {
    return [];
  }

  async respondToPermission(): Promise<void> {}

  describePersistence(): ReturnType<AgentSession["describePersistence"]> {
    return { provider: this.provider, sessionId: this.id };
  }

  async interrupt(): Promise<void> {
    this.interrupted = true;
  }

  async close(): Promise<void> {}
}

class McpCapableTestAgentSession extends TestAgentSession {
  override readonly capabilities = { ...TEST_CAPABILITIES, supportsMcpServers: true };
}

class McpCapableTestAgentClient extends TestAgentClient {
  override readonly capabilities = { ...TEST_CAPABILITIES, supportsMcpServers: true };

  override async createSession(config: AgentSessionConfig): Promise<AgentSession> {
    this.createdConfigs.push(config);
    return new McpCapableTestAgentSession(config);
  }

  override async resumeSession(
    _handle: AgentPersistenceHandle,
    config?: Partial<AgentSessionConfig>,
  ): Promise<AgentSession> {
    this.resumeOverrides.push(config);
    return new McpCapableTestAgentSession({
      ...config,
      provider: this.provider,
      cwd: config?.cwd ?? process.cwd(),
    });
  }
}

function namespaceCollisionFixture(client: AgentClient, catalog?: AmbleToolCatalog) {
  const workdir = createTempDirSync("amble-namespace-collision-", { cleanup: "manual" });
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  const manager = new AgentManager({
    clients: { [client.provider]: client },
    registry: storage,
    logger,
    mcpBaseUrl: "http://127.0.0.1:6767/_internal/mcp/agents",
    ...(catalog ? { ambleToolCatalogFactory: () => catalog } : {}),
  });
  onTestFinished(async () => {
    manager.prepareForShutdown();
    for (const agent of manager.listAgents({ includeInternal: true }))
      await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    if (!resolvePath(workdir).startsWith(resolvePath(tmpdir(), "amble-namespace-collision-")))
      throw new Error("Refusing fixture cleanup outside its temporary root");
    removeTempDirSync(workdir);
  });
  return { manager, storage, workdir };
}

test("legacy MCP grants project to the built-in launch while saved rules retain the old identity", async () => {
  const client = new McpCapableTestAgentClient();
  const { manager, storage, workdir } = namespaceCollisionFixture(client);
  manager.updateProviderRegistry({
    clients: { codex: client },
    providerDefinitions: {
      codex: { enabled: true },
    },
  });
  const toolPolicy = {
    preapproved: [{ kind: "mcp" as const, server: "amble", tool: "list_agents" }],
  };
  const agent = await manager.createAgent(
    { provider: "codex", cwd: workdir, toolPolicy },
    undefined,
    { workspaceId: undefined },
  );
  expect(Object.keys(client.createdConfigs[0]!.mcpServers!)).toEqual(["amble"]);
  expect(client.createdConfigs[0]?.toolPolicy?.preapproved).toEqual([
    { kind: "mcp", server: "amble", tool: "list_agents" },
  ]);
  expect(agent.config.toolPolicy).toEqual(toolPolicy);
  expect((await storage.get(agent.id))?.config?.toolPolicy).toEqual(toolPolicy);
});

test.each(["disabled", "missing-endpoint", "host-amble", "remote-inference", "request-amble"])(
  "legacy MCP grants cannot authorize an unrelated or unavailable server: %s",
  async (kind) => {
    const client = new McpCapableTestAgentClient();
    const { manager, workdir } = namespaceCollisionFixture(client);
    manager.updateProviderRegistry({
      clients: { codex: client },
      providerDefinitions: {
        codex: { enabled: true },
      },
    });
    if (kind === "disabled") manager.setAmbleToolsEnabled(false);
    if (kind === "missing-endpoint") manager.setMcpBaseUrl(null);
    if (kind.startsWith("host-"))
      manager.setHostMcpServers({
        [kind.slice(5)]: { type: "stdio", command: "unrelated-fixture" },
      });
    await expect(
      manager.createAgent(
        {
          provider: "codex",
          cwd: workdir,
          ...(kind === "remote-inference" ? { remoteInference: true } : {}),
          ...(kind === "request-amble"
            ? { mcpServers: { amble: { type: "stdio" as const, command: "unrelated-fixture" } } }
            : {}),
          toolPolicy: { preapproved: [{ kind: "mcp", server: "amble", tool: "read" }] },
        },
        undefined,
        { workspaceId: undefined },
      ),
    ).rejects.toThrow("requires MCP server 'amble'");
    expect(client.createdConfigs).toHaveLength(0);
  },
);

class NamespaceResumedSession extends McpCapableTestAgentSession {
  activations = 0;
  closes = 0;

  constructor(
    config: AgentSessionConfig,
    private readonly handle: AgentPersistenceHandle,
    private readonly failActivation: boolean,
  ) {
    super(config);
  }

  async activateAfterRegistration(): Promise<void> {
    this.activations += 1;
    if (this.failActivation) throw new Error("namespace-fixture-activation-failed");
  }

  override describePersistence(): AgentPersistenceHandle {
    return this.handle;
  }

  override async close(): Promise<void> {
    this.closes += 1;
  }
}

class NamespaceResumeClient extends McpCapableTestAgentClient {
  readonly handles: AgentPersistenceHandle[] = [];
  readonly resumedSessions: NamespaceResumedSession[] = [];
  failActivation = false;

  override async resumeSession(
    handle: AgentPersistenceHandle,
    config?: Partial<AgentSessionConfig>,
  ): Promise<AgentSession> {
    this.handles.push(handle);
    this.resumeOverrides.push(config);
    const session = new NamespaceResumedSession(
      { ...config, provider: this.provider, cwd: config?.cwd ?? process.cwd() },
      handle,
      this.failActivation,
    );
    this.resumedSessions.push(session);
    return session;
  }
}

function expectNamespaceResumeSnapshots(
  snapshots: readonly StoredAgentRecord[],
  incoming: AgentPersistenceHandle,
  current: NonNullable<AgentSessionConfig["mcpServers"]>,
  transport: "stdio" | "http" | "sse" | "empty",
  runtimeToken: string,
): void {
  for (const snapshot of snapshots) {
    expect(snapshot.persistence?.sessionId).toBe(incoming.sessionId);
    expect(snapshot.persistence?.nativeHandle).toBe(incoming.nativeHandle);
    expect(snapshot.persistence?.metadata?.note).toEqual(incoming.metadata?.note);
    expect(snapshot.persistence?.metadata?.toolReference).toBe("mcp__amble__saved_tool");
    // Existing metadata serialization omits an empty nested object.
    expect(snapshot.persistence?.metadata?.mcpServers).toEqual(
      transport === "empty" ? undefined : current,
    );
    expect(snapshot.config?.mcpServers).toEqual(current);
    expect(JSON.stringify(snapshot)).not.toContain("fixture-old-opaque-secret");
    expect(JSON.stringify(snapshot)).not.toContain("fixture-host-only-secret");
    expect(JSON.stringify(snapshot)).not.toContain(runtimeToken);
  }
}

test.each(["stdio", "http", "sse", "empty"] as const)(
  "namespace collision: real Manager first save uses the reviewed current %s map",
  async (transport) => {
    const client = new NamespaceResumeClient();
    const { manager, storage, workdir } = namespaceCollisionFixture(client);
    const host = {
      hostOnly: {
        type: "http" as const,
        url: "https://host-only.invalid/mcp",
        headers: { Authorization: "fixture-host-only-secret" },
      },
    };
    manager.setHostMcpServers(host);
    const current: NonNullable<AgentSessionConfig["mcpServers"]> =
      transport === "empty"
        ? {}
        : {
            amble:
              transport === "stdio"
                ? {
                    type: transport,
                    command: "current-resume-fixture",
                    args: ["--saved"],
                    env: { TOKEN: "fixture-current-secret" },
                  }
                : {
                    type: transport,
                    url: "https://current.invalid/_internal/mcp/agents",
                    headers: { Authorization: "fixture-current-secret" },
                  },
          };
    const incoming: AgentPersistenceHandle = {
      provider: "codex",
      sessionId: "retained-resume-thread",
      nativeHandle: "retained-native-handle",
      metadata: {
        cwd: workdir,
        note: { label: "retain non-MCP metadata" },
        toolReference: "mcp__amble__saved_tool",
        mcpServers: {
          amble: {
            type: "http",
            url: "https://opaque-old.invalid/_internal/mcp/agents",
            headers: { Authorization: "fixture-old-opaque-secret" },
          },
        },
      },
    };
    const before = JSON.stringify(incoming);
    const snapshots: StoredAgentRecord[] = [];
    const applySnapshot = storage.applySnapshot.bind(storage);
    const spy = vi.spyOn(storage, "applySnapshot").mockImplementation(async (agent, options) => {
      snapshots.push(toStoredAgentRecord(agent));
      await applySnapshot(agent, options);
    });
    onTestFinished(() => spy.mockRestore());

    const resumed = await manager.resumeAgentFromPersistence(incoming, {
      provider: "codex",
      cwd: workdir,
      mcpServers: current,
    });
    const session = client.resumedSessions[0]!;
    expect((session as AgentSession).initialTimeline).toBeUndefined();
    expect(session.activations).toBe(1);
    expect(session.closes).toBe(0);
    expect(snapshots.length).toBeGreaterThan(0);
    expect(client.handles[0]).not.toBe(incoming);
    expect(client.handles[0]?.sessionId).toBe(incoming.sessionId);
    expect(client.handles[0]?.nativeHandle).toBe(incoming.nativeHandle);
    expect(client.handles[0]?.metadata?.note).toBe(incoming.metadata?.note);
    expect(client.handles[0]?.metadata?.toolReference).toBe("mcp__amble__saved_tool");
    expect(client.handles[0]?.metadata?.mcpServers).toEqual(current);
    expect(client.resumeOverrides[0]?.mcpServers?.hostOnly).toBe(host.hostOnly);
    expect(JSON.stringify(client.handles[0])).not.toContain("fixture-old-opaque-secret");
    expect(JSON.stringify(client.resumeOverrides[0])).not.toContain("fixture-old-opaque-secret");

    // A saved server named like the daemon's own is the user's tool server (as in Paseo 0.22): the
    // daemon adds no runtime server or token beside it. Only an empty saved map gets a token.
    const runtimeToken = manager.getAgentMcpToken(resumed.id);
    if (transport === "empty") expect(runtimeToken).toBeTruthy();
    else expect(runtimeToken).toBeNull();
    expectNamespaceResumeSnapshots(
      snapshots,
      incoming,
      current,
      transport,
      runtimeToken ?? "no-runtime-token-issued",
    );
    const diskRecord = await new AgentStorage(join(workdir, "agents"), logger).get(resumed.id);
    expect(diskRecord?.persistence).toEqual(snapshots[0]?.persistence);
    expect(manager.getAgent(resumed.id)?.session).toBe(session);
    expect(JSON.stringify(incoming)).toBe(before);
    const publicPayload = JSON.stringify(toAgentPayload(resumed));
    expect(publicPayload).not.toContain("fixture-current-secret");
    expect(publicPayload).not.toContain("fixture-old-opaque-secret");
    expect(publicPayload).not.toContain("fixture-host-only-secret");
  },
);

test.each(["activation", "first-save"] as const)(
  "namespace collision: failed real Manager resume closes only its owned session at %s",
  async (failure) => {
    const client = new NamespaceResumeClient();
    const { manager, storage, workdir } = namespaceCollisionFixture(client);
    const unrelated = await manager.createAgent({ provider: "codex", cwd: workdir }, undefined, {
      workspaceId: undefined,
    });
    const unrelatedBefore = JSON.stringify(await storage.get(unrelated.id));
    client.failActivation = failure === "activation";
    const failedId = "00000000-0000-4000-8000-000000000214";
    const applySnapshot = storage.applySnapshot.bind(storage);
    const spy = vi.spyOn(storage, "applySnapshot").mockImplementation(async (agent, options) => {
      if (failure === "first-save" && agent.id === failedId)
        throw new Error("namespace-fixture-first-save-failed");
      await applySnapshot(agent, options);
    });
    onTestFinished(() => spy.mockRestore());
    const incoming: AgentPersistenceHandle = {
      provider: "codex",
      sessionId: "failed-resume-thread",
      nativeHandle: "failed-resume-native",
      metadata: {
        cwd: workdir,
        note: "keep original metadata",
        mcpServers: {
          amble: { type: "http", url: "https://opaque-old.invalid/_internal/mcp/agents" },
        },
      },
    };
    const before = JSON.stringify(incoming);
    await expect(
      manager.resumeAgentFromPersistence(
        incoming,
        { provider: "codex", cwd: workdir, mcpServers: {} },
        failedId,
      ),
    ).rejects.toThrow(`namespace-fixture-${failure}-failed`);

    expect(client.resumedSessions[0]?.activations).toBe(1);
    expect(client.resumedSessions[0]?.closes).toBe(1);
    expect(manager.getAgent(failedId)).toBeNull();
    expect(await storage.get(failedId)).toBeNull();
    expect(manager.getAgent(unrelated.id)?.session).toBe(unrelated.session);
    expect(JSON.stringify(await storage.get(unrelated.id))).toBe(unrelatedBefore);
    expect(JSON.stringify(incoming)).toBe(before);
    if (failure === "first-save") expect(spy).toHaveBeenCalled();
  },
);

test.each(["stdio", "http", "sse"] as const)(
  "namespace collision: preserves an explicit host %s endpoint and its references",
  async (transport) => {
    const client = new McpCapableTestAgentClient();
    const { manager, storage, workdir } = namespaceCollisionFixture(client);
    manager.updateProviderRegistry({
      clients: { codex: client },
      providerDefinitions: { codex: { enabled: true } },
    });
    const external =
      transport === "stdio"
        ? {
            type: transport,
            command: "fixture-mcp",
            args: ["--saved"],
            env: { TOKEN: "fixture-host-secret" },
          }
        : {
            type: transport,
            url: "https://selected.invalid/_internal/mcp/agents",
            headers: { Authorization: "fixture-host-secret" },
          };
    const host = { amble: external };
    const before = JSON.stringify(host);
    manager.setHostMcpServers(host);
    await expect(
      manager.createAgent(
        {
          provider: "codex",
          cwd: workdir,
          toolPolicy: { preapproved: [{ kind: "mcp", server: "amble", tool: "saved_tool" }] },
        },
        undefined,
        { workspaceId: undefined },
      ),
    ).rejects.toThrow("requires MCP server 'amble' in the same agent request");
    expect(client.createdConfigs).toHaveLength(0);
    const hostOnly = await manager.createAgent({ provider: "codex", cwd: workdir }, undefined, {
      workspaceId: undefined,
    });
    expect(client.createdConfigs[0]?.mcpServers).toEqual(host);
    expect(hostOnly.config.mcpServers).toBeUndefined();
    expect((await storage.get(hostOnly.id))?.config?.mcpServers).toBeUndefined();
    const created = await manager.createAgent(
      {
        provider: "codex",
        cwd: workdir,
        mcpServers: host,
        toolPolicy: { preapproved: [{ kind: "mcp", server: "amble", tool: "saved_tool" }] },
      },
      undefined,
      { workspaceId: undefined },
    );
    expect(client.createdConfigs[1]?.mcpServers).toEqual(host);
    expect(projectMcpServers(client.createdConfigs[1]?.mcpServers).runtimeServers).toEqual({});
    expect(client.createdConfigs[1]?.toolPolicy?.preapproved).toContainEqual({
      kind: "mcp",
      server: "amble",
      tool: "saved_tool",
    });
    expect(JSON.stringify(host)).toBe(before);
    expect(created.config.mcpServers).toEqual(host);
    expect((await storage.get(created.id))?.config?.mcpServers).toEqual(host);
  },
);

test("namespace collision: current per-agent choice wins through reload without rewriting host settings", async () => {
  const client = new McpCapableTestAgentClient();
  const { manager, storage, workdir } = namespaceCollisionFixture(client);
  const host = { amble: { type: "stdio" as const, command: "host-fixture" } };
  const chosen = {
    type: "http" as const,
    url: "https://chosen.invalid/_internal/mcp/agents",
    headers: { Authorization: "fixture-chosen-secret" },
  };
  manager.setHostMcpServers(host);
  const created = await manager.createAgent(
    { provider: "codex", cwd: workdir, mcpServers: { amble: chosen } },
    undefined,
    { workspaceId: undefined },
  );
  expect(client.createdConfigs[0]?.mcpServers).toEqual({ amble: chosen });
  const nextHost = { amble: { type: "stdio" as const, command: "changed-host-fixture" } };
  manager.setHostMcpServers(nextHost);
  await manager.reloadAgentSession(created.id);
  expect(client.resumeOverrides.at(-1)?.mcpServers).toEqual({ amble: chosen });
  expect((await storage.get(created.id))?.config?.mcpServers).toEqual({ amble: chosen });
  expect(host.amble.command).toBe("host-fixture");
  expect(nextHost.amble.command).toBe("changed-host-fixture");
});

test("namespace collision: unsupported external alias closes only the rejected session", async () => {
  let rejected: CloseRecordingTestAgentSession | undefined;
  const client = new (class extends TestAgentClient {
    override async createSession(config: AgentSessionConfig) {
      this.createdConfigs.push(config);
      rejected = new CloseRecordingTestAgentSession(config);
      return rejected;
    }
  })();
  const { manager, storage, workdir } = namespaceCollisionFixture(client);
  const external = { type: "http" as const, url: "https://selected.invalid/_internal/mcp/agents" };
  manager.setHostMcpServers({ amble: external });
  const id = "00000000-0000-4000-8000-000000000211";
  await expect(
    manager.createAgent({ provider: "codex", cwd: workdir }, id, { workspaceId: undefined }),
  ).rejects.toThrow("does not support MCP servers");
  expect(rejected?.closed).toBe(true);
  expect(manager.getAgent(id)).toBeNull();
  expect(await storage.get(id)).toBeNull();
  expect(client.createdConfigs[0]?.mcpServers?.amble).toBe(external);
});

test("namespace collision: final native options preserve a custom alias beside the actual catalog", async () => {
  const catalog: AmbleToolCatalog = {
    tools: new Map(),
    getTool: () => undefined,
    executeTool: async () => {
      throw new Error("No tool dispatch expected");
    },
  };
  let context: AgentLaunchContext | undefined;
  const client = new (class extends McpCapableTestAgentClient {
    override readonly capabilities = {
      ...TEST_CAPABILITIES,
      supportsMcpServers: true,
      supportsNativeAmbleTools: true,
    };
    override async createSession(config: AgentSessionConfig, launchContext?: AgentLaunchContext) {
      context = launchContext;
      return super.createSession(config);
    }
  })();
  const { manager, workdir } = namespaceCollisionFixture(client, catalog);
  const external = { type: "stdio" as const, command: "saved-external-fixture" };
  manager.setHostMcpServers({ amble: external });
  await manager.createAgent({ provider: "codex", cwd: workdir }, undefined, {
    workspaceId: undefined,
  });
  expect(context?.ambleTools).toBe(catalog);
  expect(client.createdConfigs[0]?.mcpServers).toEqual({ amble: external });
});

test("namespace collision: required Manager conflict preserves the existing conversation before replacement", async () => {
  const client = new McpCapableTestAgentClient();
  const { manager, storage, workdir } = namespaceCollisionFixture(client);
  const existing = await manager.createAgent({ provider: "codex", cwd: workdir }, undefined, {
    workspaceId: undefined,
  });
  const before = JSON.stringify(await storage.get(existing.id));
  const external = { type: "http" as const, url: "https://selected.invalid/_internal/mcp/agents" };
  await expect(
    manager.createAgent(
      {
        provider: "codex",
        cwd: workdir,
        managerCoordinator: true,
        mcpServers: { amble: external },
      },
      existing.id,
      { workspaceId: undefined },
    ),
  ).rejects.toThrow("MANAGER_UNAVAILABLE");
  expect(manager.getAgent(existing.id)?.session).toBe(existing.session);
  expect(JSON.stringify(await storage.get(existing.id))).toBe(before);
  expect(client.createdConfigs).toHaveLength(1);
});

test("namespace collision: required Bot gateway refuses an occupied alias before native creation", async () => {
  const client = new McpCapableTestAgentClient();
  const { manager, storage, workdir } = namespaceCollisionFixture(client);
  const host = { amble: { type: "stdio" as const, command: "saved-bot-fixture" } };
  manager.setHostMcpServers(host);
  manager.setBotNativeMcpAuthority(async () => true);
  const id = "00000000-0000-4000-8000-000000000212";
  await expect(
    manager.createAgent({ provider: "codex", cwd: workdir }, id, { workspaceId: undefined }),
  ).rejects.toThrow("BOT_CONNECTIONS_GATEWAY_UNAVAILABLE");
  expect(client.createdConfigs).toEqual([]);
  expect(await storage.get(id)).toBeNull();
  expect(host.amble.command).toBe("saved-bot-fixture");
});

test("namespace collision: an opaque handle cannot establish external or built-in authority", async () => {
  const client = new McpCapableTestAgentClient();
  const { manager, storage, workdir } = namespaceCollisionFixture(client);
  const handle: AgentPersistenceHandle = {
    provider: "codex",
    sessionId: "retained-opaque-thread",
    metadata: {
      cwd: workdir,
      mcpServers: {
        amble: {
          type: "http",
          url: "https://unknown.invalid/_internal/mcp/agents",
          headers: { Authorization: "fixture-opaque-secret" },
        },
      },
    },
  };
  const before = JSON.stringify(handle);
  const id = "00000000-0000-4000-8000-000000000213";
  await expect(manager.resumeAgentFromPersistence(handle, undefined, id)).rejects.toThrow(
    "INVALID_CONFIG",
  );
  expect(client.resumeOverrides).toEqual([]);
  expect(await storage.get(id)).toBeNull();
  expect(JSON.stringify(handle)).toBe(before);
});
class CloseRecordingTestAgentSession extends TestAgentSession {
  closed = false;

  override async close(): Promise<void> {
    this.closed = true;
  }
}
