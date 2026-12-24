import { expect, test, vi } from "vitest";
import { createBillingTransport, publicBillingStatus } from "./billing.js";

const CONFIG = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_abcdefghijklmnop",
};
const HOST = "11111111-1111-1111-1111-111111111111";
const TOKEN = "a".repeat(40);

function json(value: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(value), {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
}

test("checkout opens only a Stripe-hosted URL from the billing function", async () => {
  const actions: string[] = [];
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    actions.push(body.action);
    if (body.action === "checkout")
      return json({ kind: "checkout", url: "https://checkout.stripe.com/c/pay/fixture" });
    return json({
      enabled: true,
      status: "free",
      interval: "month",
      aiAvailable: true,
      aiTier: true,
    });
  });
  const openUrl = vi.fn(async () => {});
  const transport = createBillingTransport(CONFIG, openUrl, fetcher as unknown as typeof fetch);

  const result = await transport.request({
    action: "checkout",
    hostId: HOST,
    accessToken: TOKEN,
    interval: "month",
  });
  expect(openUrl).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/fixture");
  expect(actions).toEqual(["checkout", "status"]);
  expect(result.status).toBe("free");
  expect(result.aiTier).toBe(true);
});

test("a look-alike or non-Stripe URL is refused and never opened", async () => {
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "checkout")
      return json({ kind: "checkout", url: "https://checkout.stripe.com.evil.example/steal" });
    return json({ enabled: true, status: "free" });
  });
  const openUrl = vi.fn(async () => {});
  const transport = createBillingTransport(CONFIG, openUrl, fetcher as unknown as typeof fetch);

  const result = await transport.request({
    action: "checkout",
    hostId: HOST,
    accessToken: TOKEN,
    interval: "month",
  });
  expect(openUrl).not.toHaveBeenCalled();
  expect(result.code).toBe("BILLING_UNAVAILABLE");
});

test("billing surfaces the server's bounded codes and never forwards raw errors", async () => {
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "status") return json({ code: "BILLING_AI_UNAVAILABLE" }, { status: 409 });
    return json({ code: "BILLING_BUSY" }, { status: 409 });
  });
  const transport = createBillingTransport(
    CONFIG,
    async () => {},
    fetcher as unknown as typeof fetch,
  );
  expect(
    (await transport.request({ action: "status", hostId: HOST, accessToken: TOKEN })).code,
  ).toBe("BILLING_AI_UNAVAILABLE");
  expect(
    (await transport.request({ action: "refresh", hostId: HOST, accessToken: TOKEN })).code,
  ).toBe("BILLING_BUSY");
});

test("an account conflict from billing is surfaced, not remapped to a generic auth error", async () => {
  const fetcher = vi.fn(async () => json({ code: "ACCOUNT_SERVER_CONFLICT" }, { status: 403 }));
  const transport = createBillingTransport(
    CONFIG,
    async () => {},
    fetcher as unknown as typeof fetch,
  );
  expect(
    (await transport.request({ action: "status", hostId: HOST, accessToken: TOKEN })).code,
  ).toBe("ACCOUNT_SERVER_CONFLICT");
});

test("an unauthenticated billing call becomes ACCOUNT_AUTH_REQUIRED", async () => {
  const fetcher = vi.fn(async () => json({ message: "ACCOUNT_AUTH_REQUIRED" }, { status: 401 }));
  const transport = createBillingTransport(
    CONFIG,
    async () => {},
    fetcher as unknown as typeof fetch,
  );
  expect(
    (await transport.request({ action: "status", hostId: HOST, accessToken: TOKEN })).code,
  ).toBe("ACCOUNT_AUTH_REQUIRED");
});

test("a network failure or malformed request never reaches the browser", async () => {
  const openUrl = vi.fn(async () => {});
  const failing = createBillingTransport(CONFIG, openUrl, (async () => {
    throw new Error("socket hang up");
  }) as unknown as typeof fetch);
  expect(
    (
      await failing.request({
        action: "checkout",
        hostId: HOST,
        accessToken: TOKEN,
        interval: "month",
      })
    ).code,
  ).toBe("BILLING_UNAVAILABLE");

  const transport = createBillingTransport(CONFIG, openUrl, (async () =>
    json({})) as unknown as typeof fetch);
  expect(
    (
      await transport.request({
        action: "checkout",
        hostId: HOST,
        accessToken: TOKEN,
        interval: "quarter" as never,
      })
    ).code,
  ).toBe("BILLING_REQUEST_INVALID");
  expect(
    (await transport.request({ action: "status", hostId: "nope", accessToken: TOKEN })).code,
  ).toBe("ACCOUNT_AUTH_REQUIRED");
  expect(openUrl).not.toHaveBeenCalled();
});

