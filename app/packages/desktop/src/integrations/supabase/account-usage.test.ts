import { expect, test, vi } from "vitest";
import { createAccountUsageTransport } from "./account-usage.js";
const userId = "11111111-1111-4111-8111-111111111111";
const periods: Record<string, string> = { voice: "utc-day", ai: "paid-term" };
const report = {
  userId,
  tier: "ai",
  fetchedAt: "2026-10-05T16:00:00Z",
  meters: ["relay", "relay-requests", "video", "voice", "ai"].map((id) => ({
    id,
    state: "available",
    used: 1,
    limit: 100,
    remaining: 99,
    held: 0,
    period: periods[id] ?? "utc-month",
    resetAt: "2026-11-01T00:00:00Z",
    estimated: id === "video",
  })),
};
const config = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_abcdefghijklmnop",
};
const identity = () => ({
  userId,
  accessToken: "fixture-bearer-aaaaaaaaaaa",
  signal: new AbortController().signal,
});
test("Main sends only its credential to a fixed service and strips secret response fields", async () => {
  const fetcher = vi.fn(async (url: unknown, init?: RequestInit) => {
    expect(url).toBe(`${config.projectUrl}/functions/v1/amble-account-usage`);
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
    expect(init?.redirect).toBe("error");
    expect(new Headers(init?.headers).get("authorization")).toBe(
      `Bearer ${identity().accessToken}`,
    );
    return Response.json({ ...report, accessToken: "private", hostId: "private" });
  });
  expect(await createAccountUsageTransport(config, fetcher)(identity())).toEqual(report);
});
test("wrong-account and denied reports refuse before renderer delivery", async () => {
  const read = createAccountUsageTransport(config, async () =>
    Response.json({ ...report, userId: "22222222-2222-4222-8222-222222222222" }),
  );
  await expect(read(identity())).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  await expect(
    createAccountUsageTransport(
      config,
      async () => new Response("private", { status: 401 }),
    )(identity()),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
test("oversized, malformed and thrown service responses reveal no private text", async () => {
  for (const fetcher of [
    async () => new Response("x".repeat(16385)),
    async () => Response.json({ secret: "private" }),
    async () => {
      throw new Error("credential private");
    },
  ]) {
    await expect(createAccountUsageTransport(config, fetcher)(identity())).rejects.toThrow(
      /^ACCOUNT_REQUEST_FAILED$/,
    );
  }
});
