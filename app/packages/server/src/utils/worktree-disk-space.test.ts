import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  MIN_WORKTREE_FREE_BYTES,
  WorktreeLowDiskSpaceError,
  assertWorktreeDiskSpace,
  type WorktreeDiskSpaceDeps,
} from "./worktree-disk-space.js";

const created: string[] = [];
afterEach(async () => {
  for (const directory of created.splice(0)) await rm(directory, { recursive: true, force: true });
});

async function baseDir() {
  const directory = await mkdtemp(join(tmpdir(), "amble-worktree-disk-"));
  created.push(directory);
  return directory;
}

test("refuses a worktree when the destination volume is nearly full", async () => {
  const base = await baseDir();
  const deps: WorktreeDiskSpaceDeps = {
    stat: async () =>
      ({ isDirectory: () => true }) as Awaited<ReturnType<typeof import("node:fs/promises").stat>>,
    statfs: (async () => ({
      bavail: 10,
      bsize: 1024,
    })) as unknown as WorktreeDiskSpaceDeps["statfs"],
  };
  await expect(
    assertWorktreeDiskSpace({ path: join(base, "new-worktree") }, deps),
  ).rejects.toBeInstanceOf(WorktreeLowDiskSpaceError);
  await expect(assertWorktreeDiskSpace({ path: join(base, "new-worktree") }, deps)).rejects.toThrow(
    /Not enough free disk space.*allowLowDisk/,
  );
});

test("permits an explicit override and healthy volumes", async () => {
  const base = await baseDir();
  const low: WorktreeDiskSpaceDeps = {
    stat: async () =>
      ({ isDirectory: () => true }) as Awaited<ReturnType<typeof import("node:fs/promises").stat>>,
    statfs: (async () => ({
      bavail: 10,
      bsize: 1024,
    })) as unknown as WorktreeDiskSpaceDeps["statfs"],
  };
  await expect(
    assertWorktreeDiskSpace({ path: join(base, "new-worktree"), allowLowDisk: true }, low),
  ).resolves.toBeUndefined();

  const high: WorktreeDiskSpaceDeps = {
    stat: async () =>
      ({ isDirectory: () => true }) as Awaited<ReturnType<typeof import("node:fs/promises").stat>>,
    statfs: (async () => ({
      bavail: Math.ceil(MIN_WORKTREE_FREE_BYTES / 4096) + 1,
      bsize: 4096,
    })) as unknown as WorktreeDiskSpaceDeps["statfs"],
  };
  await expect(
    assertWorktreeDiskSpace({ path: join(base, "new-worktree") }, high),
  ).resolves.toBeUndefined();
});

test("does not block when statfs is unavailable", async () => {
  const base = await baseDir();
  const deps: WorktreeDiskSpaceDeps = {
    stat: async () =>
      ({ isDirectory: () => true }) as Awaited<ReturnType<typeof import("node:fs/promises").stat>>,
    statfs: (async () => {
      throw new Error("statfs unsupported");
    }) as unknown as WorktreeDiskSpaceDeps["statfs"],
  };
  await expect(
    assertWorktreeDiskSpace({ path: join(base, "new-worktree") }, deps),
  ).resolves.toBeUndefined();
});
