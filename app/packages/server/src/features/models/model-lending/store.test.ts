const testEligibility = () =>
  ["codex", "opencode", "claude"].map((provider) => ({
    provider,
    allowed: true,
    reason: "Fake policy for grant and limit tests",
  }));
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { ModelLendingStore } from "./store.js";
import { ModelLendingDailyCounter } from "./daily-counter.js";
import { ModelLendingService } from "./service.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
const root = () => {
  const directory = createTempDirSync("amble-model-lending-", { cleanup: "manual" });
  roots.push(directory);
  return directory;
};
afterEach(() => {
  for (const directory of roots.splice(0)) removeTempDirSync(directory);
});

test("first start grants enabled definitions to existing Developers only", () => {
  const withDeveloper = root();
  expect(
    new ModelLendingStore(
      withDeveloper,
      ["codex", "opencode", "codex"],
      true,
      testEligibility,
    ).get(),
  ).toEqual({
    grant: [{ provider: "codex" }, { provider: "opencode" }],
    limits: {},
  });
  expect(
    new ModelLendingStore(withDeveloper, ["new-provider"], false, testEligibility).get().grant,
  ).toEqual([{ provider: "codex" }, { provider: "opencode" }]);
  expect(new ModelLendingStore(withDeveloper, [], false, testEligibility).wasMigrated()).toBe(true);
  const migrated = new ModelLendingStore(withDeveloper, [], false, testEligibility);
  migrated.replace({ grant: [{ provider: "codex" }], limits: {} }, []);
  expect(new ModelLendingStore(withDeveloper, [], false, testEligibility).wasMigrated()).toBe(
    false,
  );
  expect(new ModelLendingStore(root(), ["codex"], false, testEligibility).get().grant).toEqual([]);
});

test("replace validates bounds and principals before an atomic write", () => {
  const directory = root();
  const store = new ModelLendingStore(directory, [], false, testEligibility);
  const initial = readFileSync(path.join(directory, "model-lending.json"), "utf8");
  expect(() =>
    store.replace({ grant: Array.from({ length: 65 }, () => ({ provider: "x" })), limits: {} }, []),
  ).toThrow();
  expect(() =>
    store.replace({ grant: [], limits: { unknown: { concurrent: 1 } } }, ["known"]),
  ).toThrow("Unknown developer principal");
  expect(() =>
    store.replace({ grant: [], defaultLimits: { concurrent: 9 }, limits: {} }, []),
  ).toThrow();
  expect(readFileSync(path.join(directory, "model-lending.json"), "utf8")).toBe(initial);
  const saved = store.replace(
    {
      grant: [{ provider: "codex", model: "o3" }],
      defaultLimits: { concurrent: 2, perDay: 4 },
      limits: { known: { perDay: 3 } },
    },
    ["known"],
  );
  expect(new ModelLendingStore(directory, [], false, testEligibility).get()).toEqual(saved);
  expect(readdirSync(directory).filter((file) => file.includes("model-lending.json."))).toEqual([]);
  store.removePrincipal("known");
  expect(store.get().limits).toEqual({});
  store.replace({ grant: [], limits: {} }, ["known"]);
  expect(store.get()).toEqual({ grant: [], limits: {} });
});

test("corrupt grant and counter files fail explicitly", () => {
  const directory = root();
  writeFileSync(path.join(directory, "model-lending.json"), "{");
  expect(() => new ModelLendingStore(directory, ["codex"], true, testEligibility)).toThrow();
  writeFileSync(path.join(directory, "model-lending-daily.json"), "{");
  expect(() => new ModelLendingDailyCounter(directory)).toThrow();
});

test("daily admissions survive restart and roll over on lender-local date", () => {
  const directory = root();
  let now = new Date(2026, 8, 28, 23, 59);
  const clock = () => now;
  const first = new ModelLendingDailyCounter(directory, clock);
  first.increment("developer");
  expect(new ModelLendingDailyCounter(directory, clock).count("developer")).toBe(1);
  now = new Date(2026, 8, 29, 0, 1);
  const restarted = new ModelLendingDailyCounter(directory, clock);
  expect(restarted.count("developer")).toBe(0);
  restarted.increment("developer");
  expect(new ModelLendingDailyCounter(directory, clock).count("developer")).toBe(1);
});

test("limits merge by field and count across sessions", () => {
  const directory = root();
  const store = new ModelLendingStore(directory, ["codex"], true, testEligibility);
  store.replace(
    {
      grant: [{ provider: "codex" }],
      defaultLimits: { concurrent: 1, perDay: 2 },
      limits: { developer: { concurrent: 2 } },
    },
    ["developer"],
  );
  const service = new ModelLendingService(store, new ModelLendingDailyCounter(directory), () => [
    { principalId: "developer", label: "Dev" },
  ]);
  const first = service.admit("developer", "codex", "o3");
  const second = service.admit("developer", "codex", "o4");
  expect(() => service.admit("developer", "codex", "o5")).toThrow("REMOTE_MODEL_BUSY");
  service.set({
    grant: [{ provider: "codex" }],
    defaultLimits: { concurrent: 2, perDay: 1 },
    limits: { developer: { concurrent: 2 } },
  });
  expect(() => service.assertAuthorized("developer", "codex", "o3")).toThrow(
    "REMOTE_MODEL_LIMIT_REACHED",
  );
  first();
  second();
  expect(() => service.admit("developer", "codex", "o5")).toThrow("REMOTE_MODEL_LIMIT_REACHED");
});