test("billing setup fails closed on an invalid project URL or key", () => {
  expect(() =>
    createBillingTransport(
      { projectUrl: "https://evil.example", publishableKey: CONFIG.publishableKey },
      async () => {},
    ),
  ).toThrow("BILLING_SETUP_REQUIRED");
  expect(() =>
    createBillingTransport(
      { projectUrl: CONFIG.projectUrl, publishableKey: "nope" },
      async () => {},
    ),
  ).toThrow("BILLING_SETUP_REQUIRED");
});

test("publicBillingStatus drops unknown codes and unsafe fields", () => {
  expect(
    publicBillingStatus({ code: "RAW_STRIPE_ERROR", status: "active", enabled: true }),
  ).toEqual({
    enabled: true,
    status: "active",
    interval: null,
    tier: null,
    monthlyAmounts: { premium: null, ai: null },
    annualAmounts: { premium: null, ai: null },
    business: null,
    seats: null,
    aiAvailable: true,
    aiTier: false,
    paidUntil: null,
    cancelAtPeriodEnd: false,
    upgrade: null,
    referral: null,
    cloud: null,
    hasCustomer: false,
    message: null,
    code: null,
  });
});

test("publicBillingStatus passes the portal facts across IPC and never a Stripe id", () => {
  const projected = publicBillingStatus({
    enabled: true,
    status: "free",
    hasCustomer: true,
    store: "apple",
    customer: "cus_fixture",
  });
  expect(projected).toMatchObject({ hasCustomer: true, store: "apple" });
  expect(JSON.stringify(projected)).not.toContain("cus_fixture");
  const unrecognised = publicBillingStatus({ store: "stripe", hasCustomer: "yes" });
  expect(unrecognised.hasCustomer).toBe(false);
  expect(unrecognised.store).toBeUndefined();
});

test("publicBillingStatus keeps an unreported store apart from a reply that names none", () => {
  expect(publicBillingStatus({ store: null }).store).toBeNull();
  // An older billing function omits `store`: unknown, which is not "no app store".
  expect(publicBillingStatus({}).store).toBeUndefined();
});

test("a referral redemption sends only the bounded code and projects count-only progress", async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    bodies.push(body);
    if (body.action === "redeem")
      return json({
        enabled: true,
        status: "free",
        referral: {
          code: "AMBLE-7K2M9Q",
          amountCents: 500,
          friendsRedeemed: 3,
          friendsPaid: 2,
          creditGrantedCents: 500,
          creditPendingCents: 500,
          myRedemption: { status: "applied", amountCents: 500 },
        },
      });
    return json({ enabled: true, status: "free" });
  });
  const transport = createBillingTransport(
    CONFIG,
    async () => {},
    fetcher as unknown as typeof fetch,
  );
  const result = await transport.request({
    action: "redeem",
    hostId: HOST,
    accessToken: TOKEN,
    code: "amble-7k2m9q",
  });
  expect(bodies).toEqual([{ hostId: HOST, action: "redeem", code: "amble-7k2m9q" }]);
  expect(result.referral).toEqual({
    code: "AMBLE-7K2M9Q",
    amountCents: 500,
    amountCentsByTier: { premium: 500, ai: null, business: null },
    friendsRedeemed: 3,
    friendsPaid: 2,
    creditGrantedCents: 500,
    creditPendingCents: 500,
    myRedemption: { status: "applied", amountCents: 500 },
  });
});

test("a referral code is validated locally and no other action may carry one", async () => {
  const fetcher = vi.fn(async () => json({ enabled: true, status: "free" }));
  const transport = createBillingTransport(
    CONFIG,
    async () => {},
    fetcher as unknown as typeof fetch,
  );
  expect(
    (
      await transport.request({
        action: "redeem",
        hostId: HOST,
        accessToken: TOKEN,
        code: "bad code!",
      })
    ).code,
  ).toBe("BILLING_REQUEST_INVALID");
  expect(
    (
      await transport.request({
        action: "status",
        hostId: HOST,
        accessToken: TOKEN,
        code: "AMBLE-7K2M9Q",
      })
    ).code,
  ).toBe("BILLING_REQUEST_INVALID");
  expect(fetcher).not.toHaveBeenCalled();
});

