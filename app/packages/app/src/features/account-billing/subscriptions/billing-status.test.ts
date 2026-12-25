import { describe, expect, it } from "vitest";
import {
  BILLING_DETAIL_CODES,
  billingPortalAvailable,
  currentTierFromBilling,
  planMonthlyPrice,
  referralAmountForTier,
  publicBillingStatus,
  foundingCancelWarning,
  foundingMemberCents,
} from "./billing-status";

describe("held tier projection", () => {
  it("keeps an out-of-band business grant instead of dropping it", () => {
    const status = publicBillingStatus({
      enabled: true,
      status: "free",
      tier: "business",
      aiTier: true,
    });
    expect(status.tier).toBe("business");
    expect(currentTierFromBilling(status)).toBe("business");
  });

  it("reads the newer pro spelling as the ai tier and keeps enterprise", () => {
    const pro = publicBillingStatus({
      enabled: true,
      status: "active",
      tier: "pro",
      monthlyAmounts: { premium: 1500, pro: 5000 },
      upgrade: {
        fromTier: "premium",
        toTier: "pro",
        priceCents: 5000,
        creditCents: 1000,
        amountDueCents: 4000,
        leftoverCents: 0,
        remainingDays: 10,
        periodDays: 30,
        leftoverPolicy: "forfeited",
      },
      cloud: { state: "included", source: "pro" },
    });
    expect(pro.tier).toBe("ai");
    expect(currentTierFromBilling(pro)).toBe("ai");
    expect(planMonthlyPrice(pro, "ai")).toEqual({ cents: 5000, interval: "month" });
    expect(pro.upgrade?.toTier).toBe("ai");
    expect(pro.cloud?.source).toBe("ai");
    const enterprise = publicBillingStatus({ enabled: true, status: "free", tier: "enterprise" });
    expect(currentTierFromBilling(enterprise)).toBe("enterprise");
  });

  it("still drops an unknown tier", () => {
    const status = publicBillingStatus({ enabled: true, status: "free", tier: "gold" });
    expect(status.tier).toBe(null);
    expect(currentTierFromBilling(status)).toBe("free");
  });
});

describe("billing status guard refusals", () => {
  it("recognizes both server guard codes and keeps the bounded detail", () => {
    const detail =
      "Your ai plan is still active. You can switch to premium on or after 2026-10-16T00:00:00.000Z.";
    expect(BILLING_DETAIL_CODES.has("BILLING_ALREADY_SUBSCRIBED")).toBe(true);
    expect(BILLING_DETAIL_CODES.has("BILLING_DOWNGRADE_NOT_ALLOWED")).toBe(true);
    expect(
      publicBillingStatus({ code: "BILLING_DOWNGRADE_NOT_ALLOWED", message: detail }),
    ).toMatchObject({ code: "BILLING_DOWNGRADE_NOT_ALLOWED", message: detail });
  });

  it("falls back to no detail when the server sent none or an oversized one", () => {
    expect(publicBillingStatus({ code: "BILLING_ALREADY_SUBSCRIBED" }).message).toBe(null);
    expect(
      publicBillingStatus({ code: "BILLING_ALREADY_SUBSCRIBED", message: "x".repeat(301) }).message,
    ).toBe(null);
  });

  it("recognizes every code the billing transport can return", () => {
    for (const code of [
      "BILLING_SETUP_REQUIRED",
      "BILLING_UNAVAILABLE",
      "BILLING_BUSY",
      "BILLING_MANAGE_EXISTING",
      "BILLING_REQUEST_INVALID",
      "BILLING_AI_UNAVAILABLE",
      "BILLING_TIER_UNAVAILABLE",
      "BILLING_ALREADY_SUBSCRIBED",
      "BILLING_DOWNGRADE_NOT_ALLOWED",
      "ACCOUNT_AUTH_REQUIRED",
      "ACCOUNT_SUSPENDED",
      "ACCOUNT_SERVER_CONFLICT",
      "ACCOUNT_UNAVAILABLE",
    ] as const) {
      expect(publicBillingStatus({ code }).code).toBe(code);
    }
  });

  it("drops an unknown code and ignores a detail on an existing code", () => {
    expect(publicBillingStatus({ code: "RAW_STRIPE_ERROR", message: "leak" })).toMatchObject({
      code: null,
      message: null,
    });
    expect(publicBillingStatus({ code: "BILLING_BUSY", message: "ignored" })).toMatchObject({
      code: "BILLING_BUSY",
      message: null,
    });
  });
});

describe("Amble Cloud add-on projection", () => {
  it("keeps the server-authored state, price and dates and nothing else", () => {
    const status = publicBillingStatus({
      enabled: true,
      status: "free",
      tier: "premium",
      cloud: {
        state: "active",
        source: "addon",
        monthlyAmountCents: 1500,
        paidUntil: "2026-12-01T00:00:00Z",
        cancelAtPeriodEnd: false,
        overlap: false,
        subscription: "sub_secret",
        price: "price_secret",
      },
    });
    expect(status.cloud).toEqual({
      state: "active",
      source: "addon",
      monthlyAmountCents: 1500,
      paidUntil: "2026-12-01T00:00:00.000Z",
      cancelAtPeriodEnd: false,
      overlap: false,
    });
    // The add-on never changes the plan tier the account is shown on.
    expect(status.tier).toBe("premium");
    expect(currentTierFromBilling(status)).toBe("premium");
  });

  it("treats a missing, unknown or malformed block as absent, never as paid or unpaid", () => {
    expect(publicBillingStatus({ enabled: true }).cloud).toBeNull();
    expect(publicBillingStatus({ cloud: null }).cloud).toBeNull();
    expect(publicBillingStatus({ cloud: { state: "paid-forever" } }).cloud).toBeNull();
    const bounded = publicBillingStatus({
      cloud: { state: "none", monthlyAmountCents: 1e12, paidUntil: "x".repeat(60), source: "gold" },
    }).cloud;
    expect(bounded).toMatchObject({ monthlyAmountCents: null, paidUntil: null, source: null });
  });

  it("recognizes the included-in-AI refusal code", () => {
    expect(publicBillingStatus({ code: "BILLING_CLOUD_INCLUDED" }).code).toBe(
      "BILLING_CLOUD_INCLUDED",
    );
  });
});

