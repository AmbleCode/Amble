import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import type { AgentClient, AgentSession, AgentSessionConfig } from "./agent-sdk-types.js";
import { createAgentDurableTimelineStore } from "./agent-durable-timeline-store.js";

async function fixture(
  provider = "claude",
  options: { nativeTools?: boolean; restricted?: boolean } = {},
) {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-manager-core-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(path.join(directory, "agents"), logger);
  const id = "00000000-0000-4000-8000-000000000178";
  await storage.upsert({
    id,
    provider,
    cwd: directory,
    workspaceId: "workspace",
    owner: { kind: "device", principalId: "original-creator" },
    title: "Keep history",
    labels: { "paseo.parent-agent-id": "original-parent" },
    lastStatus: "closed",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    persistence: null,
    config: { provider, cwd: directory, modeId: "default" },
  });
  const capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: true,
    supportsMcpServers: !options.nativeTools,
    supportsNativePaseoTools: options.nativeTools,
    supportsManagerCoordinator: options.restricted !== false,
    supportsReasoningStream: false,
    supportsToolInvocations: true,
  };
  let nativeSequence = 0;
  const native = (
    config: AgentSessionConfig,
    nativeId = `native-${++nativeSequence}`,
  ): AgentSession => ({
    provider,
    id: nativeId,
    capabilities,
    run: async () => {
      throw new Error("No provider run expected");
    },
    startTurn: async () => {
      throw new Error("No provider turn expected");
    },
    subscribe: () => () => {},
    async *streamHistory() {},
    getRuntimeInfo: async () => ({ provider, sessionId: nativeId }),
    getAvailableModes: async () => [{ id: "default", label: "Default" }],
    getCurrentMode: async () => config.modeId ?? "default",
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => ({
      provider,
      sessionId: nativeId,
      metadata: { cwd: config.cwd },
    }),
    interrupt: async () => {},
    close: async () => {},
  });
  const create = vi.fn(async (config: AgentSessionConfig) => {
    expect((await storage.get(id))?.config?.managerCoordinator === true).toBe(
      config.managerCoordinator === true,
    );
    return native(config);
  });
  const resume = vi.fn(async (handle, config) =>
    native(config as AgentSessionConfig, handle.sessionId),
  );
  const client: AgentClient = {
    provider,
    capabilities,
    isAvailable: async () => true,
    createSession: create,
    resumeSession: resume,
  };
  const durable = createAgentDurableTimelineStore(path.join(directory, "timeline.sqlite"));
  const manager = new AgentManager({
    clients: { [provider]: client },
    providerDefinitions: { [provider]: { enabled: true, applyToolPolicy: (config) => config } },
    registry: storage,
    durableTimelineStore: durable,
    logger,
  });
  if (options.nativeTools)
    manager.setPaseoToolCatalogFactory(async () => ({
      tools: new Map(),
      getTool: () => undefined,
      executeTool: async () => ({ content: [] }),
    }));
  manager.setMcpBaseUrl("http://127.0.0.1:1/internal");
  onTestFinished(async () => {
    manager.prepareForShutdown();
    if (manager.getAgent(id)) await manager.closeAgent(id);
    await manager.flushForShutdown();
    durable.close();
    if (
      path.dirname(directory) !== path.resolve(tmpdir()) ||
      !path.basename(directory).startsWith("amble-manager-core-")
    )
      throw new Error("Invalid temporary target");
    await rm(directory, { recursive: true, force: true });
  });
  return { manager, storage, id, create, resume, durable, directory };
}

test.each(["claude", "codex", "opencode", "custom-provider"])(
  "%s Manager role is durable before first native initialization of an unloaded stored conversation",
  async (provider) => {
    const h = await fixture(provider);
    const gate = vi.fn();
    const agent = await h.manager.setManagerCoordinatorRole(h.id, true, {
      recheck: async (input) => {
        gate();
        expect(input.config.managerCoordinator).toBe(true);
      },
      assertCurrent: (input) => {
        expect(input.config.managerCoordinator).toBe(true);
        expect(input.launchConfig.managerCoordinator).toBe(true);
      },
    });
    expect(h.create).toHaveBeenCalledOnce();
    expect(gate).toHaveBeenCalled();
    expect(agent.id).toBe(h.id);
    expect(agent.owner).toEqual({ kind: "device", principalId: "original-creator" });
    expect(agent.labels["paseo.parent-agent-id"]).toBe("original-parent");
    expect(h.create.mock.calls[0][0].modeId).toBeUndefined();
    expect(Object.keys(h.create.mock.calls[0][0].mcpServers ?? {})).toEqual(["amble"]);
    await h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} });
    expect(h.create).toHaveBeenCalledOnce();
  },
);

