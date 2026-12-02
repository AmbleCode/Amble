import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createPaseoToolCatalog, type PaseoToolHostDependencies } from "./paseo-tools.js";

function fixture(managed: () => Promise<boolean>) {
  const createAgent = vi.fn();
  const getAgent = vi.fn(() => ({ id: "parent", workspaceId: "workspace" }));
  const requestAgent = vi.fn(async () => ({ status: "ok" }));
  const catalog = createPaseoToolCatalog({
    callerAgentId: "parent",
    agentManager: { createAgent, getAgent, getPluginTools: () => [] },
    agentStorage: {},
    providerSnapshotManager: {},
    logger: createTestLogger(),
    crossHostAgentBridge: { requestAgent },
    songConnections: { service: { isManaged: managed }, resolveAccess: async () => null },
    songAgentSetups: {},
  } as unknown as PaseoToolHostDependencies);
  return { catalog, createAgent, getAgent, requestAgent };
}

test.each([
  "create_agent",
  "create_bot",
  "create_agents",
  "cross_host_agent",
  "get_agent_activity",
])(
  "managed parent cannot reach %s dispatch through the actual registered gateway handler",
  async (name) => {
    const f = fixture(async () => true);
    f.getAgent.mockClear();
    const tool = f.catalog.getTool(name);
    expect(tool).toBeDefined();
    await expect(tool!.handler({ agentId: "ordinary-other" }, {})).rejects.toThrow(
      "SONG_CONNECTIONS_DELEGATION_UNAVAILABLE",
    );
    expect(f.createAgent).not.toHaveBeenCalled();
    expect(f.getAgent).not.toHaveBeenCalled();
    expect(f.requestAgent).not.toHaveBeenCalled();
  },
);

test("normal callers retain caller-bound cross-computer discovery through executeTool", async () => {
  const f = fixture(async () => false);
  await f.catalog.executeTool("cross_host_agent", { operation: "discover" });
  expect(f.requestAgent).toHaveBeenCalledWith(expect.objectContaining({ operation: "discover" }), {
    agentId: "parent",
    workspaceId: "workspace",
  });
});

test("unreadable managed authority denies dispatch without starting child or remote work", async () => {
  const f = fixture(async () => {
    throw new Error("SONG_CONNECTIONS_UNAVAILABLE");
  });
  await expect(
    f.catalog.executeTool("cross_host_agent", { operation: "discover" }),
  ).rejects.toThrow("SONG_CONNECTIONS_UNAVAILABLE");
  expect(f.createAgent).not.toHaveBeenCalled();
  expect(f.requestAgent).not.toHaveBeenCalled();
});
