import { expect, onTestFinished, test } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { HostMemory } from "../../features/agent-tools/host-memory/index.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { createAgentMcpServer, createAgentToolCatalog } from "./mcp-server.js";
import type { AmbleToolHostDependencies } from "./tools/paseo-tools.js";
import type { ProviderSnapshotManager } from "./provider-snapshot-manager.js";
import type {
  AgentClient,
  AgentLaunchContext,
  AgentPersistenceHandle,
  AgentProvider,
  AgentRunResult,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "./agent-sdk-types.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const logger = createTestLogger();

const CAPABILITIES = {
  supportsStreaming: false,
  supportsSessionPersistence: false,
  supportsSessionListing: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsNativePaseoTools: true,
  supportsReasoningStream: false,
  supportsToolInvocations: false,
} as const;

class StubSession implements AgentSession {
  readonly provider: AgentProvider = "codex";
  readonly capabilities = CAPABILITIES;
  readonly id = randomUUID();
  private subscribers = new Set<(event: AgentStreamEvent) => void>();

  constructor(readonly config: AgentSessionConfig) {}

  async run(): Promise<AgentRunResult> {
    return { sessionId: this.id, finalText: "", timeline: [] };
  }
  subscribe(cb: (event: AgentStreamEvent) => void) {
    this.subscribers.add(cb);
    return () => this.subscribers.delete(cb);
  }
  async *streamHistory(): AsyncGenerator<AgentStreamEvent> {}
  async getRuntimeInfo() {
    return {
      provider: this.provider,
      sessionId: this.id,
      model: this.config.model ?? null,
      modeId: this.config.modeId ?? null,
    };
  }
  async getAvailableModes() {
    return [];
  }
  async getCurrentMode() {
    return null;
  }
  async setMode() {}
  getPendingPermissions() {
    return [];
  }
  async respondToPermission() {}
  describePersistence(): AgentPersistenceHandle {
    return { provider: this.provider, sessionId: this.id };
  }
  async interrupt() {}
  async close() {}
}

class RecordingClient implements AgentClient {
  readonly provider: AgentProvider = "codex";
  readonly capabilities = CAPABILITIES;
  readonly launches: Array<{ config: AgentSessionConfig; context?: AgentLaunchContext }> = [];

  async isAvailable() {
    return true;
  }
  async createSession(config: AgentSessionConfig, context?: AgentLaunchContext) {
    this.launches.push({ config, context });
    return new StubSession(config);
  }
  async fetchCatalog() {
    return {
      models: [{ provider: this.provider, id: "m", label: "M", isDefault: true }],
      modes: [],
    };
  }
  async resumeSession(_handle: AgentPersistenceHandle, config?: Partial<AgentSessionConfig>) {
    return new StubSession({ provider: this.provider, cwd: config?.cwd ?? process.cwd() });
  }
}

function setup(specialist = false) {
  const workdir = createTempDirSync("amble-memory-defaults-", { cleanup: "manual" });
  const memoryDir = join(workdir, "memory");
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  const hostMemory = new HostMemory(memoryDir);
  const client = new RecordingClient();
  const manager = new AgentManager({
    clients: { codex: client },
    registry: storage,
    logger,
    paseoToolsEnabled: true,
  });
  manager.setHostMemory(hostMemory, {
    isOwnerDevice: () => true,
    enrolledBot: async () => null,
  });
  const providerSnapshotManager = { getSnapshot: () => [] } as unknown as ProviderSnapshotManager;
  const toolDeps = (callerAgentId?: string): AmbleToolHostDependencies => ({
    agentManager: manager,
    agentStorage: storage,
    providerSnapshotManager,
    hostMemory,
    callerAgentId,
    botComputer: {
      isSpecialist: async () => specialist,
      resolve: async () => null,
      service: {} as never,
    },
    logger,
  });
  manager.setPaseoToolCatalogFactory((runtime) =>
    createAgentToolCatalog(toolDeps(runtime.callerAgentId)),
  );
  onTestFinished(async () => {
    manager.prepareForShutdown();
    for (const agent of manager.listAgents({ includeInternal: true }))
      await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    if (!resolvePath(workdir).startsWith(resolvePath(tmpdir(), "amble-memory-defaults-")))
      throw new Error("Refusing cleanup outside temporary root");
    removeTempDirSync(workdir);
  });
  return { workdir, memoryDir, hostMemory, client, manager, toolDeps };
}

function mcpToolNames(server: Awaited<ReturnType<typeof createAgentMcpServer>>) {
  return Object.keys(
    (server as unknown as { _registeredTools: Record<string, unknown> })._registeredTools,
  );
}

test("ordinary agent gets no memory prompt text and no memory tools with default settings", async () => {
  const f = setup();
  // Seed pre-existing ordinary-agent entries on disk: they must stay untouched and unused.
  const fs = await import("node:fs/promises");
  await fs.mkdir(f.memoryDir, { recursive: true });
  writeFileSync(join(f.memoryDir, "MEMORY.md"), "Existing note from earlier version.", "utf8");

  const agent = await f.manager.createAgent(
    { provider: "codex", cwd: f.workdir, title: "Plain" },
    undefined,
    { workspaceId: "ws-1" },
  );
  const launch = f.client.launches.at(-1)!;
  expect(launch.config.pluginAppendSystemPrompt ?? []).toEqual([]);
  expect(launch.context?.paseoTools?.getTool("memory")).toBeUndefined();
  expect(launch.context?.paseoTools?.getTool("session_search")).toBeUndefined();

  const capabilities = await launch.context!.paseoTools!.executeTool("get_capabilities", {});
  const toolList =
    (capabilities.structuredContent as { tools?: { names?: string[] } }).tools?.names ?? [];
  expect(toolList.length).toBeGreaterThan(0);
  expect(toolList).not.toContain("memory");
  expect(toolList).not.toContain("session_search");

  const mcp = await createAgentMcpServer(f.toolDeps(agent.id));
  expect(mcpToolNames(mcp)).not.toContain("memory");
  expect(mcpToolNames(mcp)).not.toContain("session_search");

  expect(readFileSync(join(f.memoryDir, "MEMORY.md"), "utf8")).toBe(
    "Existing note from earlier version.",
  );
});

test("ordinary agent receives memory prompt and tools only when explicitly enabled", async () => {
  const f = setup();
  await f.hostMemory.updateSettings({ memoryEnabled: true, sessionSearchEnabled: true });
  await f.hostMemory.agentWrite("memory", [{ action: "add", content: "Uses pnpm." }]);

  const agent = await f.manager.createAgent(
    {
      provider: "codex",
      cwd: f.workdir,
      title: "OptedIn",
    },
    undefined,
    {},
  );
  const launch = f.client.launches.at(-1)!;
  expect(launch.config.pluginAppendSystemPrompt?.join("\n")).toContain("Uses pnpm.");
  expect(launch.context?.paseoTools?.getTool("memory")).toBeDefined();
  expect(launch.context?.paseoTools?.getTool("session_search")).toBeDefined();

  const mcp = await createAgentMcpServer(f.toolDeps(agent.id));
  expect(mcpToolNames(mcp)).toContain("memory");
  expect(mcpToolNames(mcp)).toContain("session_search");
});

test("a Bot keeps its own memory prompt, tools, and storage when defaults are used", async () => {
  const f = setup();
  await f.hostMemory
    .forBot("scout")
    .agentWrite("memory", [{ action: "add", content: "Scout watches releases." }]);

  const bot = await f.manager.createAgent(
    {
      provider: "codex",
      cwd: f.workdir,
      title: "Scout",
    },
    undefined,
    {
      labels: {
        [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
          version: 1,
          dotId: "scout",
          name: "Scout",
          instructions: "Watch releases.",
          createdAt: 1,
        }),
      },
    },
  );
  const launch = f.client.launches.at(-1)!;
  const appended = launch.config.pluginAppendSystemPrompt?.join("\n") ?? "";
  expect(appended).toContain("yours alone as this Bot");
  expect(appended).toContain("Scout watches releases.");
  expect(launch.context?.paseoTools?.getTool("memory")).toBeDefined();
  expect(launch.context?.paseoTools?.getTool("session_search")).toBeDefined();

  const mcp = await createAgentMcpServer(f.toolDeps(bot.id));
  expect(mcpToolNames(mcp)).toContain("memory");
  expect(mcpToolNames(mcp)).toContain("session_search");

  await launch.context!.paseoTools!.executeTool("memory", {
    target: "memory",
    action: "add",
    content: "Scout saved this.",
  });
  expect((await f.hostMemory.forBot("scout").state()).stores[0].entries).toEqual([
    "Scout watches releases.",
    "Scout saved this.",
  ]);
  expect((await f.hostMemory.state()).stores[0].entries).toEqual([]);
});

