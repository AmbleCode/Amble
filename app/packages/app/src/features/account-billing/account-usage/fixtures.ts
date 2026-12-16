import type { AccountUsage } from "@getpaseo/protocol/account-usage";

/** Synthetic test evidence only; never imported by the product. */
export function usageFixture(userId = "11111111-1111-4111-8111-111111111111"): AccountUsage {
  return {
    userId,
    tier: "ai",
    fetchedAt: "2026-10-05T16:00:00Z",
    meters: [
      {
        id: "relay",
        state: "available",
        used: 1_250_000_000,
        limit: 5_000_000_000,
        remaining: 3_750_000_000,
        held: 0,
        period: "utc-month",
        resetAt: "2026-11-01T00:00:00Z",
        estimated: false,
      },
      {
        id: "relay-requests",
        state: "available",
        used: 2340,
        limit: 20000,
        remaining: 17660,
        held: 0,
        period: "utc-month",
        resetAt: "2026-11-01T00:00:00Z",
        estimated: false,
      },
      {
        id: "video",
        state: "available",
        used: 85_000_000_000,
        limit: 100_000_000_000,
        remaining: 15_000_000_000,
        held: 0,
        period: "utc-month",
        resetAt: "2026-11-01T00:00:00Z",
        estimated: true,
      },
      {
        id: "voice",
        state: "available",
        used: 3600,
        limit: 14400,
        remaining: 10800,
        held: 0,
        period: "utc-day",
        resetAt: "2026-10-06T00:00:00Z",
        estimated: false,
      },
      {
        id: "ai",
        state: "available",
        used: 40,
        limit: 100,
        remaining: 45,
        held: 15,
        period: "paid-term",
        resetAt: "2026-10-20T15:30:00Z",
        estimated: false,
      },
    ],
  };
}

export function freeUsageFixture(userId?: string): AccountUsage {
  const report = usageFixture(userId);
  report.tier = "free";
  report.meters[0] = {
    ...report.meters[0],
    used: 500_000_000,
    limit: 3_000_000_000,
    remaining: 2_500_000_000,
  };
  report.meters[1] = {
    ...report.meters[1],
    used: 1200,
    limit: 6000,
    remaining: 4800,
  };
  report.meters[2] = {
    ...report.meters[2],
    state: "not-included",
    used: null,
    limit: 0,
    remaining: null,
    held: 0,
    estimated: false,
  };
  report.meters[3] = {
    ...report.meters[3],
    state: "not-included",
    used: null,
    limit: 0,
    remaining: null,
    held: 0,
  };
  report.meters[4] = {
    ...report.meters[4],
    state: "not-included",
    used: null,
    limit: 0,
    remaining: null,
    held: 0,
  };
  report.remoteViewingMonthly = {
    id: "remote-viewing",
    state: "available",
    used: 900,
    limit: 3600,
    remaining: 2700,
    held: 0,
    period: "utc-month",
    resetAt: "2026-11-01T00:00:00Z",
    estimated: false,
  };
  return report;
}
