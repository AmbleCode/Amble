import { describe, expect, test } from "vitest";
import { AccountUsageSchema } from "./account-usage.js";

const reset = "2026-12-01T00:00:00.000Z";
const available = (id: string, period: string, limit: number) => ({
  id,
  state: "available",
  used: 1,
  limit,
  remaining: limit - 1,
  period,
  resetAt: reset,
});
const base = [
  available("relay", "utc-month", 100),
  available("relay-requests", "utc-month", 100),
  available("video", "utc-month", 100),
  available("voice", "utc-day", 100),
];
const aiMeter = available("ai", "paid-term", 100);
const report = (tier: string, meters: unknown[]) => ({
  userId: "00000000-0000-4000-8000-000000000001",
  fetchedAt: "2026-11-17T00:00:00.000Z",
  tier,
  meters,
});

describe("COMPAT(ambleAiRemoved) account usage", () => {
  test("an old host reply with the ai meter and ai tier still parses", () => {
    expect(AccountUsageSchema.safeParse(report("ai", [...base, aiMeter])).success).toBe(true);
  });

  test("a new host reply without the ai meter parses", () => {
    expect(AccountUsageSchema.safeParse(report("pro", base)).success).toBe(true);
  });

  test.each(["free", "premium", "ai", "pro", "business", "enterprise"])(
    "accepts tier %s",
    (tier) => {
      expect(AccountUsageSchema.safeParse(report(tier, base)).success).toBe(true);
    },
  );

  test("still requires the four remaining meters", () => {
    expect(AccountUsageSchema.safeParse(report("pro", base.slice(1))).success).toBe(false);
    expect(
      AccountUsageSchema.safeParse(report("pro", [...base.slice(0, 3), aiMeter])).success,
    ).toBe(false);
  });

  test("rejects an unknown tier", () => {
    expect(AccountUsageSchema.safeParse(report("platinum", base)).success).toBe(false);
  });
});