test("every Bot chat of the owner gets the shared facts, however it was started", async () => {
  const f = setup();
  f.manager.setOwnerBotPrompt(async () => "Shared: likes metric.");
  const prompt = () => f.client.launches.at(-1)!.config.pluginAppendSystemPrompt?.join("\n") ?? "";
  const create = (labels?: Record<string, string>, agentId?: string) =>
    f.manager.createAgent({ provider: "codex", cwd: f.workdir }, agentId, { labels });

  await create();
  expect(prompt()).not.toContain("Shared:");

  // Created by an agent: the chat carries the Bot label.
  const descriptor = {
    version: 1,
    dotId: "scout",
    name: "S",
    instructions: "Watch.",
    createdAt: 1,
  };
  await create({ [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) });
  expect(prompt()).toContain("Shared: likes metric.");

  // Started in the app: only announced before creation.
  const agentId = randomUUID();
  f.manager.noteBotChat(agentId, "scout");
  await create(undefined, agentId);
  expect(prompt()).toContain("Shared: likes metric.");
});

for (const specialist of [false, true]) {
  test(`native and MCP catalogs agree on Bot browser visibility (specialist=${specialist})`, async () => {
    const f = setup(specialist);
    const agent = await f.manager.createAgent({ provider: "codex", cwd: f.workdir }, undefined, {});
    const native = f.client.launches.at(-1)!.context!.paseoTools!;
    const mcp = await createAgentMcpServer(f.toolDeps(agent.id));
    const nativeNames = [...native.tools.keys()].filter((name) => name.startsWith("bot_browser_"));
    const mcpNames = mcpToolNames(mcp).filter((name) => name.startsWith("bot_browser_"));
    expect(nativeNames).toEqual(mcpNames);
    expect(nativeNames.length > 0).toBe(specialist);
    expect(native.getTool("memory")).toBeUndefined();
    if (!specialist) {
      await expect(native.executeTool("bot_browser_snapshot", {})).rejects.toMatchObject({
        code: "BOT_COMPUTER_DENIED",
      });
    }
  });
}
