import { afterEach, expect, test, vi } from "vitest";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const schedule = vi.hoisted(() => ({
  gate: Promise.resolve(),
  active: 0,
  maximum: 0,
  started: 0,
}));
vi.mock("../../../server/file-explorer/service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../server/file-explorer/service.js")>();
  return {
    ...actual,
    resolveExplorerFilePath: async (input: { root: string; relativePath: string }) => {
      if (input.relativePath === ".") return actual.resolveExplorerFilePath(input);
      schedule.started++;
      schedule.active++;
      schedule.maximum = Math.max(schedule.maximum, schedule.active);
      try {
        await schedule.gate;
        return await actual.resolveExplorerFilePath(input);
      } finally {
        schedule.active--;
      }
    },
  };
});
import { assertGitMetadataChildren } from "./metadata-authority.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

test.each([false, true])(
  "metadata IO is bounded and drains before completion (cancel=%s)",
  async (cancel) => {
    const root = await createTempDir("amble-git-scan-scheduling-", { cleanup: "manual" });
    roots.push(root);
    for (let i = 0; i < 24; i++) await writeFile(path.join(root, `file-${i}`), "metadata");
    let release!: () => void;
    schedule.active = schedule.maximum = schedule.started = 0;
    schedule.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controller = new AbortController();
    const scan = assertGitMetadataChildren(root, controller.signal);
    // Attach the rejection handler before cancellation, retaining its real outcome.
    const outcome = scan.then(
      () => "pass",
      (error) => error.code,
    );
    try {
      await vi.waitFor(() => expect(schedule.active).toBeGreaterThan(1));
      expect(schedule.maximum).toBeLessThanOrEqual(8);
      if (cancel) controller.abort();
    } finally {
      release();
    }
    expect(await outcome).toBe(cancel ? "GIT_TOOLS_METADATA_DENIED" : "pass");
    expect(schedule.active).toBe(0);
    expect(schedule.maximum).toBeLessThanOrEqual(8);
    expect(schedule.started).toBe(cancel ? 8 : 24);
  },
);