describe("annual, Business and tier-aware referral fields (billing extras 2026-11-17)", () => {
  it("projects annual amounts, the Business offer, seats and the year interval", () => {
    const status = publicBillingStatus({
      enabled: true,
      status: "active",
      interval: "year",
      tier: "business",
      seats: 5,
      annualAmounts: { premium: 16500, pro: 50000 },
      business: {
        monthlyCentsPerSeat: 3500,
        annualCentsPerSeat: 42000,
        minSeats: 3,
        maxSeats: 1000,
      },
    });
    expect(status.interval).toBe("year");
    expect(status.annualAmounts).toEqual({ premium: 16500, ai: 50000 });
    expect(status.business).toEqual({
      monthlyCentsPerSeat: 3500,
      annualCentsPerSeat: 42000,
      minSeats: 3,
      maxSeats: 1000,
    });
    expect(status.seats).toBe(5);
  });

  it("hides what an older host does not send or sends out of range", () => {
    const status = publicBillingStatus({
      enabled: true,
      status: "free",
      business: { monthlyCentsPerSeat: 3500, minSeats: 9, maxSeats: 3 },
      seats: -2,
    });
    expect(status.annualAmounts).toEqual({ premium: null, ai: null });
    expect(status.business).toBeNull();
    expect(status.seats).toBeNull();
  });

  it("reads referral rewards per plan, with Business earning none", () => {
    const referral = publicBillingStatus({
      enabled: true,
      status: "free",
      referral: {
        code: "AMBLE-ABCDEF",
        amountCents: 500,
        amountCentsByTier: { premium: 500, ai: 1000, business: null },
        friendsRedeemed: 0,
        friendsPaid: 0,
        creditGrantedCents: 0,
        creditPendingCents: 0,
        myRedemption: { status: "redeemed", amountCents: 1000 },
      },
    }).referral!;
    expect(referralAmountForTier(referral, "premium")).toBe(500);
    expect(referralAmountForTier(referral, "ai")).toBe(1000);
    expect(referralAmountForTier(referral, "business")).toBeNull();
    expect(referral.myRedemption?.amountCents).toBe(1000);
  });
});

describe("billing portal availability", () => {
  it("follows the account's Stripe customer, not only this computer's subscription row", () => {
    const account = { enabled: true, status: "free", tier: "ai" };
    expect(billingPortalAvailable(publicBillingStatus({ ...account, hasCustomer: true }))).toBe(
      true,
    );
    expect(billingPortalAvailable(publicBillingStatus(account))).toBe(false);
    // A reply from before `hasCustomer` still opens the portal for this computer's subscription.
    expect(billingPortalAvailable(publicBillingStatus({ enabled: true, status: "past_due" }))).toBe(
      true,
    );
    expect(billingPortalAvailable(null)).toBe(false);
  });

  it("reads only the two store names and never passes a Stripe id through", () => {
    expect(publicBillingStatus({ store: "apple" }).store).toBe("apple");
    expect(publicBillingStatus({ store: "google" }).store).toBe("google");
    const projected = publicBillingStatus({ hasCustomer: "yes", customer: "cus_fixture" });
    expect(projected.hasCustomer).toBe(false);
    expect(JSON.stringify(projected)).not.toContain("cus_fixture");
  });

  it("keeps an unreported store apart from a reply that says no store bills the plan", () => {
    expect(publicBillingStatus({ store: null }).store).toBeNull();
    // An older billing function omits `store`: unknown, which is not "no app store".
    expect(publicBillingStatus({}).store).toBeUndefined();
    expect(publicBillingStatus({ store: "stripe" }).store).toBeUndefined();
    // The reply is parsed again after it crosses to the app.
    expect(publicBillingStatus(publicBillingStatus({})).store).toBeUndefined();
    expect(publicBillingStatus(publicBillingStatus({ store: null })).store).toBeNull();
  });
});

describe("founding price (2026-12-17)", () => {
  const read = (founding: unknown) => publicBillingStatus({ enabled: true, founding }).founding;
  it("keeps a sound offer or membership and drops anything else", () => {
    expect(read({ priceCents: 800, limit: 100, member: false, remaining: 5 })?.remaining).toBe(5);
    expect(read({ priceCents: 800, limit: 100, member: true })?.member).toBe(true);
    expect(read({ priceCents: 800, limit: 100, member: false, remaining: 0 })).toBeUndefined();
    expect(read({ priceCents: -1, limit: 100, member: true })).toBeUndefined();
    expect(read(null)).toBeUndefined();
  });
  it("warns only a founding member about losing the price", () => {
    expect(foundingMemberCents({ founding: null })).toBeNull();
    expect(foundingCancelWarning(800)).toContain("$8 a month");
  });
});
