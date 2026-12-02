import { expect, test, vi } from "vitest";
import { publicLinkExpiry, schedulePublicLinkExpiry } from "./expiry";

test("access lifetime is independent of the five-minute invitation window", () => {
  expect(publicLinkExpiry("never", "", 1000)).toEqual({ expiresAt: null, error: null });
  expect(publicLinkExpiry("hour", "", 1000).expiresAt).toBe(3_601_000);
  expect(publicLinkExpiry("day", "", 1000).expiresAt).toBe(86_401_000);
  expect(publicLinkExpiry("week", "", 1000).expiresAt).toBe(604_801_000);
  expect(publicLinkExpiry("custom", "0.5", 1000).expiresAt).toBe(1_801_000);
});

test("expiry refresh waits for long deadlines and is disposed when the service changes", () => {
  vi.useFakeTimers();
  try {
    const expired = vi.fn();
    const dispose = schedulePublicLinkExpiry(Date.now() + 2_147_483_648, expired);
    vi.advanceTimersByTime(2_147_483_647);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledOnce();
    dispose();
    const cancelled = vi.fn();
    schedulePublicLinkExpiry(Date.now() + 100, cancelled)();
    vi.advanceTimersByTime(100);
    expect(cancelled).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

test.each(["", "-2", "0", "2hours", "2.", "1e100", "99999999999999999999999"])(
  "invalid custom duration %s cannot become unbounded access",
  (hours) => {
    expect(publicLinkExpiry("custom", hours, 1000).error).not.toBeNull();
  },
);
