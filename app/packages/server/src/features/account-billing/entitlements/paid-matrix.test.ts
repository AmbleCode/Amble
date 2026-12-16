/**
 * Paid-feature matrix (docs/plan/paid-feature-test-matrix-20261118.md, tier "S").
 *
 * A fake Supabase answers for each plan and drives the real production code. This is test
 * code only: it adds no environment variable, runtime flag or production code path, so it
 * cannot be used to widen access in a shipped build. The fake encodes ASSUMPTIONS about the
 * deployed `lyre_cloud_entitlement` and `lyre_server_connection` replies; the live service
 * must be checked against them once Supabase is back (tier L).
 */
import { describe, expect, it } from "vitest";
import { CloudWorkspaceError } from "./cloud-workspace-errors.js";
import { createSupabaseCloudEntitlementReader } from "./cloud-entitlement.js";
import { PreviewEntitlement } from "../../mobile-viewer/client-preview/entitlement.js";
import { TIER_LIMITS, isPaidTier, limitsForTier, normalizeTierId } from "./tier-limits.js";

type Plan = "free" | "premium" | "pro" | "business" | "enterprise" | "lapsed" | "unknown";
const PLANS: readonly Plan[] = [
  "free",
  "premium",
  "pro",
  "business",
  "enterprise",
  "lapsed",
  "unknown",
];

/** The wire tier each plan travels as. `lapsed` and `unknown` carry no verified paid tier. */
const WIRE: Record<Plan, string | null> = {
  free: "free",
  premium: "premium",
  pro: "ai",
  business: "business",
  // Enterprise is a contact-sales row served by the reserved `business` tier. The wire
  // value `enterprise` is accepted by tier-limits but refused in a preview lease on purpose.
  enterprise: "business",
  lapsed: null,
  unknown: "gold",
};

/** Expected capabilities per plan: Free allows metered app preview; paid plans add desktop & more. */
const EXPECT: Record<
  Plan,
  {
    paid: boolean;
    relayPreview: boolean;
    paidLease: boolean;
    virtualDisplays: boolean;
    connections: boolean;
    cloud: boolean;
    voiceDaily: number;
  }
> = {
  free: {
    paid: false,
    relayPreview: true,
    paidLease: false,
    virtualDisplays: false,
    connections: false,
    cloud: false,
    voiceDaily: 0,
  },
  premium: {
    paid: true,
    relayPreview: true,
    paidLease: true,
    virtualDisplays: true,
    connections: true,
    cloud: false,
    voiceDaily: 900,
  },
  pro: {
    paid: true,
    relayPreview: true,
    paidLease: true,
    virtualDisplays: true,
    connections: true,
    cloud: true,
    voiceDaily: 900,
  },
  // Owner decision 2026-11-18: Business (and Enterprise, served by the same row) include virtual screens.
  business: {
    paid: true,
    relayPreview: true,
    paidLease: true,
    virtualDisplays: true,
    connections: true,
    cloud: false,
    voiceDaily: 1800,
  },
  enterprise: {
    paid: true,
    relayPreview: true,
    paidLease: true,
    virtualDisplays: true,
    connections: true,
    cloud: false,
    voiceDaily: 1800,
  },
  lapsed: {
    paid: false,
    relayPreview: true,
    paidLease: false,
    virtualDisplays: false,
    connections: false,
    cloud: false,
    voiceDaily: 0,
  },
  unknown: {
    paid: false,
    relayPreview: true,
    paidLease: false,
    virtualDisplays: false,
    connections: false,
    cloud: false,
    voiceDaily: 0,
  },
};

const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
const publishableKey = "sb_publishable_0123456789abcdef0123";
const NOW = Date.UTC(2026, 10, 18);
const LATER = NOW + 20 * 86_400_000;

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

/** Fake Supabase for one plan: only Pro (wire `ai`) gets an active Cloud entitlement. */
function fakeSupabase(plan: Plan): typeof fetch {
  return (async (url: string) => {
    if (String(url).endsWith("/rest/v1/rpc/lyre_cloud_entitlement")) {
      return plan === "pro"
        ? json({ active: true, source: "ai", validUntil: new Date(LATER).toISOString() })
        : json({ active: false, source: null, validUntil: null });
    }
    return json({}, { status: 404 });
  }) as typeof fetch;
}

function lease(plan: Plan) {
  return {
    tier: WIRE[plan] ?? "free",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  };
}

