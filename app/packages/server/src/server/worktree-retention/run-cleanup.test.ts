import { describe, expect, it, vi } from "vitest";

import type { ManagedWorktreeForCleanup } from "./planner.js";
import { runWorktreeCleanup, type WorktreeCleanupDeps } from "./run-cleanup.js";
import { DEFAULT_WORKTREE_RETENTION_SETTINGS } from "./settings.js";

function managed(path: string, lastUsedAt: number, live = false): ManagedWorktreeForCleanup {
  return { path, lastUsedAt, ownedByLiveChat: live, isCwdOfRunningAgentOrTerminal: false };
}

function makeDeps(
  worktrees: ManagedWorktreeForCleanup[],
  overrides: Partial<WorktreeCleanupDeps> = {},
  settings: Partial<typeof DEFAULT_WORKTREE_RETENTION_SETTINGS> = {},
) {
  const removeWorktree = vi.fn(async (_path: string) => ({ removed: true }));
  const deps: WorktreeCleanupDeps = {
    getSettings: () => ({ ...DEFAULT_WORKTREE_RETENTION_SETTINGS, autoCleanup: true, ...settings }),
    listManagedWorktrees: async () => worktrees,
    isAmbleOwned: async () => true,
    removeWorktree,
    ...overrides,
  };
  return { deps, removeWorktree };
}

describe("runWorktreeCleanup", () => {
  it("does nothing when automatic cleanup is off, which is the default", async () => {
    const listManagedWorktrees = vi.fn(async () => [managed("a", 1), managed("b", 2)]);
    const { deps, removeWorktree } = makeDeps([], {
      listManagedWorktrees,
      getSettings: () => DEFAULT_WORKTREE_RETENTION_SETTINGS,
    });
    const result = await runWorktreeCleanup(deps);
    expect(result).toEqual({ ran: false, removed: [], skipped: [] });
    expect(listManagedWorktrees).not.toHaveBeenCalled();
    expect(removeWorktree).not.toHaveBeenCalled();
  });

  it("removes the oldest above the keep count through the injected removal", async () => {
    const { deps, removeWorktree } = makeDeps(
      [managed("new", 3), managed("old", 1), managed("mid", 2)],
      {},
      { keepCount: 2 },
    );
    const result = await runWorktreeCleanup(deps);
    expect(removeWorktree).toHaveBeenCalledTimes(1);
    expect(removeWorktree).toHaveBeenCalledWith("old");
    expect(result.removed).toEqual(["old"]);
  });

  it("never touches a worktree Amble did not create, but still counts only owned ones", async () => {
    const { deps, removeWorktree } = makeDeps(
      [managed("mine-new", 3), managed("foreign", 1), managed("mine-old", 2)],
      { isAmbleOwned: async (path) => path !== "foreign" },
      { keepCount: 1 },
    );
    const result = await runWorktreeCleanup(deps);
    expect(removeWorktree).toHaveBeenCalledTimes(1);
    expect(removeWorktree).toHaveBeenCalledWith("mine-old");
    expect(result.skipped).toContainEqual({ path: "foreign", reason: "not-amble-owned" });
  });

  it("never removes a live-chat worktree and records it", async () => {
    const { deps, removeWorktree } = makeDeps(
      [managed("live", 1, true), managed("b", 2), managed("c", 3)],
      {},
      { keepCount: 1 },
    );
    const result = await runWorktreeCleanup(deps);
    expect(removeWorktree).not.toHaveBeenCalledWith("live");
    expect(result.removed).toEqual(["b", "c"]);
    expect(result.skipped).toContainEqual({ path: "live", reason: "live-chat" });
  });

  it("records a refused removal with its reason and carries on", async () => {
    const removeWorktree = vi.fn(async (path: string) =>
      path === "a"
        ? { removed: false, reason: "The worktree has uncommitted changes." }
        : { removed: true },
    );
    const { deps } = makeDeps(
      [managed("a", 1), managed("b", 2), managed("c", 3)],
      { removeWorktree },
      {
        keepCount: 1,
      },
    );
    const result = await runWorktreeCleanup(deps);
    expect(result.removed).toEqual(["b"]);
    expect(result.skipped).toContainEqual({
      path: "a",
      reason: { blocked: "The worktree has uncommitted changes." },
    });
  });

  it("skips a worktree the blocker check names, without removing it", async () => {
    const { deps, removeWorktree } = makeDeps(
      [managed("a", 1), managed("b", 2)],
      { findBlocker: async () => "The worktree holds ignored local files." },
      { keepCount: 1 },
    );
    const result = await runWorktreeCleanup(deps);
    expect(removeWorktree).not.toHaveBeenCalled();
    expect(result.skipped).toContainEqual({
      path: "a",
      reason: { blocked: "The worktree holds ignored local files." },
    });
  });

  it("records a thrown removal and continues", async () => {
    const removeWorktree = vi.fn(async (path: string) => {
      if (path === "a") throw new Error("boom");
      return { removed: true };
    });
    const { deps } = makeDeps(
      [managed("a", 1), managed("b", 2), managed("c", 3)],
      { removeWorktree },
      {
        keepCount: 1,
      },
    );
    const result = await runWorktreeCleanup(deps);
    expect(result.removed).toEqual(["b"]);
    expect(result.skipped).toContainEqual({ path: "a", reason: { blocked: "boom" } });
  });
});
