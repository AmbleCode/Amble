import { describe, expect, it } from "vitest";

import { planWorktreeCleanup, type ManagedWorktreeForCleanup } from "./planner.js";

function worktree(
  path: string,
  lastUsedAt: number | null,
  overrides: Partial<ManagedWorktreeForCleanup> = {},
): ManagedWorktreeForCleanup {
  return {
    path,
    lastUsedAt,
    ownedByLiveChat: false,
    isCwdOfRunningAgentOrTerminal: false,
    ...overrides,
  };
}

describe("planWorktreeCleanup", () => {
  it("removes nothing at or under the limit", () => {
    const worktrees = [worktree("a", 1), worktree("b", 2)];
    expect(planWorktreeCleanup({ worktrees, keepCount: 2 }).remove).toEqual([]);
    expect(planWorktreeCleanup({ worktrees, keepCount: 5 }).remove).toEqual([]);
  });

  it("removes the oldest worktrees above the limit, oldest first", () => {
    const worktrees = [worktree("new", 30), worktree("old", 10), worktree("mid", 20)];
    const plan = planWorktreeCleanup({ worktrees, keepCount: 1 });
    expect(plan.remove.map((entry) => entry.path)).toEqual(["old", "mid"]);
  });

  it("sorts a worktree with no known use time as oldest", () => {
    const worktrees = [worktree("known", 5), worktree("unknown", null)];
    expect(planWorktreeCleanup({ worktrees, keepCount: 1 }).remove.map((w) => w.path)).toEqual([
      "unknown",
    ]);
  });

  it("never removes a worktree owned by a live chat, even over the limit", () => {
    const worktrees = [
      worktree("live-old", 1, { ownedByLiveChat: true }),
      worktree("a", 2),
      worktree("b", 3),
    ];
    const plan = planWorktreeCleanup({ worktrees, keepCount: 1 });
    expect(plan.remove.map((entry) => entry.path)).toEqual(["a", "b"]);
    expect(plan.protected).toEqual([{ path: "live-old", reason: "live-chat" }]);
  });

  it("counts a live-chat worktree toward the limit", () => {
    const worktrees = [worktree("live", 1, { ownedByLiveChat: true }), worktree("a", 2)];
    expect(planWorktreeCleanup({ worktrees, keepCount: 2 }).remove).toEqual([]);
    expect(
      planWorktreeCleanup({ worktrees, keepCount: 1 }).remove.map((entry) => entry.path),
    ).toEqual(["a"]);
  });

  it("never removes a worktree that is the cwd of a running agent or terminal", () => {
    const worktrees = [
      worktree("busy", 1, { isCwdOfRunningAgentOrTerminal: true }),
      worktree("idle", 2),
    ];
    const plan = planWorktreeCleanup({ worktrees, keepCount: 1 });
    expect(plan.remove.map((entry) => entry.path)).toEqual(["idle"]);
    expect(plan.protected).toEqual([{ path: "busy", reason: "in-use" }]);
  });

  it("leaves a just-used worktree, even when older ones are protected", () => {
    const worktrees = [worktree("live", 1, { ownedByLiveChat: true }), worktree("just-made", 100)];
    const plan = planWorktreeCleanup({ worktrees, keepCount: 1, usedSince: 50 });
    expect(plan.remove).toEqual([]);
    expect(plan.protected).toContainEqual({ path: "just-made", reason: "recent" });
  });

  it("does nothing for an invalid keep count", () => {
    const worktrees = [worktree("a", 1), worktree("b", 2)];
    expect(planWorktreeCleanup({ worktrees, keepCount: 0 }).remove).toEqual([]);
    expect(planWorktreeCleanup({ worktrees, keepCount: 1.5 }).remove).toEqual([]);
  });
});