describe.each(PLANS)("plan: %s", (plan) => {
  const want = EXPECT[plan];

  it("resolves to the expected tier capabilities", () => {
    const limits = limitsForTier(WIRE[plan]);
    expect(isPaidTier(WIRE[plan])).toBe(want.paid);
    expect(limits.relayLivePreview).toBe(want.relayPreview);
    expect(limits.virtualDisplays).toBe(want.virtualDisplays);
    expect(limits.connections).toBe(want.connections);
    expect(limits.voiceDailySeconds).toBe(want.voiceDaily);
  });

  it("grants a verified paid lease (for desktop relay and TURN) only to active paid tiers", () => {
    const policy = new PreviewEntitlement(() => undefined);
    policy.update(plan === "lapsed" ? (null as never) : lease(plan));
    // Free, lapsed and unrecognised tiers never get a paid lease.
    expect(policy.allows()).toBe(want.paidLease);
    policy.close();
  });
});

describe("forged or malformed tiers resolve to Free", () => {
  it.each([
    "gold",
    "",
    "PRO",
    "Premium",
    " premium",
    "premium ",
    "free,ai",
    "ai\u0000",
    "__proto__",
    "constructor",
    "toString",
    "hasOwnProperty",
    "prototype",
  ])("%j", (tier) => {
    expect(normalizeTierId(tier)).toBeNull();
    expect(limitsForTier(tier)).toBe(TIER_LIMITS.free);
    expect(isPaidTier(tier)).toBe(false);
  });

  it.each([undefined, null, 0, 1, true, {}, [], ["ai"], { toString: () => "ai" }])(
    "non-string %j",
    (tier) => {
      expect(limitsForTier(tier as never)).toBe(TIER_LIMITS.free);
      expect(isPaidTier(tier as never)).toBe(false);
    },
  );

  it("a literal `enterprise` lease is refused by the preview policy", () => {
    const policy = new PreviewEntitlement(() => undefined);
    policy.update({ ...lease("premium"), tier: "enterprise" });
    expect(policy.allows()).toBe(false);
    policy.close();
  });

  it("a client cannot widen limits by mutating the shared table", () => {
    expect(Object.isFrozen(TIER_LIMITS)).toBe(true);
    expect(Object.isFrozen(TIER_LIMITS.free)).toBe(true);
    expect(() => {
      "use strict";
      (TIER_LIMITS.free as { virtualDisplays: boolean }).virtualDisplays = true;
    }).toThrow();
    expect(TIER_LIMITS.free.virtualDisplays).toBe(false);
  });
});

describe("a fake Supabase cannot be substituted for the real service", () => {
  const fetcher = fakeSupabase("pro");
  it.each([
    "http://127.0.0.1:54321",
    "http://localhost:54321",
    "https://localhost",
    "https://evil.example",
    "https://abcdefghijklmnopqrst.supabase.co.evil.example",
    "https://abcdefghijklmnopqrst.supabase.co@evil.example",
    "https://evil.example/abcdefghijklmnopqrst.supabase.co",
    "http://abcdefghijklmnopqrst.supabase.co",
    "https://abcdefghijklmnopqrst.supabase.co/",
    "https://abcdefghijklmnopqrst.supabase.co:8443",
    "https://short.supabase.co",
    "https://ABCDEFGHIJKLMNOPQRST.supabase.co",
  ])("entitlement reader refuses %s", (url) => {
    expect(() =>
      createSupabaseCloudEntitlementReader({ projectUrl: url, publishableKey, fetcher }),
    ).toThrow(CloudWorkspaceError);
  });

  it.each([
    "sb_secret_0123456789abcdef0123",
    "service_role_0123456789abcdef0123",
    "sb_publishable_short",
    "",
  ])("refuses a non-publishable key %j", (key) => {
    expect(() =>
      createSupabaseCloudEntitlementReader({ projectUrl, publishableKey: key, fetcher }),
    ).toThrow(CloudWorkspaceError);
  });
});

describe("expiry is enforced locally even if a lease says otherwise", () => {
  it("a paid lease stops allowing at its own expiry", () => {
    const policy = new PreviewEntitlement(() => undefined);
    policy.update({
      tier: "premium",
      expiresAt: new Date(Date.now() - 1).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    expect(policy.allows()).toBe(false);
    policy.close();
  });

  it("a lease whose membership has ended never allows", () => {
    const policy = new PreviewEntitlement(() => undefined);
    policy.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(0).toISOString(),
    });
    expect(policy.allows()).toBe(false);
    policy.close();
  });

  it("an unknown tier in a lease never allows, and revokes an earlier valid grant", () => {
    let revoked = 0;
    const policy = new PreviewEntitlement(() => {
      revoked += 1;
    });
    policy.update(lease("premium"));
    expect(policy.allows()).toBe(true);
    policy.update({ ...lease("premium"), tier: "gold" });
    expect(policy.allows()).toBe(false);
    expect(revoked).toBeGreaterThan(0);
    policy.close();
  });
});
