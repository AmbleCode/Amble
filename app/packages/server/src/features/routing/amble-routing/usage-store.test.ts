import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { RoutingUsageStore, modelScopeKey } from "./usage-store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let home: string;
let clock = 1_000_000;
beforeEach(() => {
  home = createTempDirSync("amble-routing-usage-", { cleanup: "manual" });
  clock = 1_000_000;
});
afterEach(() => removeTempDirSync(home));
const open = () => new RoutingUsageStore({ home, now: () => clock });

test("a limit with a reset time cools the connection down until that time, then expires", () => {
  const store = open();
  store.recordFailure("key-2", { reason: "rate", resetsAt: clock + 60_000, remaining: 0 });
  expect(store.coolingDownUntil("key-2")).toBe(clock + 60_000);
  expect(store.coolingDownUntil("key-3")).toBeNull();
  clock += 60_000;
  expect(store.coolingDownUntil("key-2")).toBeNull();
  expect(store.snapshot()).toEqual([]);
});

test("a failure without a reset time never cools a connection down", () => {
  const store = open();
  store.recordFailure("key-1", { reason: "error" });
  expect(store.coolingDownUntil("key-1")).toBeNull();
});

test("cooldowns survive a restart and expire from disk on their own", () => {
  open().recordFailure("key-2", { reason: "usage", resetsAt: clock + 5_000, limit: 100 });
  expect(open().coolingDownUntil("key-2")).toBe(clock + 5_000);
  clock += 5_001;
  expect(open().coolingDownUntil("key-2")).toBeNull();
  const saved = JSON.parse(readFileSync(path.join(home, "amble-routing-usage.json"), "utf8"));
  expect(saved.records).toEqual([]);
});

test("a success clears the cooldown and leaves no temporary files", () => {
  const store = open();
  store.recordFailure("key-2", { reason: "rate", resetsAt: clock + 60_000 });
  store.recordSuccess("key-2");
  expect(store.coolingDownUntil("key-2")).toBeNull();
  expect(readdirSync(home).filter((name) => name.endsWith(".tmp"))).toEqual([]);
});

test("returned remaining quota is recorded without cooling down", () => {
  const store = open();
  store.recordUsage("key-1", { remaining: 42, limit: 100 });
  expect(store.snapshot()).toEqual([
    { connectionId: "key-1", remaining: 42, limit: 100, observedAt: clock },
  ]);
  expect(store.coolingDownUntil("key-1")).toBeNull();
});

test("a model-scoped record keeps the connection and model ids", () => {
  const store = open();
  const scope = modelScopeKey("key-1", "gpt-5");
  store.recordFailure(scope, {
    reason: "usage",
    resetsAt: clock + 1_000,
    scope: { providerId: "key-1", modelId: "gpt-5" },
  });
  expect(store.snapshot()).toEqual([
    {
      connectionId: scope,
      providerId: "key-1",
      modelId: "gpt-5",
      reason: "usage",
      resetsAt: clock + 1_000,
      observedAt: clock,
    },
  ]);
});

test("a corrupt usage file starts empty instead of blocking routing", () => {
  writeFileSync(path.join(home, "amble-routing-usage.json"), "{not json");
  expect(open().snapshot()).toEqual([]);
});

const usageFile = () => path.join(home, "amble-routing-usage.json");

test("a misread far-future reset is capped at eight days, in memory and when loaded from disk", () => {
  const store = open();
  store.recordFailure("key-1", { reason: "usage", resetsAt: clock + 50_000 * 365 * 86_400_000 });
  expect(store.coolingDownUntil("key-1")).toBe(clock + 8 * 86_400_000);
  writeFileSync(
    usageFile(),
    JSON.stringify({
      schemaVersion: 1,
      records: [{ connectionId: "key-2", resetsAt: clock * 1000, observedAt: clock }],
    }),
  );
  expect(open().coolingDownUntil("key-2")).toBe(clock + 8 * 86_400_000);
});

test("a success only clears a cooldown written before that request started", () => {
  const store = open();
  store.recordFailure("key-1", { reason: "rate", resetsAt: clock + 60_000 });
  // A request that started earlier finishes after another chat hit the limit.
  store.recordSuccess("key-1", clock - 1);
  expect(store.coolingDownUntil("key-1")).toBe(clock + 60_000);
  store.recordSuccess("key-1", clock);
  expect(store.coolingDownUntil("key-1")).toBeNull();
});

test("consecutive failures are counted until a success", () => {
  const store = open();
  expect(store.streakOf("key-1")).toBe(0);
  store.recordFailure("key-1", { reason: "error" });
  store.recordFailure("key-1", { reason: "error" });
  expect(store.streakOf("key-1")).toBe(2);
  expect(open().streakOf("key-1")).toBe(2);
  store.recordSuccess("key-1");
  expect(store.streakOf("key-1")).toBe(0);
});

test("a damaged file is copied aside; a newer file is never written over", () => {
  writeFileSync(usageFile(), "{nope");
  const damaged = new RoutingUsageStore({ home, now: () => clock });
  expect(readFileSync(`${usageFile()}.damaged-${clock}`, "utf8")).toBe("{nope");
  damaged.recordFailure("key-1", { reason: "rate", resetsAt: clock + 1000 });
  expect(open().coolingDownUntil("key-1")).toBe(clock + 1000);

  const newer = JSON.stringify({ schemaVersion: 9, records: [], future: true });
  writeFileSync(usageFile(), newer);
  const store = open();
  store.recordFailure("key-2", { reason: "rate", resetsAt: clock + 1000 });
  expect(store.coolingDownUntil("key-2")).toBe(clock + 1000);
  expect(readFileSync(usageFile(), "utf8")).toBe(newer);
});

test("a monthly limit keeps its reported reset while the cooldown stays at eight days", () => {
  const day = 86_400_000;
  const store = open();
  store.recordFailure("go", {
    reason: "usage",
    resetsAt: clock + 25 * day,
    reportedResetAt: clock + 25 * day,
    monthly: true,
  });
  store.recordFailure("other", {
    reason: "usage",
    resetsAt: clock + 25 * day,
    reportedResetAt: clock + 25 * day,
  });
  expect(store.coolingDownUntil("go")).toBe(clock + 8 * day);
  expect(store.reportedLimit("go")?.resetsAt).toBe(clock + 25 * day);
  expect(store.reportedLimit("other")?.resetsAt).toBe(clock + 8 * day);
});
