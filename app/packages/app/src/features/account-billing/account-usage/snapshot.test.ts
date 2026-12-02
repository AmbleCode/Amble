import { expect, test } from "vitest";
import { mergeUsageSnapshots } from "./snapshot";
import { freeUsageFixture, usageFixture } from "./fixtures";
test("failed meter retains last-known values only in its same authorized period", () => {
  const previous = usageFixture();
  const current = usageFixture();
  current.fetchedAt = "2026-10-05T16:01:00Z";
  current.meters[0] = { ...current.meters[0], state: "unavailable", used: null, remaining: null };
  const merged = mergeUsageSnapshots(current, previous);
  expect(merged.meters[0].used).toBe(1.25e9);
  expect(merged.meters[0].lastKnownAt).toBe(previous.fetchedAt);
  expect(merged.meters[1]).toEqual(current.meters[1]);
  expect(mergeUsageSnapshots(current, usageFixture("22222222-2222-4222-8222-222222222222"))).toBe(
    current,
  );
  current.meters[0].resetAt = "2026-12-01T00:00:00Z";
  expect(mergeUsageSnapshots(current, previous).meters[0].used).toBeNull();
});
test("changed allowance and exhausted period cannot retain an older available balance", () => {
  const previous = usageFixture();
  const current = usageFixture();
  current.meters[0] = {
    ...current.meters[0],
    state: "unavailable",
    used: null,
    remaining: null,
    limit: 500e6,
  };
  expect(mergeUsageSnapshots(current, previous).meters[0].used).toBeNull();
  current.meters[0].limit = previous.meters[0].limit;
  current.fetchedAt = "2026-11-01T00:00:00Z";
  expect(mergeUsageSnapshots(current, previous).meters[0].used).toBeNull();
});
