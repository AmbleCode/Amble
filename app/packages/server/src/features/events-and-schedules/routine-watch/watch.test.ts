// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  MAX_TRACKED_ITEMS,
  TRACKED_TTL_MS,
  createEmptyWatchState,
  createRoutineWatchService,
  createRoutineWatchStore,
  evaluateRoutineWatch,
  fingerprintItem,
  matchesWatchFilter,
  normalizeWatchSnapshot,
  type WatchState,
} from "./index.js";

const directories: string[] = [];

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

async function tempDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-routine-watch-"));
  directories.push(directory);
  return directory;
}

function evaluateFirstRun(current: string, now = 1_000) {
  return evaluateRoutineWatch({
    previous: createEmptyWatchState(),
    current,
    now,
  });
}

describe("watch snapshot normalization and filters", () => {
  test("trims, dedupes and sorts lines into a stable snapshot", () => {
    const snapshot = normalizeWatchSnapshot("  beta  \nalpha\n\nalpha\r\n gamma ");
    expect(snapshot.items).toEqual(["alpha", "beta", "gamma"]);
    expect(snapshot.lastSnapshot).toBe("alpha\nbeta\ngamma");
    expect(normalizeWatchSnapshot("   ").lastSnapshot).toBeNull();
    expect(normalizeWatchSnapshot(null).items).toEqual([]);
  });

  test("filters deterministically before any model call", () => {
    const filter = { contains: ["invoice", "receipt"] };
    expect(matchesWatchFilter(filter, "New RECEIPT arrived")).toBe(true);
    expect(matchesWatchFilter(filter, "Weekly digest")).toBe(false);
    expect(
      matchesWatchFilter({ contains: ["invoice"], equals: "invoice ready" }, "Invoice ready"),
    ).toBe(true);
    expect(
      matchesWatchFilter({ contains: ["invoice"], equals: "invoice ready" }, "invoice ready now"),
    ).toBe(false);
    expect(matchesWatchFilter(null, "anything")).toBe(true);
  });

  test("rejected filter keeps prior state and reports filtered-out", () => {
    const first = evaluateFirstRun("alpha");
    const previous: WatchState = {
      version: 1,
      lastSnapshot: first.lastSnapshot,
      tracked: first.tracked,
    };
    const result = evaluateRoutineWatch({
      previous,
      current: "alpha\nbeta",
      filter: { contains: ["invoice"] },
      now: 2_000,
    });
    expect(result.shouldRunModel).toBe(false);
    expect(result.reason).toBe("filtered-out");
    expect(result.items).toEqual([]);
    expect(result.lastSnapshot).toBe("alpha");
    expect(result.tracked.map((item) => item.label)).toEqual(["alpha"]);
  });
});

