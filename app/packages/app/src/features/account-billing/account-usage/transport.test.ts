import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AccountUsageSchema } from "@getpaseo/protocol/account-usage";
import { readAccountUsage } from "./transport";
import { freeUsageFixture, usageFixture } from "./fixtures";
const account = vi.hoisted(() => ({
  current: true,
  generation: 1,
  bridge: undefined as undefined | { usage: () => Promise<unknown> },
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => account.bridge,
  getAccountSessionGeneration: () => account.generation,
  isAccountSessionCurrent: (_userId: string, generation: number) =>
    account.current && generation === account.generation,
  accountServiceConfiguration: () => ({
    url: "https://abcdefghijklmnopqrst.supabase.co",
    key: "sb_publishable_fixture",
  }),
  getAccountAccessToken: async () => "fixture-token-aaaaaaaaaaaa",
}));
beforeEach(() => {
  account.current = true;
  account.generation = 1;
  account.bridge = undefined;
});
afterEach(() => vi.unstubAllGlobals());
test("authenticated fixed-origin read strips secret fields and accepts real zero", async () => {
  const report = usageFixture();
  report.meters[0].used = 0;
  report.meters[0].remaining = report.meters[0].limit;
  const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
    expect(init?.method).toBe("GET");
    expect(init?.redirect).toBe("error");
    expect(init?.credentials).toBe("omit");
    expect(new Headers(init?.headers).get("authorization")).toContain("Bearer fixture-token");
    return Response.json({ ...report, accessToken: "private" });
  });
  vi.stubGlobal("fetch", fetcher);
  expect(await readAccountUsage(report.userId)).toEqual(report);
  expect(fetcher.mock.calls[0][0]).toBe(
    "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-account-usage",
  );
});
test("late desktop response is denied after account session changes", async () => {
  const report = usageFixture();
  account.bridge = {
    usage: async () => {
      account.generation++;
      return report;
    },
  };
  await expect(readAccountUsage(report.userId)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
test("another account's reply cannot cross the bridge", async () => {
  account.bridge = { usage: async () => usageFixture("22222222-2222-4222-8222-222222222222") };
  await expect(readAccountUsage(usageFixture().userId)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
test.each([401, 403, 404, 503])(
  "HTTP %i stays unavailable/denied and never becomes zero",
  async (status) => {
    vi.stubGlobal("fetch", async () => Response.json({ secret: "private" }, { status }));
    await expect(readAccountUsage(usageFixture().userId)).rejects.toThrow(
      status === 401 || status === 403 ? "ACCOUNT_AUTH_REQUIRED" : "ACCOUNT_REQUEST_FAILED",
    );
  },
);
test("oversized and malformed reports collapse to a bounded failure", async () => {
  vi.stubGlobal("fetch", async () => new Response("x".repeat(16385)));
  await expect(readAccountUsage(usageFixture().userId)).rejects.toThrow(/^ACCOUNT_REQUEST_FAILED$/);
  account.bridge = { usage: async () => ({ ...usageFixture(), meters: [] }) };
  await expect(readAccountUsage(usageFixture().userId)).rejects.toThrow(/^ACCOUNT_REQUEST_FAILED$/);
});
test("contract rejects negative amounts, duplicate meters and fake available balances", () => {
  const report = usageFixture();
  report.meters[0].used = -1;
  expect(AccountUsageSchema.safeParse(report).success).toBe(false);
  report.meters[0] = report.meters[1];
  expect(AccountUsageSchema.safeParse(report).success).toBe(false);
  const other = usageFixture();
  other.meters[0].remaining = null;
  expect(AccountUsageSchema.safeParse(other).success).toBe(false);
});