test("Manager off/on preserves saved ordinary mode, MCP and tool policy while every Manager launch stays strict", async () => {
  const h = await fixture();
  const initial = (await h.storage.get(h.id))!;
  const ordinary = {
    provider: "claude",
    cwd: initial.cwd,
    modeId: "bypassPermissions",
    mcpServers: { extra: { type: "stdio" as const, command: "fixture" } },
    systemPrompt: "Ordinary cached project instructions",
    toolPolicy: { preapproved: [{ kind: "mcp" as const, server: "extra", tool: "query" }] },
  };
  await h.storage.upsert({ ...initial, config: ordinary });
  await h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} });
  const saved = (await h.storage.get(h.id))!.config!;
  expect(saved.modeId).toBe("bypassPermissions");
  expect(saved.mcpServers).toEqual(ordinary.mcpServers);
  expect(saved.toolPolicy).toEqual(ordinary.toolPolicy);
  const launched = h.create.mock.calls[0][0];
  expect(launched.modeId).toBeUndefined();
  expect(launched.toolPolicy).toBeUndefined();
  expect(launched.systemPrompt).not.toContain(ordinary.systemPrompt);
  expect(saved.systemPrompt).toBe(ordinary.systemPrompt);
  expect(Object.keys(launched.mcpServers ?? {})).toEqual(["amble"]);
  await h.manager.setManagerCoordinatorRole(h.id, false, { assertCurrent: () => {} });
  const off = (await h.storage.get(h.id))!.config!;
  expect(off.modeId).toBe("bypassPermissions");
  expect(off.mcpServers).toEqual(ordinary.mcpServers);
  expect(off.toolPolicy).toEqual(ordinary.toolPolicy);
  expect(off.systemPrompt).toBe(ordinary.systemPrompt);
  await h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} });
  expect((await h.storage.get(h.id))!.config!.mcpServers).toEqual(ordinary.mcpServers);
});

test("admitted context keys create fresh Manager native threads while ordinary native history and canonical rows survive", async () => {
  const h = await fixture();
  const original = (await h.storage.get(h.id))!;
  const ordinary = {
    provider: "claude",
    sessionId: "legacy-ordinary",
    metadata: { cwd: original.cwd },
  };
  await h.storage.upsert({ ...original, persistence: ordinary });
  await h.durable.ensureCommittedEpoch(h.id, "retained-epoch");
  const rows = [
    {
      seq: 1,
      timestamp: original.createdAt,
      item: {
        type: "user_message" as const,
        text: "Retained ordinary history",
        clientMessageId: "ordinary-message",
      },
      turnId: "ordinary-turn",
    },
  ];
  await h.durable.bulkInsert(h.id, rows);
  const first = await h.manager.setManagerCoordinatorRole(
    h.id,
    true,
    { assertCurrent: () => {} },
    "scope-B/message-1",
  );
  expect(h.resume).not.toHaveBeenCalled();
  expect(first.persistence?.sessionId).toBe("native-1");
  await h.manager.setManagerCoordinatorRole(
    h.id,
    true,
    { assertCurrent: () => {} },
    "scope-B/message-1",
  );
  expect(h.create).toHaveBeenCalledOnce();
  const second = await h.manager.setManagerCoordinatorRole(
    h.id,
    true,
    { assertCurrent: () => {} },
    "scope-B/message-2",
  );
  expect(second.persistence?.sessionId).toBe("native-2");
  expect(
    (await h.storage.get(h.id))?.managerContext?.predecessors.map((handle) => handle.sessionId),
  ).toEqual(["native-1"]);
  expect(await h.manager.readCommittedTimeline(h.id)).toMatchObject({
    epoch: "retained-epoch",
    sequence: 1,
  });
  expect(await h.durable.getCommittedRows(h.id)).toEqual(rows);
  const off = await h.manager.setManagerCoordinatorRole(h.id, false, { assertCurrent: () => {} });
  expect(h.resume).toHaveBeenCalledOnce();
  expect(off.persistence?.sessionId).toBe("legacy-ordinary");
  expect(h.resume.mock.calls[0][0]).toEqual(ordinary);
  expect(
    (await h.storage.get(h.id))?.managerContext?.predecessors.map((handle) => handle.sessionId),
  ).toEqual(["native-1", "native-2"]);
});

