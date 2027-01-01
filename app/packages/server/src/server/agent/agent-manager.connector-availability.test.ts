// Per-agent connector availability enforcement: launch stripping + runtime denial on attempted call.
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import { setAgentConnectorAvailability } from "../../features/connections/connectors/index.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import type {
  AgentClient,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "./agent-sdk-types.js";

const HOST_SERVERS: McpServerRegistry = {
  "amble-connector-github": { type: "http", url: "https://api.githubcopilot.com/mcp/" },
  "amble-connector-github--acc-1234abcd": {
    type: "http",
    url: "https://api.githubcopilot.com/mcp/",
  },
  "amble-connector-linear": { type: "http", url: "https://mcp.linear.app/mcp" },
};

async function createHarness() {
  const root = await createTempDir("amble-conn-avail-");
  const previousHome = process.env.AMBLE_HOME;
  process.env.AMBLE_HOME = join(root, "home");
  await mkdir(process.env.AMBLE_HOME, { recursive: true });
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, "agents"), logger);
  const launchedConfigs = new Map<string, AgentSessionConfig>();
  const subscribers = new Map<string, Set<(event: AgentStreamEvent) => void>>();
  const responds = new Map<string, ReturnType<typeof vi.fn>>();

  const client: AgentClient = {
    provider: "codex",
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: true,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
    isAvailable: async () => true,
    createSession: async (config) => {
      const id = randomUUID();
      const subs = new Set<(event: AgentStreamEvent) => void>();
      const respond = vi.fn(async () => {});
      launchedConfigs.set(id, config);
      subscribers.set(id, subs);
      responds.set(id, respond);
      return {
        provider: "codex",
        id,
        capabilities: client.capabilities,
        run: async () => ({ sessionId: id, finalText: "", timeline: [] }),
        startTurn: vi.fn(async () => ({ turnId: randomUUID() })),
        subscribe: (callback) => {
          subs.add(callback);
          return () => subs.delete(callback);
        },
        async *streamHistory() {},
        getRuntimeInfo: async () => ({ provider: "codex", sessionId: id }),
        getAvailableModes: async () => [],
        getCurrentMode: async () => null,
        setMode: vi.fn(async () => {}),
        getPendingPermissions: () => [],
        respondToPermission: respond,
        describePersistence: () => ({ provider: "codex", sessionId: id }),
        interrupt: async () => {},
        close: vi.fn(async () => {}),
      } satisfies AgentSession;
    },
    resumeSession: async () => {
      throw new Error("unused");
    },
  };

  const manager = new AgentManager({ clients: { codex: client }, registry: storage, logger });
  manager.setHostMcpServers(HOST_SERVERS);

  onTestFinished(async () => {
    manager.prepareForShutdown();
    for (const current of manager.listAgents()) await manager.closeAgent(current.id);
    await manager.flushForShutdown();
    if (previousHome === undefined) delete process.env.AMBLE_HOME;
    else process.env.AMBLE_HOME = previousHome;
    await removeTempDir(root);
  });

  const emitPermission = (sessionId: string, request: Record<string, unknown>) => {
    for (const callback of subscribers.get(sessionId) ?? []) {
      callback({
        type: "permission_requested",
        provider: "codex",
        request: {
          provider: "codex",
          kind: "tool",
          actions: [
            { id: "reject", label: "Deny", behavior: "deny" },
            { id: "accept", label: "Allow", behavior: "allow" },
          ],
          ...request,
        } as never,
      });
    }
  };

  return {
    home: process.env.AMBLE_HOME,
    root,
    manager,
    launchedConfigs,
    responds,
    emitPermission,
  };
}