describe("routine watch evaluation", () => {
  test("first run reports every item and records tracked state", () => {
    const result = evaluateFirstRun("beta\nalpha\nbeta");
    expect(result.shouldRunModel).toBe(true);
    expect(result.reason).toBe("first-run");
    expect(result.items).toEqual(["alpha", "beta"]);
    expect(result.lastSnapshot).toBe("alpha\nbeta");
    expect(result.tracked.map((item) => item.label)).toEqual(["alpha", "beta"]);
    expect(result.tracked[0]?.fingerprint).toBe(fingerprintItem("alpha"));
    expect(result.tracked[0]).toMatchObject({ firstSeenAt: 1_000, lastReportedAt: 1_000 });
  });

  test("unchanged snapshot skips the model", () => {
    const first = evaluateFirstRun("alpha");
    const previous: WatchState = {
      version: 1,
      lastSnapshot: first.lastSnapshot,
      tracked: first.tracked,
    };
    const result = evaluateRoutineWatch({
      previous,
      current: " alpha \n",
      now: 2_000,
    });
    expect(result.shouldRunModel).toBe(false);
    expect(result.reason).toBe("unchanged");
    expect(result.items).toEqual([]);
    expect(result.tracked).toEqual(first.tracked);
  });

  test("changed snapshot reports only unreported items", () => {
    const first = evaluateFirstRun("alpha");
    const previous: WatchState = {
      version: 1,
      lastSnapshot: first.lastSnapshot,
      tracked: first.tracked,
    };
    const result = evaluateRoutineWatch({
      previous,
      current: "alpha\nbeta",
      now: 2_000,
    });
    expect(result.shouldRunModel).toBe(true);
    expect(result.reason).toBe("changed");
    expect(result.items).toEqual(["beta"]);
    expect(result.lastSnapshot).toBe("alpha\nbeta");
    expect(result.tracked.map((item) => item.label).sort()).toEqual(["alpha", "beta"]);
    expect(result.tracked.find((item) => item.label === "alpha")?.lastReportedAt).toBe(1_000);
    expect(result.tracked.find((item) => item.label === "beta")?.lastReportedAt).toBe(2_000);
  });

  test("items already reported within TTL are not reported again", () => {
    const first = evaluateFirstRun("alpha\nbeta");
    const previous: WatchState = {
      version: 1,
      lastSnapshot: first.lastSnapshot,
      tracked: first.tracked,
    };
    const result = evaluateRoutineWatch({
      previous,
      current: "alpha",
      now: 2_000,
    });
    expect(result.shouldRunModel).toBe(false);
    expect(result.reason).toBe("already-reported");
    expect(result.items).toEqual([]);
    expect(result.lastSnapshot).toBe("alpha");
    expect(result.tracked.map((item) => item.label).sort()).toEqual(["alpha", "beta"]);
  });

  test("TTL expiry prunes old tracking and allows the item to be reported again", () => {
    const previous: WatchState = {
      version: 1,
      lastSnapshot: "other",
      tracked: [
        {
          fingerprint: fingerprintItem("alpha"),
          label: "alpha",
          firstSeenAt: 0,
          lastReportedAt: 0,
        },
      ],
    };
    const withinTtl = evaluateRoutineWatch({
      previous,
      current: "alpha",
      now: TRACKED_TTL_MS - 1,
    });
    expect(withinTtl.shouldRunModel).toBe(false);
    expect(withinTtl.reason).toBe("already-reported");

    const expired = evaluateRoutineWatch({
      previous,
      current: "alpha",
      now: TRACKED_TTL_MS + 1,
    });
    expect(expired.shouldRunModel).toBe(true);
    expect(expired.reason).toBe("changed");
    expect(expired.items).toEqual(["alpha"]);
    expect(expired.tracked).toHaveLength(1);
    expect(expired.tracked[0]?.lastReportedAt).toBe(TRACKED_TTL_MS + 1);
  });

  test("tracked items are pruned and bounded", () => {
    const items = Array.from({ length: MAX_TRACKED_ITEMS + 25 }, (_, index) => `item-${index}`);
    const result = evaluateFirstRun(items.join("\n"));
    expect(result.shouldRunModel).toBe(true);
    expect(result.tracked).toHaveLength(MAX_TRACKED_ITEMS);
  });
});

describe("routine watch store and service", () => {
  test("store roundtrips state and rejects path traversal ids", async () => {
    const directory = await tempDirectory();
    const store = createRoutineWatchStore(directory);
    expect(await store.load("watch-1")).toBeNull();

    const state: WatchState = {
      version: 1,
      lastSnapshot: "alpha",
      tracked: [
        {
          fingerprint: fingerprintItem("alpha"),
          label: "alpha",
          firstSeenAt: 1,
          lastReportedAt: 1,
        },
      ],
    };
    await store.save("watch-1", state);
    expect(await store.load("watch-1")).toEqual(state);

    for (const badId of ["", "../escape", "a/b", "a\\b", ".", "..", "a..b"]) {
      await expect(store.load(badId)).rejects.toMatchObject({ code: "INVALID_WATCH_ID" });
    }

    await store.remove("watch-1");
    expect(await store.load("watch-1")).toBeNull();
  });

  test("service evaluates, persists state, and serializes concurrent calls", async () => {
    const directory = await tempDirectory();
    const store = createRoutineWatchStore(directory);
    let clock = 1_000;
    const service = createRoutineWatchService({ store, now: () => clock });

    const first = await service.evaluate("watch-1", {
      current: "alpha",
      filter: { contains: ["alpha"] },
    });
    expect(first.shouldRunModel).toBe(true);
    expect(first.reason).toBe("first-run");

    clock = 2_000;
    const unchanged = await service.evaluate("watch-1", {
      current: "alpha",
      filter: { contains: ["alpha"] },
    });
    expect(unchanged.reason).toBe("unchanged");

    clock = 3_000;
    const changed = await service.evaluate("watch-1", { current: "alpha\nbeta" });
    expect(changed.reason).toBe("changed");
    expect(changed.items).toEqual(["beta"]);

    const persisted = await store.load("watch-1");
    expect(persisted?.lastSnapshot).toBe("alpha\nbeta");
    expect(persisted?.tracked.map((item) => item.label).sort()).toEqual(["alpha", "beta"]);
  });
});
