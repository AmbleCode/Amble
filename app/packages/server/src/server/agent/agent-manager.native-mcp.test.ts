import { expect, test, vi } from "vitest";
import { AgentManager } from "./agent-manager.js";
import type { NativeMcpSession } from "../../features/diagnostics/tool-connection-diagnostics/index.js";

// Structural base: history-only runtimes are tracked as a set of sessions (historySessions), not agent ids.
function fixture() {
  let nativeCurrent = true,
    home = "selected-home";
  const native: NativeMcpSession = {
    runtime: {},
    sessionId: "native",
    current: () => nativeCurrent,
    read: vi.fn(async (_name, check) => {
      check();
      return { status: "connected", authentication: "unknown", reconnect: false };
    }),
  };
  const agent = {
    provider: "claude:selected-account",
    internal: false,
    capabilities: { supportsMcpServers: true },
    config: { provider: "claude:selected-account", cwd: "/project" },
    session: {
      nativeMcpSession: () => native,
      describePersistence: () => ({
        provider: "claude:selected-account",
        sessionId: "native",
        metadata: { claudeHomeKey: home },
      }),
    },
  };
  const agents = new Map([["agent", agent]]),
    clients = new Map([[agent.provider, {}]]),
    historySessions = new Set<unknown>();
  const manager = Object.assign(Object.create(AgentManager.prototype), {
    agents,
    clients,
    historySessions,
    providerDefinitions: new Map([[agent.provider, { derivedFromProviderId: "claude" }]]),
  }) as AgentManager;
  return {
    manager,
    agent,
    clients,
    agents,
    historySessions,
    retire: () => {
      nativeCurrent = false;
    },
    changeHome: () => {
      home = "foreign-home";
    },
  };
}
test("native MCP binding keeps selected account and no runtime is started for history-only/unsupported sessions", () => {
  const f = fixture();
  expect(f.manager.getNativeMcpConnection("agent", "tools")?.provider).toBe(
    "claude:selected-account",
  );
  f.historySessions.add(f.agent.session);
  expect(f.manager.getNativeMcpConnection("agent", "tools")).toBeNull();
  expect(f.manager.getNativeMcpConnection("missing", "tools")).toBeNull();
  f.agent.provider = "pi";
  expect(f.manager.getToolConnectionLaunch("agent", "tools")?.nativeMcpSupported).toBe(false);
  expect(f.manager.getNativeMcpConnection("agent", "tools")).toBeNull();
});
test.each(["native", "home", "client", "config", "session", "history", "cloud"])(
  "native MCP binding retires after %s replacement",
  (change) => {
    const f = fixture(),
      binding = f.manager.getNativeMcpConnection("agent", "tools")!;
    expect(binding.current()).toBe(true);
    if (change === "native") f.retire();
    if (change === "home") f.changeHome();
    if (change === "client") f.clients.set(f.agent.provider, {});
    if (change === "config") f.agent.config.cwd = "/foreign";
    if (change === "session") f.agents.set("agent", { ...f.agent });
    if (change === "history") f.historySessions.add(f.agent.session);
    if (change === "cloud")
      Object.assign(f.manager, {
        cloudRuntimeAdmissionGuard: () => {
          throw new Error("quiescing");
        },
      });
    expect(binding.current()).toBe(false);
  },
);
