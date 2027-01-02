import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  listManagedWorktrees,
  measureDirectorySize,
  type ListManagedWorktreesDependencies,
  type ManagedWorktreeAgentRef,
} from "./list-managed.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const REPO = join(tmpdir(), "amble-list-managed", "repo");
const WT_A = join(tmpdir(), "amble-list-managed", "wt-a");
const WT_B = join(tmpdir(), "amble-list-managed", "wt-b");

function makeDeps(
  overrides: Partial<ListManagedWorktreesDependencies> = {},
  agents: ManagedWorktreeAgentRef[] = [],
): ListManagedWorktreesDependencies {
  return {
    listWorkspaces: async () => [
      { workspaceId: "w-main", cwd: REPO, mainRepoRoot: REPO, displayName: "repo" },
      {
        workspaceId: "w-a",
        cwd: WT_A,
        worktreeRoot: WT_A,
        mainRepoRoot: REPO,
        title: "Fix login",
      },
    ],
    listWorktreesForRepo: async () => [
      { path: REPO, branchName: "main" },
      { path: WT_A, branchName: "feature/a" },
      { path: WT_B, branchName: "feature/b" },
    ],
    listAgents: () => agents,
    listTerminalCwds: () => [],
    checkUnsaved: async () => null,
    checkUncommitted: async () => null,
    getLastUsedAt: async () => Date.parse("2026-12-01T00:00:00.000Z"),
    measureSize: async () => 1234,
    ...overrides,
  };
}

describe("listManagedWorktrees", () => {
  it("lists worktrees but never the main checkout, with an ISO last-used time", async () => {
    const entries = await listManagedWorktrees(makeDeps());
    expect(entries.map((entry) => entry.path).sort()).toEqual([WT_A, WT_B].sort());
    const b = entries.find((entry) => entry.path === WT_B)!;
    expect(b).toMatchObject({
      repoName: "repo",
      branch: "feature/b",
      ownerAgentId: null,
      ownedByLiveChat: false,
      lastUsedAt: "2026-12-01T00:00:00.000Z",
      sizeBytes: 1234,
      removable: true,
      notRemovableReason: null,
    });
  });

  it("marks a worktree with a running chat as owned and not removable", async () => {
    const entries = await listManagedWorktrees(
      makeDeps({}, [{ id: "agent-1", cwd: WT_A, workspaceId: "w-a", lifecycle: "running" }]),
    );
    const a = entries.find((entry) => entry.path === WT_A)!;
    expect(a.ownedByLiveChat).toBe(true);
    expect(a.ownerAgentId).toBe("agent-1");
    expect(a.ownerWorkspaceId).toBe("w-a");
    expect(a.ownerTitle).toBe("Fix login");
    expect(a.removable).toBe(false);
    expect(a.notRemovableReason).toBe("A chat is running in it");
  });

  it("protects an idle live chat, but not a closed one", async () => {
    const idle = await listManagedWorktrees(
      makeDeps({}, [{ id: "agent-2", cwd: WT_B, lifecycle: "idle" }]),
    );
    expect(idle.find((entry) => entry.path === WT_B)).toMatchObject({
      ownedByLiveChat: true,
      removable: false,
    });
    const closed = await listManagedWorktrees(
      makeDeps({}, [{ id: "agent-2", cwd: WT_B, lifecycle: "closed" }]),
    );
    expect(closed.find((entry) => entry.path === WT_B)).toMatchObject({
      ownedByLiveChat: false,
      removable: true,
    });
  });

  it("refuses when a terminal is open inside the worktree", async () => {
    const entries = await listManagedWorktrees(
      makeDeps({ listTerminalCwds: () => [join(WT_B, "src")] }),
    );
    expect(entries.find((entry) => entry.path === WT_B)).toMatchObject({
      removable: false,
      notRemovableReason: "A terminal is open in it",
    });
  });

  it("refuses uncommitted changes and unsaved work with a reason", async () => {
    const entries = await listManagedWorktrees(
      makeDeps({
        checkUncommitted: async (path) => (path === WT_A ? "It has 2 uncommitted changes" : null),
        checkUnsaved: async (path) =>
          path === WT_B ? "The worktree has commits that are not pushed." : null,
      }),
    );
    expect(entries.find((entry) => entry.path === WT_A)?.notRemovableReason).toBe(
      "It has 2 uncommitted changes",
    );
    expect(entries.find((entry) => entry.path === WT_B)?.notRemovableReason).toBe(
      "The worktree has commits that are not pushed.",
    );
  });

  it("protects a saved chat that is not loaded", async () => {
    const entries = await listManagedWorktrees(
      makeDeps({ listAgents: async () => [{ id: "a", cwd: WT_B, lifecycle: "saved" }] }),
    );
    expect(entries.find((entry) => entry.path === WT_B)).toMatchObject({
      ownedByLiveChat: true,
      removable: false,
    });
  });

  it("returns null size when measuring fails or the overall budget is spent", async () => {
    const failing = await listManagedWorktrees(
      makeDeps({
        measureSize: async () => {
          throw new Error("boom");
        },
      }),
    );
    expect(failing.every((entry) => entry.sizeBytes === null)).toBe(true);

    let clock = 0;
    const spent = await listManagedWorktrees(
      makeDeps({
        now: () => clock,
        totalSizeBudgetMs: 10,
        measureSize: async () => {
          clock += 100;
          return 5;
        },
      }),
    );
    expect(spent.map((entry) => entry.sizeBytes)).toEqual([5, null]);
  });

  it("does not spend the size budget while Git checks run", async () => {
    let clock = 0;
    const entries = await listManagedWorktrees(
      makeDeps({
        now: () => clock,
        totalSizeBudgetMs: 10,
        checkUnsaved: async () => {
          clock += 1_000;
          return null;
        },
      }),
    );
    expect(entries.some((entry) => entry.sizeBytes === 1234)).toBe(true);
  });

  it("checks several worktrees at once, so slow Git does not add up", async () => {
    let running = 0;
    let peak = 0;
    await listManagedWorktrees(
      makeDeps({
        checkUnsaved: async () => {
          peak = Math.max(peak, ++running);
          await new Promise((done) => setTimeout(done, 20));
          running -= 1;
          return null;
        },
      }),
    );
    expect(peak).toBe(2);
  });

  it("checks only the worktree a removal asks about", async () => {
    const checked: string[] = [];
    const entries = await listManagedWorktrees(
      makeDeps({
        onlyPath: WT_B,
        checkUnsaved: async (path) => {
          checked.push(path);
          return null;
        },
      }),
    );
    expect(entries.map((entry) => entry.path)).toEqual([WT_B]);
    expect(checked).toEqual([WT_B]);
  });

  it("asks a repository once, however many of its checkouts are workspaces", async () => {
    const asked: string[] = [];
    await listManagedWorktrees(
      makeDeps({
        listWorkspaces: async () => [
          { workspaceId: "w-main", cwd: REPO },
          { workspaceId: "w-a", cwd: WT_A },
        ],
        findCommonGitDir: async () => join(REPO, ".git"),
        listWorktreesForRepo: async (root) => {
          asked.push(root);
          return [{ path: WT_A }];
        },
      }),
    );
    expect(asked).toEqual([REPO]);
  });

  it("reports a repository that fails instead of claiming there are no worktrees", async () => {
    await expect(
      listManagedWorktrees(
        makeDeps({
          findCommonGitDir: async () => join(REPO, ".git"),
          listWorktreesForRepo: async () => {
            throw new Error("git timed out");
          },
        }),
      ),
    ).rejects.toThrow("git timed out");
  });

  it("skips a folder that is not a repository", async () => {
    const entries = await listManagedWorktrees(
      makeDeps({
        listWorktreesForRepo: async () => {
          throw new Error("not a repository");
        },
      }),
    );
    expect(entries).toEqual([]);
  });
});

