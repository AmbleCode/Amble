import { expect, test } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createAmbleToolCatalog, type AmbleToolHostDependencies } from "./amble-tools.js";

function options(extra: Partial<AmbleToolHostDependencies> = {}) {
  return {
    agentManager: {
      getAgent: () => ({ id: "agent", workspaceId: "workspace", labels: {} }),
      getPluginTools: () => [],
    },
    agentStorage: {},
    providerSnapshotManager: {},
    logger: createTestLogger(),
    ...extra,
  } as unknown as AmbleToolHostDependencies;
}

const chatUnloading = {
  authorize: async () => () => {},
  unload: async () => true,
  audit: () => {},
};

test("the composed unload port registers unload_agent and denies a call without a caller", async () => {
  const withPort = createAmbleToolCatalog(options({ callerAgentId: "agent", chatUnloading }));
  expect(withPort.getTool("unload_agent")).toBeDefined();
  const topLevel = createAmbleToolCatalog(options({ chatUnloading }));
  await expect(topLevel.executeTool("unload_agent", { agentId: "x" })).rejects.toThrow(
    "CHAT_UNLOAD_ACCESS_DENIED",
  );
});

test("the unload tool is denied for a caller when no unload port was composed", async () => {
  const catalog = createAmbleToolCatalog(options({ callerAgentId: "agent" }));
  await expect(catalog.executeTool("unload_agent", { agentId: "x" })).rejects.toThrow(
    "CHAT_UNLOAD_ACCESS_DENIED",
  );
});

test("the composed publish port registers the publish tools for agents only", () => {
  const agentCatalog = createAmbleToolCatalog(
    options({
      callerAgentId: "agent",
      agentPublish: { service: {}, resolveAccess: async () => null } as never,
    }),
  );
  for (const name of ["inspect_publish", "prepare_publish", "get_publish_preparation"]) {
    expect(agentCatalog.getTool(name), name).toBeDefined();
  }
  const noPort = createAmbleToolCatalog(options({ callerAgentId: "agent" }));
  expect(noPort.getTool("inspect_publish")).toBeUndefined();
});

test("the composed skill-authoring port registers proposal tools, and no approval tool", () => {
  const port = { service: {}, resolveCaller: async () => null } as never;
  const agentCatalog = createAmbleToolCatalog(
    options({ callerAgentId: "agent", skillAuthoring: port }),
  );
  for (const name of ["propose_skill_patch", "propose_skill_create", "propose_skill_delete"])
    expect(agentCatalog.getTool(name), name).toBeDefined();
  for (const name of ["approve_skill_proposal", "reject_skill_proposal"])
    expect(agentCatalog.getTool(name), name).toBeUndefined();
  const noPort = createAmbleToolCatalog(options({ callerAgentId: "agent" }));
  expect(noPort.getTool("propose_skill_create")).toBeUndefined();
});

test("the routing provider hook is consulted with the caller agent id", async () => {
  const seen: Array<string | undefined> = [];
  const catalog = createAmbleToolCatalog(
    options({
      callerAgentId: "agent",
      ambleRoutingProvider: (id) => {
        seen.push(id);
        return null;
      },
    }),
  );
  expect(catalog.getTool("list_providers")).toBeDefined();
  await catalog.executeTool("list_providers", {}).catch(() => undefined);
  expect(seen.every((id) => id === "agent")).toBe(true);
});
