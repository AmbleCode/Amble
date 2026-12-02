import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  createPaseoAgentToolManifest,
  createPaseoToolCatalog,
  type PaseoToolHostDependencies,
} from "./paseo-tools.js";

function options(extra: Partial<PaseoToolHostDependencies> = {}) {
  return {
    agentManager: {
      getAgent: () => ({ id: "agent", workspaceId: "workspace", labels: {} }),
      getPluginTools: () => [],
    },
    agentStorage: {},
    providerSnapshotManager: {},
    logger: createTestLogger(),
    ...extra,
  } as unknown as PaseoToolHostDependencies;
}

const AGENT_ONLY = [
  "create_agents",
  "get_multitask_teams",
  "get_orchestration",
  "get_capabilities",
  "peer_audit_list",
  "peer_claim_acquire",
  "peer_claim_list",
  "peer_claim_release",
  "peer_claim_renew",
];

test("an agent-scoped catalog registers the Multitask, orchestration and peer tools", () => {
  const catalog = createPaseoToolCatalog(options({ callerAgentId: "agent" }));
  for (const name of AGENT_ONLY) expect(catalog.getTool(name), name).toBeDefined();
});

test("a top-level catalog does not offer the agent-only team launch", () => {
  const catalog = createPaseoToolCatalog(options());
  expect(catalog.getTool("create_agents")).toBeUndefined();
  expect(catalog.getTool("get_multitask_teams")).toBeUndefined();
  expect(catalog.getTool("get_orchestration")).toBeDefined();
});

test("the provider manifest describes the agent schemas without a caller", () => {
  const manifest = createPaseoAgentToolManifest(options());
  expect(manifest.tools.has("create_agents")).toBe(true);
});

test("create_agents rejects a missing worker list and a non-positive requestedCount", async () => {
  const catalog = createPaseoToolCatalog(options({ callerAgentId: "agent" }));
  await expect(
    catalog.executeTool("create_agents", { requestedCount: 0, workers: [] }),
  ).rejects.toThrow();
  await expect(catalog.executeTool("create_agents", { requestedCount: 2 })).rejects.toThrow();
});

test("create_agents refuses an unbound session before any team is admitted", async () => {
  const getAgent = vi.fn(() => undefined);
  const catalog = createPaseoToolCatalog(
    options({
      callerAgentId: "agent",
      agentManager: { getAgent, getPluginTools: () => [] } as never,
    }),
  );
  await expect(
    catalog.executeTool("create_agents", {
      requestedCount: 1,
      workers: [{ title: "t", initialPrompt: "p", provider: "codex/gpt-5.4" }],
    }),
  ).rejects.toThrow();
});
