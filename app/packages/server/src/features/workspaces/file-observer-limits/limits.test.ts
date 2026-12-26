import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createFileObserver } from "../../../server/file-observer/index.js";
import { createNativeRecursiveBackend } from "../../../server/file-observer/internal/native-recursive.js";
import { createManagedObservation } from "../../../server/file-observer/internal/observation.js";
import { createObserverPaths } from "../../../server/file-observer/internal/paths.js";
import {
  computeIgnoreChange,
  fullAuditDeadline,
  isScopedIgnoreBackend,
  retainUnchangedEntries,
  SCAN_DIRECTORY_LIMIT_CODE,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const paths = createObserverPaths(process.platform);

function observe(root: string, maxScanDirectories?: number, ignore: string[] = []) {
  const metrics = createFileObserver().getDiagnostics();
  const events: string[] = [];
  const observation = createManagedObservation({
    root,
    callback: (_error, changes) =>
      events.push(...changes.map((change) => `${change.type} ${change.path}`)),
    options: { ignore },
    paths,
    metrics,
    createBackend: (host) =>
      createNativeRecursiveBackend(
        host,
        paths,
        () => ({ close: () => {}, on: () => {} }),
        maxScanDirectories,
      ),
    onClosed: () => {},
  });
  return { observation, metrics, events };
}

test("a root past the scan limit fails with the diagnostic code", async () => {
  const root = await createTempDir("observer-limit-", { cleanup: "manual" });
  const { observation, metrics } = observe(root, 2);
  try {
    await mkdir(join(root, "a", "b", "c"), { recursive: true });
    await expect(observation.start()).rejects.toThrow(SCAN_DIRECTORY_LIMIT_CODE);
    expect(metrics.directoryLimitFailureCount).toBe(1);
  } finally {
    await observation.close();
    await removeTempDir(root);
  }
});

test("an ignore change is applied without a second full scan", async () => {
  const root = await createTempDir("observer-scoped-", { cleanup: "manual" });
  const build = join(root, "build");
  await mkdir(build);
  await writeFile(join(build, "out.txt"), "x");
  const { observation, metrics, events } = observe(root, undefined, [build]);
  try {
    await observation.start();
    await observation.updateIgnore([]);
    await new Promise((done) => setTimeout(done, 50));
    expect(events).toContain(`create ${join(build, "out.txt")}`);
    await observation.updateIgnore([build]);
    expect(observation.getDiagnostics().nativeTrackedFileCount).toBe(0);
    expect(metrics.fullReconciliationCount).toBe(1);
    expect(metrics.scopedReconciliationCount).toBe(2);
  } finally {
    await observation.close();
    await removeTempDir(root);
  }
});

test("computeIgnoreChange reports only the roots whose state flipped", () => {
  const posix = createObserverPaths("linux");
  const change = computeIgnoreChange({
    previousRoots: ["/r/a", "/r/b", "/r/c"],
    nextRoots: ["/r/b", "/r/c/inner", "/r/d"],
    createMatcher: (roots) => posix.createIgnoreMatcher(roots),
  });
  expect(change.newlyIgnored.sort()).toEqual(["/r/d"]);
  expect(change.unignored.sort()).toEqual(["/r/a", "/r/c"]);
});

test("only backends with the scoped capability are recognized", () => {
  expect(isScopedIgnoreBackend({ updateIgnore: async () => {} })).toBe(false);
  expect(isScopedIgnoreBackend({ updateIgnoreScoped: async () => {} })).toBe(true);
});

test("routine activity audits later than a watcher overflow", () => {
  const input = { now: 0, lastDirtyAt: 0, dirtySince: 0, lastFullAuditAt: 0 };
  expect(fullAuditDeadline({ ...input, overflow: true })).toBe(30_000);
  expect(fullAuditDeadline({ ...input, overflow: false })).toBe(15 * 60_000);
});

test("unchanged directory entries are retained across audits", () => {
  const kept = { directories: new Set<string>(), files: new Set(["a"]) };
  const moved = { directories: new Set<string>(), files: new Set(["b"]) };
  const next = new Map([
    ["same", { directories: new Set<string>(), files: new Set(["a"]) }],
    ["changed", { directories: new Set<string>(), files: new Set(["c"]) }],
  ]);
  retainUnchangedEntries(
    new Map([
      ["same", kept],
      ["changed", moved],
    ]),
    next,
  );
  expect(next.get("same")).toBe(kept);
  expect(next.get("changed")).not.toBe(moved);
});