test.each(["claude", "codex", "opencode", "custom-provider"])(
  "%s closed Manager restore retains its admitted key and changed key creates fresh",
  async (provider) => {
    const h = await fixture(provider);
    await h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} }, "message-1");
    await h.manager.closeAgent(h.id);
    await h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} }, "message-1");
    expect(h.create).toHaveBeenCalledOnce();
    expect(h.resume).toHaveBeenCalledOnce();
    await h.manager.closeAgent(h.id);
    const fresh = await h.manager.setManagerCoordinatorRole(
      h.id,
      true,
      { assertCurrent: () => {} },
      "message-2",
    );
    expect(h.create).toHaveBeenCalledTimes(2);
    expect(h.resume).toHaveBeenCalledOnce();
    expect(fresh.config.managerContextKey).toBe("message-2");
    await expect(
      h.manager.setManagerCoordinatorRole(
        h.id,
        true,
        {
          assertCurrent: () => {
            throw new Error("revoked same-context grant");
          },
        },
        "message-2",
      ),
    ).rejects.toThrow("revoked same-context grant");
  },
);

test("a changed context cannot replace a conversation with pending native permission", async () => {
  const h = await fixture();
  await h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} }, "message-1");
  const live = h.manager.getAgent(h.id)!;
  live.pendingPermissions.set("permission", {} as never);
  await expect(
    h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} }, "message-2"),
  ).rejects.toThrow("MANAGER_EXECUTION_UNCERTAIN");
  expect(h.create).toHaveBeenCalledOnce();
  expect((await h.storage.get(h.id))?.config?.managerContextKey).toBe("message-1");
  live.pendingPermissions.clear();
});

test("revoked Manager role admission cannot initialize stored provider and unsupported Manager prompts stay denied", async () => {
  const h = await fixture();
  await expect(
    h.manager.setManagerCoordinatorRole(h.id, true, {
      assertCurrent: () => {
        throw new Error("revoked");
      },
    }),
  ).rejects.toThrow("revoked");
  expect(h.create).not.toHaveBeenCalled();
  expect((await h.storage.get(h.id))?.config?.managerCoordinator).not.toBe(true);
  // Structural base: out-of-band admission is asynchronous, so the denial is a rejection.
  await expect(
    h.manager.tryRunOutOfBand(h.id, "/goal run", { taskMode: "manager" }),
  ).rejects.toThrow("MANAGER_PROVIDER_UNSUPPORTED");
});

test("native Amble tools admit a coordinator without requiring an MCP transport", async () => {
  const h = await fixture("native-provider", { nativeTools: true });
  h.manager.setMcpBaseUrl(null);
  await h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} });
  expect(h.create).toHaveBeenCalledOnce();
  expect(h.create.mock.calls[0][0].mcpServers).toBeUndefined();
});

test("missing restricted capability and disabled tools deny before persisting a role or initializing a provider", async () => {
  for (const options of [{ restricted: false }, { restricted: true }]) {
    const h = await fixture("custom-provider", options);
    if (options.restricted) h.manager.setPaseoToolsEnabled(false);
    await expect(
      h.manager.setManagerCoordinatorRole(h.id, true, { assertCurrent: () => {} }),
    ).rejects.toThrow("MANAGER_PROVIDER_UNSUPPORTED");
    expect(h.create).not.toHaveBeenCalled();
    expect((await h.storage.get(h.id))?.config?.managerCoordinator).not.toBe(true);
    expect(h.manager.managerCoordinatorUnavailableReason("custom-provider")).toMatch(/Amble/);
  }
});
