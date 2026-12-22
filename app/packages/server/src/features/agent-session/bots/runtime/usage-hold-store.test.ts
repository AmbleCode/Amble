import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FileBotsUsageHoldStore } from "./usage-hold-store.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

const HOLD = {
  agentId: "11111111-1111-4111-8111-111111111111",
  kind: "usage" as const,
  provider: "claude",
  model: "sonnet",
  failures: 2,
  resumesAt: Date.parse("2026-10-25T11:40:00Z"),
  resetKnown: true,
};
let home: string;
const file = () => path.join(home, "bots-usage-holds.json");

beforeEach(() => {
  home = createTempDirSync("amble-bots-usage-hold-", { cleanup: "manual" });
});
afterEach(() => {
  removeTempDirSync(home);
});

test("holds are written and read back", () => {
  new FileBotsUsageHoldStore(home).save([HOLD]);
  expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({ schemaVersion: 1, holds: [HOLD] });
  expect(new FileBotsUsageHoldStore(home).load()).toEqual([HOLD]);
});

test("a missing file is no holds", () => {
  expect(new FileBotsUsageHoldStore(home).load()).toEqual([]);
});

test("a damaged file is copied aside and read as no holds", () => {
  writeFileSync(file(), "{ broken");
  const store = new FileBotsUsageHoldStore(home, () => 7);
  expect(store.load()).toEqual([]);
  expect(readdirSync(home)).toContain("bots-usage-holds.json.damaged-7");
});

test("a file from a newer version is never overwritten", () => {
  const newer = JSON.stringify({ schemaVersion: 2, holds: [], extra: true });
  writeFileSync(file(), newer);
  const store = new FileBotsUsageHoldStore(home);
  expect(store.load()).toEqual([]);
  store.save([HOLD]);
  expect(readFileSync(file(), "utf8")).toBe(newer);
});
