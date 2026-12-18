import { expect, test } from "vitest";
import type { Agent } from "@/stores/session-store";
import {
  buildTopLevelAgentActivityBuckets,
  isTopLevelActivityAgent,
  topLevelAgentActivityBucket,
} from "./top-level-agent-activity";

function agent(id: string, extra: Partial<Agent> = {}): Agent {
  return {
    id,
    workspaceId: "ws",
    parentAgentId: undefined,
    archivedAt: null,
    status: "idle",
    turn: { phase: "idle" },
    pendingPermissions: [],
    ...extra,
  } as Agent;
}

test("batch buckets match the existing oracle across nested, archived, orphan and cyclic children", () => {
  const agents = new Map(
    [
      agent("root"),
      agent("second", { requiresAttention: true, attentionReason: "finished" }),
      agent("child", {
        parentAgentId: "root",
        status: "running",
        turn: { phase: "open" } as Agent["turn"],
      }),
      agent("nested", {
        parentAgentId: "child",
        pendingPermissions: [{}] as Agent["pendingPermissions"],
        workspaceId: "other",
      }),
      agent("archived-intermediate", { parentAgentId: "second", archivedAt: new Date(0) }),
      agent("active-descendant", { parentAgentId: "archived-intermediate", status: "error" }),
      agent("archived-child", { parentAgentId: "root", archivedAt: new Date(0), status: "error" }),
      agent("orphan", { parentAgentId: "missing", status: "error" }),
      agent("cycle-a", { parentAgentId: "cycle-b" }),
      agent("cycle-b", { parentAgentId: "cycle-a" }),
      agent("archived-root", { archivedAt: new Date(0) }),
      agent("unplaced", { workspaceId: undefined }),
      agent("project-only", {
        workspaceId: undefined,
        projectPlacement: { projectKey: "project" } as Agent["projectPlacement"],
      }),
    ].map((item) => [item.id, item]),
  );
  const result = buildTopLevelAgentActivityBuckets(agents);
  const expected = new Map(
    [...agents.values()]
      .filter((item) => isTopLevelActivityAgent(item, agents))
      .map((item) => [item.id, topLevelAgentActivityBucket(item, agents)]),
  );
  expect(result).toEqual(expected);
  expect(result.get("root")).toBe("needs_input");
  expect(result.get("second")).toBe("attention");
  const next = new Map(agents);
  next.set("nested", agent("nested", { parentAgentId: "root" }));
  expect(buildTopLevelAgentActivityBuckets(next).get("root")).toBe("running");
  expect(result.get("root")).toBe("needs_input");
});

test("batch aggregation uses two directory traversals instead of a scan for each root", () => {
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
  for (let root = 0; root < 200; root++) {
    agents.set(`root-${root}`, agent(`root-${root}`));
    for (let child = 0; child < 4; child++) {
      const id = `child-${root}-${child}`;
      agents.set(
        id,
        agent(id, {
          parentAgentId: `root-${root}`,
          requiresAttention: child === 0,
          attentionReason: "finished",
        }),
      );
    }
  }
  const expected = new Map<string, string>();
  for (const item of agents.values()) {
    if (isTopLevelActivityAgent(item, agents))
      expected.set(item.id, topLevelAgentActivityBucket(item, agents));
  }
  expect(visits).toBe(201000);
  visits = 0;
  expect(buildTopLevelAgentActivityBuckets(agents)).toEqual(expected);
  expect(visits).toBe(2000);
});

test("a background child does not make its parent look busy", () => {
  const root = agent("root");
  const hidden = agent("hidden", {
    parentAgentId: "root",
    background: true,
    status: "running",
    turn: { phase: "open" } as Agent["turn"],
  });
  const agents = new Map([root, hidden].map((item) => [item.id, item]));

  expect(topLevelAgentActivityBucket(root, agents)).toBe("done");
  expect(buildTopLevelAgentActivityBuckets(agents).get("root")).toBe("done");
});

test("background work counts as running, for a chat and for its parent", () => {
  const agents = new Map(
    [
      agent("own", { backgroundWork: { count: 1 } }),
      agent("parent"),
      agent("child", { parentAgentId: "parent", backgroundWork: { count: 2, runningCount: 1 } }),
      agent("waiting", { backgroundWork: { count: 1, runningCount: 0 } }),
    ].map((item) => [item.id, item]),
  );
  const buckets = buildTopLevelAgentActivityBuckets(agents);
  expect(Object.fromEntries(buckets)).toEqual({
    own: "running",
    parent: "running",
    waiting: "done",
  });
  expect(topLevelAgentActivityBucket(agents.get("parent")!, agents)).toBe("running");
});
