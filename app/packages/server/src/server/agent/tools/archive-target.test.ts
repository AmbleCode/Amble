import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createPaseoToolCatalog, type PaseoToolHostDependencies } from "./paseo-tools.js";

function fixture(callerAgentId: string | undefined = "child") {
  const entries: Array<[string, Record<string, string>]> = [
    ["root", {}],
    ["child", { "paseo.parent-agent-id": "root" }],
    ["grandchild", { "paseo.parent-agent-id": "child" }],
    ["peer", {}],
  ];
  const records = new Map(
    entries.map(([id, labels]) => [
      id,
      {
        id,
        cwd: "/approved/project",
        workspaceId: "workspace",
        labels,
        lifecycle: "idle",
        internal: false,
        archivedAt: null as string | null,
      },
    ]),
  );
  const storedOnly = new Set<string>();
  const running = new Set<string>();
  const archiveAgent = vi.fn(async (id: string) => {
    const archivedAt = "2026-10-20T21:32:08.000Z";
    records.get(id)!.archivedAt = archivedAt;
    return { archivedAt };
  });
  const archiveSnapshot = vi.fn(async (id: string, archivedAt: string) => {
    const record = records.get(id)!;
    record.archivedAt = archivedAt;
    return record;
  });
  const cancelAgentRun = vi.fn(async () => ({ status: "settled" }));
  const clearAgentAttention = vi.fn(async () => {});
  const getStoredAgent = vi.fn(async (id: string) => records.get(id) ?? null);
  const catalog = createPaseoToolCatalog({
    ...(callerAgentId ? { callerAgentId } : {}),
    agentManager: {
      getPluginTools: () => [],
      listAgents: () => [...records.values()].filter((record) => !storedOnly.has(record.id)),
      getAgent: (id: string) => (storedOnly.has(id) ? null : (records.get(id) ?? null)),
      hasInFlightRun: (id: string) => running.has(id),
      archiveAgent,
      archiveAgentForClient: archiveAgent,
      archiveSnapshot,
      cancelAgentRun,
      clearAgentAttention,
    },
    agentStorage: {
      get: getStoredAgent,
      listActive: async ({ includeArchived = false } = {}) =>
        [...records.values()].filter((record) => includeArchived || !record.archivedAt),
    },
    providerSnapshotManager: {},
    logger: createTestLogger(),
  } as unknown as PaseoToolHostDependencies);
  return {
    catalog,
    records,
    storedOnly,
    running,
    archiveAgent,
    archiveSnapshot,
    cancelAgentRun,
    clearAgentAttention,
    getStoredAgent,
  };
}

test.each([
  ["child", "root", false],
  ["grandchild", "root", false],
  ["grandchild", "child", true],
] as const)(
  "%s cannot archive ancestor %s (stored target=%s)",
  async (caller, target, storedTarget) => {
    const f = fixture(caller);
    f.running.add(target);
    if (storedTarget) f.storedOnly.add(target);
    if (caller === "grandchild" && target === "root") f.storedOnly.add("child");
    await expect(f.catalog.executeTool("archive_agent", { agentId: target })).rejects.toThrow(
      "AGENT_MULTITASK_DISPATCH_INVALID",
    );
    expect(f.records.get(target)?.archivedAt).toBeNull();
    expect(f.archiveAgent).not.toHaveBeenCalled();
    expect(f.archiveSnapshot).not.toHaveBeenCalled();
    expect(f.cancelAgentRun).not.toHaveBeenCalled();
    expect(f.clearAgentAttention).not.toHaveBeenCalled();
  },
);

test.each([
  ["child", "child"],
  ["root", "child"],
  ["child", "peer"],
  [undefined, "root"],
] as const)("%s retains archive of non-ancestor %s", async (caller, target) => {
  const f = fixture(caller ?? "");
  await expect(f.catalog.executeTool("archive_agent", { agentId: target })).resolves.toMatchObject({
    structuredContent: { success: true },
  });
  // The archive is attributed to the agent that asked for it.
  const actor = caller ? [{ actorAgentId: caller }] : [];
  expect(f.archiveAgent).toHaveBeenCalledWith(target, ...actor);
  expect(f.records.get(target)?.archivedAt).toBeTruthy();
});

test("a direct registered handler also refuses archiving its parent", async () => {
  const f = fixture();
  await expect(
    f.catalog.getTool("archive_agent")!.handler({ agentId: "root" }, {}),
  ).rejects.toThrow("AGENT_MULTITASK_DISPATCH_INVALID");
  expect(f.archiveAgent).not.toHaveBeenCalled();
});

test("ancestry changed during a stored read cannot admit a new parent target", async () => {
  const f = fixture("grandchild");
  f.storedOnly.add("child");
  f.getStoredAgent.mockImplementation(async (id) => {
    f.records.get("grandchild")!.labels = { "paseo.parent-agent-id": "peer" };
    return f.records.get(id) ?? null;
  });
  await expect(f.catalog.executeTool("archive_agent", { agentId: "peer" })).rejects.toThrow(
    "AGENT_MULTITASK_DISPATCH_INVALID",
  );
  expect(f.archiveAgent).not.toHaveBeenCalled();
  expect(f.cancelAgentRun).not.toHaveBeenCalled();
});

test.each(["missing", "cycle"] as const)(
  "unresolved %s ancestry cannot dispatch archive",
  async (kind) => {
    const f = fixture();
    f.records.get("child")!.labels = {
      "paseo.parent-agent-id": kind === "cycle" ? "child" : "missing",
    };
    await expect(f.catalog.executeTool("archive_agent", { agentId: "peer" })).rejects.toThrow(
      "AGENT_MULTITASK_DISPATCH_INVALID",
    );
    expect(f.archiveAgent).not.toHaveBeenCalled();
    expect(f.cancelAgentRun).not.toHaveBeenCalled();
  },
);
