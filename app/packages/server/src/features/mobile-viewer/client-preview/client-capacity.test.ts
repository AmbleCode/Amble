import { expect, test } from "vitest";
import {
  TIER_LIMITS,
  limitsForTier,
  type TierId,
  type TierLimits,
} from "../../account-billing/entitlements/tier-limits.js";
import { PreviewClientCapacity } from "./client-capacity.js";

const limits = (previewClients: number, id: TierId = "free"): TierLimits => ({
  ...TIER_LIMITS[id],
  previewClients,
});

test.each([
  ["free", 3],
  ["premium", 10],
  ["ai", 25],
] as const)("%s admits %s client identities and denies the next", (id, limit) => {
  const capacity = new PreviewClientCapacity(() => limits(limit, id));
  const releases = Array.from({ length: limit }, (_, i) => capacity.reserve(`client-${i}`));
  expect(capacity.activeClients).toBe(limit);
  expect(() => capacity.reserve("extra")).toThrow("PREVIEW_CLIENT_LIMIT");
  releases[0]();
  capacity.reserve("extra");
  expect(capacity.activeClients).toBe(limit);
});

test("reconnect and multi-project reservations share one identity until the last release", () => {
  const capacity = new PreviewClientCapacity(() => limits(3));
  const first = capacity.reserve("same-client");
  const reconnect = capacity.reserve("same-client");
  capacity.reserve("second");
  capacity.reserve("third");
  first();
  first();
  expect(() => capacity.reserve("fourth")).toThrow("PREVIEW_CLIENT_LIMIT");
  reconnect();
  capacity.reserve("fourth");
  expect(capacity.activeClients).toBe(3);
});

test("late cleanup cannot release a newer reservation for the same identity", () => {
  const capacity = new PreviewClientCapacity(() => limits(3));
  const old = capacity.reserve("client");
  old();
  capacity.reserve("client");
  old();
  expect(capacity.activeClients).toBe(1);
});

test("concurrent attempts cannot overbook the synchronous reservation boundary", async () => {
  const capacity = new PreviewClientCapacity(() => limits(10));
  const results = await Promise.allSettled(
    Array.from({ length: 30 }, (_, i) =>
      Promise.resolve().then(() => capacity.reserve(`client-${i}`)),
    ),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(10);
  expect(capacity.activeClients).toBe(10);
});

test("a downgrade denies new clients without terminating current work", () => {
  let current = limits(25, "ai");
  const capacity = new PreviewClientCapacity(() => current);
  const releases = Array.from({ length: 10 }, (_, i) => capacity.reserve(`client-${i}`));
  current = limits(3);
  expect(() => capacity.reserve("new")).toThrow("PREVIEW_CLIENT_LIMIT");
  // An already-admitted identity may keep reconnecting under a reduced cap.
  const existing = capacity.reserve("client-0");
  existing();
  for (const release of releases.slice(0, 8)) release();
  capacity.reserve("new");
  expect(capacity.activeClients).toBe(3);
});

test("fail-closed limits and missing identity never create a reservation", () => {
  const invalid = new PreviewClientCapacity(() => limits(-1));
  expect(() => invalid.reserve("client")).toThrow("PREVIEW_CLIENT_LIMIT");
  expect(invalid.activeClients).toBe(0);
  expect(() => new PreviewClientCapacity(() => limits(3)).reserve("")).toThrow(
    "PREVIEW_CLIENT_LIMIT",
  );
});

test("an unverifiable tier receives the bounded Free legacy preview cap", () => {
  const capacity = new PreviewClientCapacity(() => limitsForTier("not-a-tier"));
  expect(limitsForTier("not-a-tier").previewClients).toBe(1);
  const release = capacity.reserve("one");
  expect(() => capacity.reserve("two")).toThrow("PREVIEW_CLIENT_LIMIT");
  expect(capacity.activeClients).toBe(1);
  release();
  expect(capacity.activeClients).toBe(0);
});

test("local IPC/LAN preview is not counted against the remote client cap", () => {
  const capacity = new PreviewClientCapacity(() => limits(1));
  const remote = capacity.reserve("remote-a");
  expect(capacity.activeClients).toBe(1);
  // Local and direct transports pass remote=false; they must work at any remote cap.
  const locals = Array.from({ length: 5 }, (_, i) => capacity.reserve(`local-${i}`, false));
  expect(capacity.activeClients).toBe(1);
  expect(() => capacity.reserve("remote-b")).toThrow("PREVIEW_CLIENT_LIMIT");
  for (const release of locals) release();
  remote();
  expect(capacity.activeClients).toBe(0);
  // A zero remote cap still admits local preview.
  const free = new PreviewClientCapacity(() => limits(0));
  expect(() => free.reserve("remote")).toThrow("PREVIEW_CLIENT_LIMIT");
  free.reserve("local", false)();
  expect(free.activeClients).toBe(0);
});