test("a hostile referral reply cannot inflate a code, a count or a credit", () => {
  const status = publicBillingStatus({
    enabled: true,
    status: "free",
    referral: {
      code: "FREE-FOREVER-9999",
      amountCents: 5000000,
      friendsRedeemed: 99999999,
      friendsPaid: 99999999,
      creditGrantedCents: -1,
      creditPendingCents: 1e12,
      myRedemption: { status: "attacker", amountCents: 500 },
    },
  });
  expect(status.referral).toBeNull();
  const bounded = publicBillingStatus({
    enabled: true,
    status: "free",
    referral: {
      code: "AMBLE-7K2M9Q",
      amountCents: 500,
      friendsRedeemed: 2,
      friendsPaid: 1,
      creditGrantedCents: 500,
      creditPendingCents: 0,
      myRedemption: { status: "attacker", amountCents: 500 },
    },
  });
  expect(bounded.referral).toEqual({
    code: "AMBLE-7K2M9Q",
    amountCents: 500,
    amountCentsByTier: { premium: 500, ai: null, business: null },
    friendsRedeemed: 2,
    friendsPaid: 1,
    creditGrantedCents: 500,
    creditPendingCents: 0,
    myRedemption: null,
  });
});

test("billing surfaces the server detail for a guard refusal and drops it for other codes", async () => {
  const detail =
    "Your ai plan is still active. You can switch to premium on or after 2026-10-16T00:00:00.000Z.";
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "checkout")
      return json({ code: "BILLING_DOWNGRADE_NOT_ALLOWED", message: detail }, { status: 409 });
    return json(
      { code: "BILLING_BUSY", message: "server text that must not replace the copy" },
      {
        status: 409,
      },
    );
  });
  const transport = createBillingTransport(
    CONFIG,
    async () => {},
    fetcher as unknown as typeof fetch,
  );

  const downgrade = await transport.request({
    action: "checkout",
    hostId: HOST,
    accessToken: TOKEN,
    interval: "month",
    tier: "premium",
  });
  expect(downgrade.code).toBe("BILLING_DOWNGRADE_NOT_ALLOWED");
  expect(downgrade.message).toBe(detail);

  const busy = await transport.request({ action: "refresh", hostId: HOST, accessToken: TOKEN });
  expect(busy.code).toBe("BILLING_BUSY");
  expect(busy.message).toBe(null);
});

test("publicBillingStatus keeps only a bounded server detail for a detail-bearing code", () => {
  expect(
    publicBillingStatus({ code: "BILLING_ALREADY_SUBSCRIBED", message: "already active" }),
  ).toMatchObject({ code: "BILLING_ALREADY_SUBSCRIBED", message: "already active" });
  expect(publicBillingStatus({ code: "BILLING_ALREADY_SUBSCRIBED" }).message).toBe(null);
  expect(
    publicBillingStatus({ code: "BILLING_ALREADY_SUBSCRIBED", message: "x".repeat(301) }).message,
  ).toBe(null);
  expect(publicBillingStatus({ code: "BILLING_BUSY", message: "ignored" }).message).toBe(null);
});

test("publicBillingStatus carries only a parseable period end and a strict cancel flag", () => {
  expect(
    publicBillingStatus({
      enabled: true,
      status: "active",
      cancelAtPeriodEnd: true,
      paidUntil: "2026-10-16T00:00:00.000Z",
    }),
  ).toMatchObject({
    cancelAtPeriodEnd: true,
    paidUntil: "2026-10-16T00:00:00.000Z",
  });
  expect(publicBillingStatus({ paidUntil: "not-a-date", cancelAtPeriodEnd: "yes" })).toMatchObject({
    cancelAtPeriodEnd: false,
    paidUntil: null,
  });
  expect(publicBillingStatus({ paidUntil: "9".repeat(41) })).toMatchObject({ paidUntil: null });
});

