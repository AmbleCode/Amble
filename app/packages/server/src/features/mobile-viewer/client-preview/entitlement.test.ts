import { afterEach, expect, test, vi } from "vitest";
import { PreviewEntitlement } from "./entitlement.js";

afterEach(() => vi.useRealTimers());
const lease = (extra = {}) => ({
  tier: "premium",
  expiresAt: new Date(Date.now() + 90_000).toISOString(),
  membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  ...extra,
});
test("Free by default; verified paid lease expires and revokes active access", async () => {
  vi.useFakeTimers();
  const revoked = vi.fn();
  const policy = new PreviewEntitlement(revoked);
  expect(policy.allows()).toBe(false);
  policy.update(lease());
  expect(policy.allows()).toBe(true);
  await vi.advanceTimersByTimeAsync(90_000);
  expect(policy.allows()).toBe(false);
  expect(revoked).toHaveBeenCalledOnce();
  policy.close();
});
test.each([
  null,
  {},
  { tier: "premium" },
  lease({ tier: "free" }),
  lease({ tier: "enterprise" }),
  lease({ membershipExpiresAt: null }),
  lease({ membershipExpiresAt: new Date(0).toISOString() }),
  lease({ expiresAt: new Date(Date.now() + 999_999).toISOString() }),
  lease({ paid: true }),
])("invalid or non-Pro update revokes a previously valid grant: %j", (input) => {
  const revoked = vi.fn();
  const policy = new PreviewEntitlement(revoked);
  policy.update(lease());
  policy.update(input);
  expect(policy.allows()).toBe(false);
  expect(revoked).toHaveBeenCalled();
  policy.close();
});
test("reports the verified tier and its authoritative limits", () => {
  const policy = new PreviewEntitlement(vi.fn());
  expect(policy.tier()).toBe("free");
  expect(policy.limits().previewClients).toBe(1);
  expect(policy.limits().relayLivePreview).toBe(false);
  expect(policy.currentLease()).toBeNull();
  policy.update(lease({ tier: "ai" }));
  expect(policy.tier()).toBe("ai");
  expect(policy.limits().previewClients).toBe(40);
  expect("ambleAi" in policy.limits()).toBe(false);
  policy.update(lease({ tier: "premium" }));
  expect(policy.tier()).toBe("premium");
  expect(policy.limits().relayLivePreview).toBe(true);
  policy.close();
});
test("accepts the pro alias as the ai tier", () => {
  const policy = new PreviewEntitlement(vi.fn());
  policy.update(lease({ tier: "pro" }));
  expect(policy.allows()).toBe(true);
  expect(policy.tier()).toBe("ai");
  expect(policy.limits().previewClients).toBe(40);
  expect(policy.limits().connections).toBe(true);
  policy.close();
});
test("a downgrade to an unknown tier falls back to Free limits", () => {
  const policy = new PreviewEntitlement(vi.fn());
  policy.update(lease({ tier: "ai" }));
  policy.update({
    tier: "gold",
    expiresAt: lease().expiresAt,
    membershipExpiresAt: lease().membershipExpiresAt,
  });
  expect(policy.allows()).toBe(false);
  expect(policy.tier()).toBe("free");
  expect(policy.limits().pairedDevices).toBe(20);
  policy.close();
});
test("reports entitlement changes but not same-state renewals", () => {
  vi.useFakeTimers();
  const changed = vi.fn();
  const policy = new PreviewEntitlement(vi.fn(), undefined, changed);
  expect(changed).not.toHaveBeenCalled();
  policy.update(lease());
  expect(changed).toHaveBeenCalledTimes(1);
  policy.update(lease({ expiresAt: new Date(Date.now() + 80_000).toISOString() }));
  expect(changed).toHaveBeenCalledTimes(1);
  policy.update(lease({ tier: "free" }));
  expect(changed).toHaveBeenCalledTimes(2);
  policy.close();
});
test("membership deadline wins over lease and refresh replaces expiry timer", async () => {
  vi.useFakeTimers();
  const policy = new PreviewEntitlement(vi.fn());
  policy.update(lease({ membershipExpiresAt: new Date(Date.now() + 10_000).toISOString() }));
  await vi.advanceTimersByTimeAsync(5000);
  policy.update(lease({ membershipExpiresAt: new Date(Date.now() + 20_000).toISOString() }));
  await vi.advanceTimersByTimeAsync(5000);
  expect(policy.allows()).toBe(true);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(policy.allows()).toBe(false);
  policy.close();
});

test("accepts the ten-minute account lease and rejects one dated beyond its bound", () => {
  const policy = new PreviewEntitlement(vi.fn());
  const dated = (ms: number) => ({
    expiresAt: new Date(Date.now() + ms).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  policy.update(lease({ tier: "ai", ...dated(600_000) }));
  expect(policy.tier()).toBe("ai");
  policy.update(lease({ tier: "ai", ...dated(720_000 + 5_000) }));
  expect(policy.tier()).toBe("free");
  policy.close();
});