describe("measureDirectorySize", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) removeTempDirSync(root);
  });

  function scratch(): string {
    const root = createTempDirSync("amble-size-");
    roots.push(root);
    return root;
  }

  it("adds up nested files", async () => {
    const root = scratch();
    mkdirSync(join(root, "a", "b"), { recursive: true });
    writeFileSync(join(root, "one.txt"), "12345");
    writeFileSync(join(root, "a", "b", "two.txt"), "123");
    expect(await measureDirectorySize(root)).toBe(8);
  });

  it("does not follow a link that leads outside the directory", async () => {
    const outside = scratch();
    writeFileSync(join(outside, "big.bin"), Buffer.alloc(4096));
    const root = scratch();
    writeFileSync(join(root, "own.txt"), "abc");
    try {
      symlinkSync(outside, join(root, "link"), "junction");
    } catch {
      return; // Linking is not permitted here; nothing to assert.
    }
    expect(await measureDirectorySize(root)).toBe(3);
  });

  it("gives up with null when the entry budget is spent", async () => {
    const root = scratch();
    for (let i = 0; i < 5; i++) writeFileSync(join(root, `f${i}.txt`), "x");
    expect(await measureDirectorySize(root, { maxEntries: 2 })).toBeNull();
  });

  it("gives up with null when the time budget is spent", async () => {
    const root = scratch();
    writeFileSync(join(root, "f.txt"), "x");
    let clock = 0;
    expect(
      await measureDirectorySize(root, {
        maxMs: 5,
        now: () => {
          clock += 10;
          return clock;
        },
      }),
    ).toBeNull();
  });
});