test("per-tier display amounts are bounded and only a known tier passes through", () => {
  const status = publicBillingStatus({
    enabled: true,
    status: "active",
    tier: "ai",
    monthlyAmounts: { premium: 1500, ai: 100_000_001 },
    aiTier: true,
  });
  expect(status.tier).toBe("ai");
  // COMPAT(tierIds): Pro may be spelled pro; Business and Enterprise are held tiers.
  expect(publicBillingStatus({ tier: "pro" }).tier).toBe("ai");
  expect(publicBillingStatus({ tier: "business" }).tier).toBe("business");
  expect(status.monthlyAmounts).toEqual({ premium: 1500, ai: null });
  expect(
    publicBillingStatus({ tier: "platinum", monthlyAmounts: { premium: -1, ai: "10000" } }),
  ).toMatchObject({ tier: null, monthlyAmounts: { premium: null, ai: null } });
});

test("a tier is sent only on checkout and only from the known set", async () => {
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "checkout")
      return json({ kind: "checkout", url: "https://checkout.stripe.com/c/pay/fixture" });
    return json({ enabled: true, status: "free" });
  });
  const transport = createBillingTransport(
    CONFIG,
    async () => {},
    fetcher as unknown as typeof fetch,
  );
  await transport.request({
    action: "checkout",
    hostId: HOST,
    accessToken: TOKEN,
    interval: "month",
    tier: "ai",
  });
  expect(JSON.parse(String(fetcher.mock.calls[0]![1].body))).toMatchObject({
    action: "checkout",
    interval: "month",
    tier: "ai",
  });
  expect(
    (
      await transport.request({
        action: "status",
        hostId: HOST,
        accessToken: TOKEN,
        tier: "ai" as never,
      })
    ).code,
  ).toBe("BILLING_REQUEST_INVALID");
  expect(
    (
      await transport.request({
        action: "checkout",
        hostId: HOST,
        accessToken: TOKEN,
        interval: "month",
        tier: "enterprise" as never,
      })
    ).code,
  ).toBe("BILLING_REQUEST_INVALID");
});

test("an upgrade sends only the target tier and returns the server credit without opening a URL", async () => {
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    json({
      enabled: true,
      status: "active",
      tier: "premium",
      aiAvailable: true,
      aiTier: false,
      upgrade: {
        fromTier: "premium",
        toTier: "ai",
        priceCents: 10000,
        creditCents: 3750,
        amountDueCents: 6250,
        leftoverCents: 0,
        remainingDays: 25,
        periodDays: 30,
        leftoverPolicy: "forfeited",
      },
    }),
  );
  const openUrl = vi.fn(async () => {});
  const transport = createBillingTransport(CONFIG, openUrl, fetcher as unknown as typeof fetch);
  const result = await transport.request({
    action: "upgrade",
    hostId: HOST,
    accessToken: TOKEN,
    tier: "ai",
  });
  const body = JSON.parse(String(fetcher.mock.calls[0]![1].body));
  expect(body).toMatchObject({ action: "upgrade", tier: "ai" });
  expect(body).not.toHaveProperty("interval");
  expect(openUrl).not.toHaveBeenCalled();
  expect(result.upgrade).toMatchObject({ creditCents: 3750, amountDueCents: 6250 });
});

test("an upgrade without a tier is refused and a forged quote is dropped", async () => {
  const fetcher = vi.fn(async () =>
    json({
      enabled: true,
      status: "active",
      upgrade: {
        fromTier: "premium",
        toTier: "ai",
        priceCents: 10000,
        creditCents: "9999",
        amountDueCents: 0,
        leftoverCents: 10000,
        remainingDays: 30,
        periodDays: 30,
        leftoverPolicy: "forfeited",
      },
    }),
  );
  const transport = createBillingTransport(
    CONFIG,
    async () => {},
    fetcher as unknown as typeof fetch,
  );
  expect(
    (await transport.request({ action: "upgrade", hostId: HOST, accessToken: TOKEN })).code,
  ).toBe("BILLING_REQUEST_INVALID");
  expect(
    (await transport.request({ action: "upgrade", hostId: HOST, accessToken: TOKEN, tier: "ai" }))
      .upgrade,
  ).toBeNull();
});

