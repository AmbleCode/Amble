import { expect, test } from "vitest";
import type { Agent } from "@/stores/session-store";
import { isTopLevelActivityAgent } from "@/utils/top-level-agent-activity";
import { normalizeWorkspaceOpaqueId } from "@/utils/workspace-identity";
import { buildLibraryConversationTitles } from "./conversation-titles";

function agent(id: string, workspaceId: string, time: number, extra: Partial<Agent> = {}): Agent {
  return {
    id,
    workspaceId,
    title: id,
    lastActivityAt: new Date(time),
    ...extra,
  } as Agent;
}

test("title index retains host scope, normalized IDs, eligibility, raw titles and stable ties", () => {
  const agents = new Map(
    [
      agent("older", "ws", 1),
      agent("first", " ws ", 2, { title: " First title " }),
      agent("tied", "ws", 2),
      agent("blank", "ws", 3, { title: "  " }),
      agent("archived", "ws", 4, { archivedAt: new Date(4) }),
      agent("child", "ws", 5, { parentAgentId: "missing-parent" }),
      agent("project-only", "", 1, {
        projectPlacement: { projectKey: "p" } as Agent["projectPlacement"],
      }),
    ].map((item) => [item.id, item]),
  );
  const placements = [
    { serverId: "a", workspaceId: "ws", workspaceKey: "a:ws" },
    { serverId: "a", workspaceId: "", workspaceKey: "a:empty" },
    { serverId: "b", workspaceId: "ws", workspaceKey: "b:ws" },
    { serverId: "missing", workspaceId: "ws", workspaceKey: "missing:ws" },
  ];
  const result = buildLibraryConversationTitles(placements, [
    { serverId: "a", agents, workspaces: new Map() },
    {
      serverId: "b",
      agents: new Map([["b", agent("Other computer", "ws", 0)]]),
      workspaces: new Map(),
    },
  ]);
  expect([...result]).toEqual([
    ["a:ws", " First title "],
    ["a:empty", "project-only"],
    ["b:ws", "Other computer"],
  ]);
});

test("100 workspace projection visits 1000 agents once with the same result as the previous scan", () => {
  let visits = 0;
  class CountingAgents extends Map<string, Agent> {
    override *values(): MapIterator<Agent> {
      for (const value of super.values()) {
        visits++;
        yield value;
      }
    }
  }
  const agents = new CountingAgents();
  for (let index = 0; index < 1000; index++) {
    const item = agent(`agent-${index}`, `ws-${index % 100}`, Math.floor(index / 2));
    agents.set(item.id, item);
  }
  const placements = Array.from({ length: 100 }, (_, index) => ({
    serverId: "host",
    workspaceId: `ws-${index}`,
    workspaceKey: `host:ws-${index}`,
  }));
  const previous = new Map<string, string>();
  for (const placement of placements) {
    const latest = [...agents.values()]
      .filter(
        (item) =>
          isTopLevelActivityAgent(item, agents) &&
          normalizeWorkspaceOpaqueId(item.workspaceId) ===
            normalizeWorkspaceOpaqueId(placement.workspaceId) &&
          Boolean(item.title?.trim()),
      )
      .sort((left, right) => right.lastActivityAt.getTime() - left.lastActivityAt.getTime())[0];
    if (latest?.title) previous.set(placement.workspaceKey, latest.title);
  }
  expect(visits).toBe(100000);
  visits = 0;
  const result = buildLibraryConversationTitles(placements, [
    { serverId: "host", agents, workspaces: new Map() },
  ]);
  expect(result).toEqual(previous);
  expect(visits).toBe(1000);
});
