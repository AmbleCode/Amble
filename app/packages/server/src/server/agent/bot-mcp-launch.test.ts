import { expect, test, vi } from "vitest";
import { AgentManager } from "./agent-manager.js";
import { AgentMcpTokenRegistry } from "./mcp-token-registry.js";
import { declareExternalMcpServers } from "../../features/mcp/mcp-servers/index.js";
import type { AgentLaunchContext, AgentSession, AgentSessionConfig } from "./agent-sdk-types.js";

/** Exercise the actual manager preparation/registration seams without constructing a host. */
function fixture(managed: (id: string) => Promise<boolean>) {
  const manager = Object.create(AgentManager.prototype) as AgentManager;
  Object.assign(manager, {
    agents: new Map(),
    managerCoordinatorProfiles: new Map(),
    openSessions: new Set(),
    providerDefinitions: new Map(),
    clients: new Map([["claude", { assertNativeMcpIsolation: vi.fn() }]]),
    normalizeConfig: async (config: AgentSessionConfig) => config,
    paseoToolsEnabled: true,
    hasActiveVoiceTools: () => false,
    resolvePaseoToolPolicy: () => ({ enabled: true }),
    isRemoteModelProvider: () => false,
    appendSystemPrompt: "",
    mcpBaseUrl: "http://localhost/_internal/mcp/agents",
    mcpTokenRegistry: new AgentMcpTokenRegistry(),
    mcpSocketPath: null,
    closeUnregisteredSession: vi.fn(async (session: AgentSession) => session.close()),
  });
  manager.setHostMcpServers({ host: { type: "stdio", command: "existing-host" } });
  manager.setBotSlackToolProfileAuthority(async () => false);
  manager.setBotNativeMcpAuthority(managed);
  return manager as unknown as Pick<AgentManager, "isBotNativeMcpSuppressed"> & {
    prepareSessionConfig(
      config: AgentSessionConfig,
      id: string,
    ): Promise<{ storedConfig: AgentSessionConfig; launchConfig: AgentSessionConfig }>;
    resolveProviderLaunchConfig(
      config: AgentSessionConfig,
      context: AgentLaunchContext,
      paseoToolsDelivery: "none" | "native" | "http",
      owner: undefined,
    ): AgentSessionConfig;
    requireExternalMcpSupport(session: AgentSession, config: AgentSessionConfig): Promise<void>;
    clients: Map<
      string,
      { assertNativeMcpIsolation?: () => void; createSession?: unknown; resumeSession?: unknown }
    >;
    agents: Map<string, { session: AgentSession }>;
  };
}

test("manager filters host/custom/profile MCP before reserved injection and preserves persisted configuration", async () => {
  const manager = fixture(async (id) => id === "managed");
  const original: AgentSessionConfig = {
    provider: "claude",
    cwd: "/missing-bot-fixture",
    mcpServers: {
      profile: { type: "stdio", command: "existing-profile" },
      lyre: { type: "http", url: "https://untrusted.example/mcp" },
    },
  };
  // The create/resume entry points declare current explicit choices before preparation.
  declareExternalMcpServers(original.mcpServers);
  const prepared = await manager.prepareSessionConfig(original, "managed");
  // Preparation drops every saved, host and plugin server; the daemon's own server joins per launch.
  expect(Object.keys(prepared.launchConfig.mcpServers ?? {})).toEqual([]);
  expect(prepared.storedConfig.mcpServers).toEqual(original.mcpServers);
  const context: AgentLaunchContext = { agentId: "managed" };
  const resolvedManaged = manager.resolveProviderLaunchConfig(
    prepared.launchConfig,
    context,
    "http",
    undefined,
  );
  expect(context.mcpIsolation).toBe("amble-only");
  expect(Object.keys(resolvedManaged.mcpServers ?? {})).toEqual(["amble"]);
  expect(resolvedManaged.mcpServers?.amble).toMatchObject({
    type: "http",
    url: "http://localhost/_internal/mcp/agents",
  });
  const ordinary = await manager.prepareSessionConfig(original, "ordinary");
  const ordinaryContext: AgentLaunchContext = { agentId: "ordinary" };
  // Host MCP servers are merged when the provider launch config is resolved, not at preparation.
  const resolvedOrdinary = manager.resolveProviderLaunchConfig(
    ordinary.launchConfig,
    ordinaryContext,
    "http",
    undefined,
  );
  expect(Object.keys(resolvedOrdinary.mcpServers ?? {}).sort()).toEqual([
    "amble",
    "host",
    "lyre",
    "profile",
  ]);
  expect(ordinaryContext.mcpIsolation).toBeUndefined();
});

test("manager rejects unsupported native registration and only attests its current live qualified session", async () => {
  const manager = fixture(async () => true);
  const { launchConfig } = await manager.prepareSessionConfig(
    { provider: "claude", cwd: "/missing-bot-fixture" },
    "managed",
  );
  const close = vi.fn(async () => {});
  const unsupported = {
    close,
    capabilities: { supportsMcpServers: true },
  } as unknown as AgentSession;
  await expect(manager.requireExternalMcpSupport(unsupported, launchConfig)).rejects.toThrow(
    "BOT_CONNECTIONS_PROVIDER_UNSUPPORTED",
  );
  expect(close).toHaveBeenCalledOnce();
  const verify = vi.fn(async () => true);
  const session = {
    close,
    capabilities: { supportsMcpServers: true },
    verifyNativeMcpIsolation: verify,
  } as unknown as AgentSession;
  await manager.requireExternalMcpSupport(session, launchConfig);
  manager.agents.set("managed", { session });
  expect(await manager.isBotNativeMcpSuppressed("managed")).toBe(true);
  verify.mockResolvedValue(false);
  expect(await manager.isBotNativeMcpSuppressed("managed")).toBe(false);
  verify.mockResolvedValue(true);
  manager.agents.set("managed", { session: unsupported });
  expect(await manager.isBotNativeMcpSuppressed("managed")).toBe(false);
});

test("corrupt host reservation denies actual manager preparation before provider context creation", async () => {
  const manager = fixture(async () => {
    throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
  });
  await expect(
    manager.prepareSessionConfig({ provider: "claude", cwd: "/missing-bot-fixture" }, "managed"),
  ).rejects.toThrow("BOT_CONNECTIONS_UNAVAILABLE");
});

test("managed unsupported adapters are rejected by common preparation before any create/resume factory", async () => {
  const manager = fixture(async (id) => id === "managed");
  const createSession = vi.fn();
  const resumeSession = vi.fn();
  manager.clients.set("pi", { createSession, resumeSession });
  await expect(
    manager.prepareSessionConfig({ provider: "pi", cwd: "/missing-bot-fixture" }, "managed"),
  ).rejects.toThrow("BOT_CONNECTIONS_PROVIDER_UNSUPPORTED");
  expect(createSession).not.toHaveBeenCalled();
  expect(resumeSession).not.toHaveBeenCalled();
  await expect(
    manager.prepareSessionConfig({ provider: "pi", cwd: "/missing-bot-fixture" }, "ordinary"),
  ).resolves.toHaveProperty("launchConfig");
});
