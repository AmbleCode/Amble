import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { FileChange, FileObserverCallback } from "../../../server/file-observer/index.js";
import type {
  BackendDiagnostics,
  ObservationBackend,
  ObserverMetrics,
} from "../../../server/file-observer/internal/contracts.js";
import {
  createManagedObservation,
  type ManagedObservation,
} from "../../../server/file-observer/internal/observation.js";
import { MAX_PENDING_EVENTS } from "./index.js";
import {
  createObserverPaths,
  type ObserverPaths,
} from "../../../server/file-observer/internal/paths.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const EVENT_BATCH_DELAY_MS = 10;

const roots = new Set<string>();
const observations = new Set<ManagedObservation>();

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all([...observations].map((observation) => observation.close()));
  observations.clear();
  await Promise.all([...roots].map((root) => removeTempDir(root)));
  roots.clear();
});

test("a write burst is coalesced to a bounded batch and keeps delivering afterwards", async () => {
  const root = await createRoot();
  const ignored = join(root, "node_modules");
  await mkdir(ignored);
  const paths = createObserverPaths(process.platform);
  const deliveries: FileChange[][] = [];
  const observation = createObservation({
    root,
    paths,
    callback: (error, events) => {
      expect(error).toBeNull();
      deliveries.push(events);
    },
  });
  vi.useFakeTimers();
  await observation.start();

  // A tree-wide write: more distinct paths than the batch can hold, all queued
  // inside one flush window, plus a burst below an excluded root that must
  // never be queued at all.
  const burst = MAX_PENDING_EVENTS + 1_000;
  for (let index = 0; index < burst; index += 1) {
    observation.queueEvent("create", join(root, "src", `module-${index}.ts`));
  }
  for (let index = 0; index < 100; index += 1) {
    observation.queueEvent("create", join(ignored, `dependency-${index}`, "index.js"));
  }
  await vi.advanceTimersByTimeAsync(EVENT_BATCH_DELAY_MS * 2);

  // Bounded, and the excluded subtree contributes nothing.
  expect(deliveries).toHaveLength(1);
  expect(deliveries[0]).toHaveLength(MAX_PENDING_EVENTS);
  expect(deliveries[0]?.filter((event) => paths.isInside(ignored, event.path))).toEqual([]);
  expect(observation.getDiagnostics().pendingEventCount).toBe(0);

  // The bound drops new paths, never the queue itself: a later edit is still
  // delivered, so the observation cannot wedge into permanent silence.
  const laterPath = join(root, "src", "after-burst.ts");
  observation.queueEvent("update", laterPath);
  await vi.advanceTimersByTimeAsync(EVENT_BATCH_DELAY_MS * 2);
  expect(deliveries).toHaveLength(2);
  expect(deliveries[1]).toEqual([{ path: laterPath, type: "update" }]);
});

function createObservation(input: {
  root: string;
  paths: ObserverPaths;
  callback: FileObserverCallback;
}): ManagedObservation {
  const observation = createManagedObservation({
    root: input.root,
    callback: input.callback,
    options: { ignore: [join(input.root, "node_modules")] },
    paths: input.paths,
    metrics: createMetrics(),
    createBackend: () => createBackend(),
    onClosed: () => observations.delete(observation),
  });
  observations.add(observation);
  return observation;
}

function createBackend(): ObservationBackend {
  return {
    start: async () => {},
    updateIgnore: async () => {},
    close: async () => {},
    getDiagnostics: (): BackendDiagnostics => ({
      nativeHandleCount: 0,
      nativeTrackedFileCount: 0,
      pendingReconciliationWorkCount: 0,
      pendingClassificationCount: 0,
      reconciliationInFlight: false,
    }),
  };
}

function createMetrics(): ObserverMetrics {
  return {
    reconciliationCount: 0,
    scopedReconciliationCount: 0,
    fullReconciliationCount: 0,
    reconciliationFailureCount: 0,
    observerFailureCount: 0,
    directoryLimitFailureCount: 0,
    nativeEventCount: 0,
    nativeChangeEventCount: 0,
    nativeRenameEventCount: 0,
    nativePathlessEventCount: 0,
    nativeClassificationCount: 0,
    nativeShallowScanCount: 0,
    lastReconciliationDurationMs: 0,
    maxReconciliationDurationMs: 0,
  };
}

async function createRoot(): Promise<string> {
  const root = await createTempDir("paseo-observation-queue-", { cleanup: "manual" });
  roots.add(root);
  await writeFile(join(root, ".keep"), "");
  return root;
}
