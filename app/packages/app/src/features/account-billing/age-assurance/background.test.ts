import { afterEach, expect, it, vi } from "vitest";
vi.mock("./platform", () => ({ createAgeAssuranceBridge: () => null }));
import { createBackgroundAgeProbe } from "./background";
import type { AgeAssuranceBridge } from "./contracts";

afterEach(() => vi.useRealTimers());

function bridge(check?: () => Promise<{ status: string }>): AgeAssuranceBridge {
  return {
    checkAccess: vi.fn(async () => ({ status: "ready" })),
    requestConsent: vi.fn(async () => ({ status: "ready" })),
    ...(check ? { checkBackgroundAccess: check } : {}),
  };
}

it("passes only an account outside the age rules", async () => {
  for (const [status, allowed] of [
    ["not-required", true],
    ["unsupported-os", true],
    ["unavailable", false],
    ["checking", false],
    ["pending", false],
    ["denied", false],
    ["something-else", false],
  ] as const) {
    const probe = createBackgroundAgeProbe(bridge(async () => ({ status })));
    expect(await probe(), status).toBe(allowed);
  }
});

it("never falls back to the foreground check", async () => {
  const native = bridge();
  expect(await createBackgroundAgeProbe(native)()).toBe(false);
  expect(native.checkAccess).not.toHaveBeenCalled();
  expect(native.requestConsent).not.toHaveBeenCalled();
});

it("refuses a failed or slow check", async () => {
  const failing = createBackgroundAgeProbe(bridge(async () => Promise.reject(new Error("no"))));
  expect(await failing()).toBe(false);
  vi.useFakeTimers();
  const slow = createBackgroundAgeProbe(
    bridge(() => new Promise(() => {})),
    { timeoutMs: 100 },
  );
  const result = slow();
  await vi.advanceTimersByTimeAsync(100);
  expect(await result).toBe(false);
});

it("has nothing to check on a platform without the Apple gate", async () => {
  expect(await createBackgroundAgeProbe(null)()).toBe(true);
});
