import { describe, expect, it } from "vitest";
import { buildActivityHeadline } from "./headline";
import { groupActivitySections, type ActivityItem, type ActivityState } from "./model";

const item = (id: string, state: ActivityState): ActivityItem => ({
  key: id,
  serverId: "s",
  agentId: id,
  workspaceId: "w",
  projectId: "p",
  projectName: "P",
  workspaceName: "W",
  title: id,
  state,
  pendingPermissionCount: state === "needs_input" ? 1 : 0,
  lastError: null,
  attentionTimestamp: null,
  taskProgress: null,
});

describe("Activity headline", () => {
  it("counts what needs the person, including failures, then review and working", () => {
    const sections = groupActivitySections([
      item("a", "needs_input"),
      item("b", "failed"),
      item("c", "ready"),
      item("d", "running"),
      item("e", "running"),
    ]);
    expect(buildActivityHeadline(sections, "ready")).toEqual({ needs: 2, review: 1, working: 2 });
  });

  it("says nothing needs the person only once the computers have loaded and nothing is waiting", () => {
    expect(buildActivityHeadline([], "empty")).toEqual({ needs: 0, review: 0, working: 0 });
  });

  it("stays silent while loading, offline, stale or without a computer", () => {
    for (const availability of ["loading", "offline", "stale", "no-hosts"] as const) {
      expect(buildActivityHeadline([], availability)).toBeNull();
      expect(
        buildActivityHeadline(groupActivitySections([item("a", "needs_input")]), availability),
      ).toBeNull();
    }
  });
});
