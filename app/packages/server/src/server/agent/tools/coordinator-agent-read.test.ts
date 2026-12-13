import { describe, expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createPaseoToolCatalog, type PaseoToolHostDependencies } from "./paseo-tools.js";

const COORDINATOR = "11111111-2222-4333-8444-555555555555";
const MEMBER = "60e57a79-d882-4d07-b00d-692632819cf3";
const OUTSIDER = "ffbb6d96-5f0a-4bea-80d9-6dec5eeba5f9";
const MISSING = "99999999-2222-4333-8444-555555555555";

function fixture(callerAgentId: string, coordinatorScope?: ReadonlySet<string> | null) {
  const known = new Map(
    [COORDINATOR, MEMBER, OUTSIDER].map((id) => [
      id,
      { id, currentModeId: "build", lifecycle: "idle" },
    ]),
  );
  const getAgent = vi.fn((id: string) => known.get(id) ?? null);
  const catalog = createPaseoToolCatalog({
    callerAgentId,
    agentManager: {
      getPluginTools: () => [],
      listAgents: () => [...known.values()],
      getAgent,
      getTimeline: () => [],
      managedAiScreeningOriginForAgent: () => undefined,
    },
    agentStorage: { get: async () => null, listActive: async () => [] },
    providerSnapshotManager: {},
    logger: createTestLogger(),
    botAgentSetups: {
      service: {},
      authorize: async () => true,
      ...(coordinatorScope !== undefined
        ? {
            coordinator: {
              mayRead: async (caller: string, agentId: string) =>
                !coordinatorScope || agentId === caller || coordinatorScope.has(agentId),
            },
          }
        : {}),
    },
  } as unknown as PaseoToolHostDependencies);
  return { catalog, getAgent };
}

describe("a project Coordinator reads status and activity only for its own project", () => {
  const scope = new Set([MEMBER]);

  test("its own project's bot and itself are readable", async () => {
    const f = fixture(COORDINATOR, scope);
    for (const agentId of [MEMBER, COORDINATOR]) {
      const result = (await f.catalog.executeTool("get_agent_activity", { agentId })) as {
        structuredContent: { agentId: string };
      };
      expect(result.structuredContent.agentId).toBe(agentId);
    }
    // The status tool is past the guard: it looked the agent up.
    f.getAgent.mockClear();
    await f.catalog.executeTool("get_agent_status", { agentId: MEMBER }).catch(() => undefined);
    expect(f.getAgent).toHaveBeenCalledWith(MEMBER);
  });

  test("an out-of-project agent is refused exactly like one that does not exist", async () => {
    const f = fixture(COORDINATOR, scope);
    const refusal = async (tool: string, agentId: string) => {
      try {
        await f.catalog.executeTool(tool, { agentId });
        return "allowed";
      } catch (error) {
        return (error as Error).message.replaceAll(agentId, "<id>");
      }
    };
    // Same text for an agent that exists elsewhere and one that never existed.
    for (const tool of ["get_agent_activity", "get_agent_status"]) {
      const outside = await refusal(tool, OUTSIDER);
      const missing = await refusal(tool, MISSING);
      expect(outside).not.toBe("allowed");
      expect(outside).toBe(missing);
    }
    // The guard stops it before any lookup of the outside agent.
    f.getAgent.mockClear();
    await f.catalog.executeTool("get_agent_status", { agentId: OUTSIDER }).catch(() => undefined);
    await f.catalog.executeTool("get_agent_activity", { agentId: OUTSIDER }).catch(() => undefined);
    expect(f.getAgent).not.toHaveBeenCalledWith(OUTSIDER);
  });

  test("an ordinary agent, with or without Coordinator support, is unchanged", async () => {
    for (const f of [fixture(OUTSIDER, null), fixture(OUTSIDER)]) {
      const result = (await f.catalog.executeTool("get_agent_activity", {
        agentId: MEMBER,
      })) as { structuredContent: { agentId: string } };
      expect(result.structuredContent.agentId).toBe(MEMBER);
      await expect(
        f.catalog.executeTool("get_agent_activity", { agentId: MISSING }),
      ).rejects.toThrow();
    }
  });
});
