import { describe, expect, it } from "vitest";
import { createCrossHostToolAccess, CROSS_HOST_TOOLS_REQUIRE_PAID } from "./index.js";
import { PreviewEntitlement } from "../../mobile-viewer/client-preview/entitlement.js";

describe("cross-host release policy", () => {
  it("keeps V1 available without an account or paid plan", () => {
    expect(CROSS_HOST_TOOLS_REQUIRE_PAID).toBe(false);
    expect(createCrossHostToolAccess(() => "free").allows()).toBe(true);
    expect(createCrossHostToolAccess(() => null).allows()).toBe(true);
  });

  it("requires a verified paid initiating host when enabled", () => {
    let tier: string | null = "free";
    const access = createCrossHostToolAccess(() => tier, true);
    for (const denied of [null, "free", "unknown"]) {
      tier = denied;
      expect(access.allows()).toBe(false);
    }
    for (const paid of ["premium", "ai", "business"]) {
      tier = paid;
      expect(access.allows()).toBe(true);
    }
    expect(
      createCrossHostToolAccess(() => {
        throw new Error("unavailable");
      }, true).allows(),
    ).toBe(false);
  });

  it("rechecks the existing lease without extending expired or malformed paid access", () => {
    let now = Date.now();
    const lease = new PreviewEntitlement(
      () => {},
      () => now,
    );
    const access = createCrossHostToolAccess(() => lease.tier(), true);
    const expiresAt = new Date(now + 90_000).toISOString();
    lease.update({ tier: "premium", expiresAt, membershipExpiresAt: expiresAt });
    expect(access.allows()).toBe(true);
    now += 90_000;
    expect(access.allows()).toBe(false);
    lease.update({ tier: "premium" });
    expect(access.allows()).toBe(false);
    lease.close();
  });
});