test("switched-off agent is denied on attempted calls to default and extra-account servers while other agent keeps access", async () => {
  const h = await createHarness();
  const agentOff = await h.manager.createAgent({ provider: "codex", cwd: h.root }, undefined, {
    workspaceId: "ws-1",
  });
  const agentOn = await h.manager.createAgent({ provider: "codex", cwd: h.root }, undefined, {
    workspaceId: "ws-1",
  });

  // Switch GitHub off for agentOff AFTER both agents launched.
  expect(setAgentConnectorAvailability(h.home, agentOff.id, "github", false).ok).toBe(true);

  const offSessionId = h.manager.getAgent(agentOff.id)!.session.id;
  const onSessionId = h.manager.getAgent(agentOn.id)!.session.id;

  // Attempted call on default GitHub server -> denied immediately.
  h.emitPermission(offSessionId, { id: "c1", name: "mcp__amble-connector-github__create_issue" });
  await vi.waitFor(() =>
    expect(h.responds.get(offSessionId)).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ behavior: "deny" }),
    ),
  );
  // Attempted call on extra GitHub account server -> denied immediately.
  h.emitPermission(offSessionId, {
    id: "c2",
    name: "mcp__amble-connector-github--acc-1234abcd__delete_repo",
  });
  await vi.waitFor(() =>
    expect(h.responds.get(offSessionId)).toHaveBeenCalledWith(
      "c2",
      expect.objectContaining({ behavior: "deny" }),
    ),
  );
  expect(h.manager.getAgent(agentOff.id)?.pendingPermissions.size).toBe(0);

  // Other agent keeps GitHub access (request reaches pendingPermissions instead of auto-deny).
  h.emitPermission(onSessionId, { id: "c3", name: "mcp__amble-connector-github__list_issues" });
  await vi.waitFor(() => expect(h.manager.getAgent(agentOn.id)?.pendingPermissions.size).toBe(1));
  expect(h.responds.get(onSessionId)).not.toHaveBeenCalled();

  // Attempted call to Linear (not disabled) on agentOff is still allowed to prompt normally.
  h.emitPermission(offSessionId, { id: "c4", name: "mcp__amble-connector-linear__list_issues" });
  await vi.waitFor(() => expect(h.manager.getAgent(agentOff.id)?.pendingPermissions.size).toBe(1));
});

test("reloading or creating an agent with an unreadable availability file strips all connector servers", async () => {
  const h = await createHarness();
  await mkdir(join(h.home, "connectors"), { recursive: true });
  await writeFile(join(h.home, "connectors", "agent-availability.json"), "{corrupt", "utf8");

  const agent = await h.manager.createAgent({ provider: "codex", cwd: h.root }, undefined, {
    workspaceId: "ws-1",
  });
  const sessionId = h.manager.getAgent(agent.id)!.session.id;
  const launched = h.launchedConfigs.get(sessionId);
  expect(launched?.mcpServers?.["amble-connector-github"]).toBeUndefined();
  expect(launched?.mcpServers?.["amble-connector-github--acc-1234abcd"]).toBeUndefined();
  expect(launched?.mcpServers?.["amble-connector-linear"]).toBeUndefined();
});

test("launch strips only the disabled connector servers for that agent and keeps other connectors", async () => {
  const h = await createHarness();
  const agent = await h.manager.createAgent({ provider: "codex", cwd: h.root }, undefined, {
    workspaceId: "ws-1",
  });
  const firstSession = h.manager.getAgent(agent.id)!.session.id;
  expect(h.launchedConfigs.get(firstSession)?.mcpServers?.["amble-connector-github"]).toBeDefined();
  expect(
    h.launchedConfigs.get(firstSession)?.mcpServers?.["amble-connector-github--acc-1234abcd"],
  ).toBeDefined();
  expect(h.launchedConfigs.get(firstSession)?.mcpServers?.["amble-connector-linear"]).toBeDefined();

  // Disable GitHub for this agent and verify resolveProviderLaunchConfig strips both GitHub accounts only.
  expect(setAgentConnectorAvailability(h.home, agent.id, "github", false).ok).toBe(true);
  const resolved = (
    h.manager as unknown as {
      resolveProviderLaunchConfig(
        config: AgentSessionConfig,
        context: { agentId?: string; paseoTools?: boolean },
        delivery: string,
        owner: unknown,
      ): AgentSessionConfig;
    }
  ).resolveProviderLaunchConfig(
    { provider: "codex", cwd: h.root },
    { agentId: agent.id },
    "none",
    undefined,
  );
  expect(resolved.mcpServers?.["amble-connector-github"]).toBeUndefined();
  expect(resolved.mcpServers?.["amble-connector-github--acc-1234abcd"]).toBeUndefined();
  expect(resolved.mcpServers?.["amble-connector-linear"]).toBeDefined();
});