test("a Amble Cloud checkout sends only the checkout tier and opens only a Stripe URL", async () => {
  const bodies: Record<string, unknown>[] = [];
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    bodies.push(body);
    if (body.action === "checkout")
      return json({ kind: "checkout", url: "https://checkout.stripe.com/c/pay/cloud" });
    return json({
      enabled: true,
      status: "free",
      cloud: {
        state: "none",
        source: null,
        monthlyAmountCents: 1500,
        paidUntil: null,
        cancelAtPeriodEnd: false,
        overlap: false,
      },
    });
  });
  const openUrl = vi.fn(async () => {});
  const transport = createBillingTransport(CONFIG, openUrl, fetcher as unknown as typeof fetch);
  const result = await transport.request({
    action: "checkout",
    hostId: HOST,
    accessToken: TOKEN,
    interval: "month",
    tier: "cloud",
  });
  expect(bodies[0]).toEqual({ hostId: HOST, action: "checkout", interval: "month", tier: "cloud" });
  expect(openUrl).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/cloud");
  expect(result.cloud).toMatchObject({ state: "none", monthlyAmountCents: 1500 });
  // The add-on is never a plan change, and a portal or status call cannot carry a tier.
  for (const input of [
    { action: "upgrade" as const, tier: "cloud" as const },
    { action: "portal" as const, tier: "cloud" as const },
    { action: "status" as const, tier: "cloud" as const },
  ]) {
    const refused = await transport.request({ hostId: HOST, accessToken: TOKEN, ...input });
    expect(refused.code).toBe("BILLING_REQUEST_INVALID");
  }
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("the Amble Cloud projection keeps only server-authored, bounded fields", () => {
  const cloud = publicBillingStatus({
    enabled: true,
    cloud: {
      state: "active",
      source: "addon",
      monthlyAmountCents: 1500,
      paidUntil: "2026-12-01T00:00:00Z",
      cancelAtPeriodEnd: true,
      overlap: false,
      price: "price_secret",
      subscription: "sub_secret",
    },
  }).cloud;
  expect(cloud).toEqual({
    state: "active",
    source: "addon",
    monthlyAmountCents: 1500,
    paidUntil: "2026-12-01T00:00:00.000Z",
    cancelAtPeriodEnd: true,
    overlap: false,
  });
  expect(publicBillingStatus({ enabled: true }).cloud).toBeNull();
  expect(publicBillingStatus({ cloud: { state: "gold" } }).cloud).toBeNull();
  expect(
    publicBillingStatus({ cloud: { state: "none", monthlyAmountCents: -5 } }).cloud,
  ).toMatchObject({
    monthlyAmountCents: null,
  });
  expect(publicBillingStatus({ code: "BILLING_CLOUD_INCLUDED" }).code).toBe(
    "BILLING_CLOUD_INCLUDED",
  );
});

test("a yearly Business checkout carries its seats and projects the new reply fields", async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const opened: string[] = [];
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    bodies.push(body);
    if (body.action === "checkout")
      return json({ url: "https://checkout.stripe.com/c/pay/cs_test_1", kind: "checkout" });
    return json({
      enabled: true,
      status: "active",
      interval: "year",
      tier: "business",
      seats: 5,
      annualAmounts: { premium: 16500, pro: 50000 },
      business: {
        monthlyCentsPerSeat: 2500,
        annualCentsPerSeat: 25000,
        minSeats: 3,
        maxSeats: 1000,
      },
    });
  });
  const transport = createBillingTransport(
    CONFIG,
    async (url: string) => {
      opened.push(url);
    },
    fetcher as unknown as typeof fetch,
  );
  const result = await transport.request({
    action: "checkout",
    hostId: HOST,
    accessToken: TOKEN,
    interval: "year",
    tier: "business",
    seats: 5,
  });
  expect(bodies[0]).toEqual({
    hostId: HOST,
    action: "checkout",
    interval: "year",
    tier: "business",
    seats: 5,
  });
  expect(result.interval).toBe("year");
  expect(result.tier).toBe("business");
  expect(result.seats).toBe(5);
  expect(result.annualAmounts).toEqual({ premium: 16500, ai: 50000 });
  expect(result.business?.maxSeats).toBe(1000);
  // Seats are refused for any other plan.
  const refused = await transport.request({
    action: "checkout",
    hostId: HOST,
    accessToken: TOKEN,
    interval: "year",
    tier: "ai",
    seats: 3,
  });
  expect(refused.code).toBe("BILLING_REQUEST_INVALID");
});
