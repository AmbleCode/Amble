import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { removeOrphanBrowserProfilePartitions } from "./orphan-cleanup.js";

const KEPT = "11111111-1111-4111-8111-111111111111";
const ORPHAN = "22222222-2222-4222-8222-222222222222";
const ORPHAN_UPPER = "33333333-3333-4333-8333-333333333333";

async function withPartitions(run: (dir: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "amble-orphan-test-"));
  if (!root.startsWith(join(tmpdir(), "amble-orphan-test-"))) throw new Error("unsafe cleanup");
  try {
    const dir = join(root, "Partitions");
    await mkdir(dir);
    await run(dir);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function seed(dir: string, name: string) {
  await mkdir(join(dir, name, "Network"), { recursive: true });
  await writeFile(join(dir, name, "Network", "Cookies"), "synthetic");
}

describe("orphan browser profile partition cleanup", () => {
  it("removes uncatalogued named-profile directories and keeps everything else", async () => {
    await withPartitions(async (dir) => {
      await seed(dir, `amble-browser-profile-${KEPT}`);
      await seed(dir, `amble-browser-profile-${ORPHAN}`);
      await seed(dir, `amble-browser-profile-${ORPHAN_UPPER.toUpperCase()}`);
      await seed(dir, "paseo-browser");
      await seed(dir, "amble-browser-profile-not-a-uuid");
      await seed(dir, "other-feature");
      await seed(dir, `paseo-browser-host-${"a".repeat(16)}-profile-${KEPT}`);
      await seed(dir, `paseo-browser-host-${"a".repeat(16)}-profile-${ORPHAN}`);
      await writeFile(
        join(dir, `amble-browser-profile-${"4".repeat(8)}-4444-4444-8444-444444444444`),
        "file",
      );

      const removed = await removeOrphanBrowserProfilePartitions(dir, new Set(["default", KEPT]));

      expect(removed).toBe(3);
      expect((await readdir(dir)).sort()).toEqual(
        [
          `amble-browser-profile-${KEPT}`,
          `amble-browser-profile-${"4".repeat(8)}-4444-4444-8444-444444444444`,
          "amble-browser-profile-not-a-uuid",
          "other-feature",
          "paseo-browser",
          `paseo-browser-host-${"a".repeat(16)}-profile-${KEPT}`,
        ].sort(),
      );
      expect(await readdir(join(dir, `amble-browser-profile-${KEPT}`, "Network"))).toEqual([
        "Cookies",
      ]);
    });
  });

  it("matches catalogued ids case-insensitively and tolerates a missing directory", async () => {
    await withPartitions(async (dir) => {
      await seed(dir, `amble-browser-profile-${KEPT.toUpperCase()}`);
      expect(await removeOrphanBrowserProfilePartitions(dir, new Set([KEPT]))).toBe(0);
      expect(await readdir(dir)).toHaveLength(1);
      expect(await removeOrphanBrowserProfilePartitions(join(dir, "missing"), new Set())).toBe(0);
    });
  });

  it("also cleans partitions named before the rename and keeps catalogued ones", async () => {
    await withPartitions(async (dir) => {
      await seed(dir, `lyre-browser-profile-${KEPT}`);
      await seed(dir, `lyre-browser-profile-${ORPHAN}`);
      expect(await removeOrphanBrowserProfilePartitions(dir, new Set(["default", KEPT]))).toBe(1);
      expect(await readdir(dir)).toEqual([`lyre-browser-profile-${KEPT}`]);
    });
  });
});
