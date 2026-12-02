import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { createCodexUsageResets, resolveCodexUsageHome } from "./usage-resets.js";

function fixture(overrides: { accountId?: string | null; credits?: unknown; type?: string } = {}) {
  const calls: Array<{ method: string; params?: unknown }> = [];
  const dispose = vi.fn(async () => {});
  const consume = vi.fn(async () => ({ outcome: "reset" }));
  const request = vi.fn(async (method: string, params?: unknown) => {
    calls.push({ method, params });
    if (method === "account/read") return { account: { type: overrides.type ?? "chatgpt" } };
    if (method === "account/rateLimits/read")
      return {
        accountId: "accountId" in overrides ? overrides.accountId : "account-a",
        rateLimitResetCredits:
          "credits" in overrides ? overrides.credits : { availableCount: 2, credits: null },
      };
    if (method === "account/rateLimitResetCredit/consume") return consume();
    return {};
  });
  const adapter = createCodexUsageResets({
    logger: pino({ level: "silent" }),
    runtimeSettings: () => undefined,
    resolveHome: async () => "/fixture/codex",
    connect: async () => ({ request, notify: vi.fn(), dispose }),
    now: () => 1_000_000,
  });
  return { adapter, request, calls, consume, dispose };
}

describe("Codex earned resets", () => {
  it.each([null, []])("uses authoritative count when details are %j", async (credits) => {
    expect(
      await fixture({ credits: { availableCount: 3, credits } }).adapter.read({}, "account-a"),
    ).toEqual({ status: "ready", availableCount: 3, expiresAt: null });
  });
  it("shows only future expiry of available supported credits without deriving the count", async () => {
    const result = await fixture({
      credits: {
        availableCount: 9,
        credits: [
          { status: "available", resetType: "codexRateLimits", expiresAt: 1100 },
          { status: "available", resetType: "codexRateLimits", expiresAt: 900 },
          { status: "redeemed", resetType: "codexRateLimits", expiresAt: 1001 },
        ],
      },
    }).adapter.read({}, "account-a");
    expect(result).toEqual({
      status: "ready",
      availableCount: 9,
      expiresAt: new Date(1100_000).toISOString(),
    });
  });
  it.each([{ accountId: "other" }, { accountId: null }, { type: "apiKey" }, { credits: null }])(
    "denies unverified/unsupported accounts %j",
    async (options) => {
      const f = fixture(options);
      await expect(
        f.adapter.consume({}, "account-a", "same-key", () => true),
      ).rejects.toMatchObject({ code: "usage_reset_unavailable" });
      expect(f.consume).not.toHaveBeenCalled();
      expect(f.dispose).toHaveBeenCalledOnce();
    },
  );
  it("does not resolve direct-token input to a different default account", async () => {
    await expect(resolveCodexUsageHome({ accessToken: "fixture-token" })).rejects.toMatchObject({
      reason: "token_only",
    });
  });
  it("rechecks authorization after awaited initialization/account reads", async () => {
    const f = fixture();
    await expect(f.adapter.consume({}, "account-a", "same-key", () => false)).rejects.toMatchObject(
      { code: "permission_denied" },
    );
    expect(f.consume).not.toHaveBeenCalled();
  });
  it.each(["reset", "alreadyRedeemed", "nothingToReset", "noCredit"])(
    "preserves outcome %s, key and process disposal",
    async (outcome) => {
      const f = fixture();
      f.consume.mockResolvedValue({ outcome });
      expect(await f.adapter.consume({}, "account-a", "same-key", () => true)).toBe(outcome);
      expect(f.calls.at(-1)).toEqual({
        method: "account/rateLimitResetCredit/consume",
        params: { idempotencyKey: "same-key" },
      });
      expect(f.dispose).toHaveBeenCalledOnce();
      expect(f.calls.some((call) => call.method.startsWith("thread/"))).toBe(false);
    },
  );
  it("keeps unknown-result retries on the caller's idempotency key", async () => {
    const f = fixture();
    f.consume.mockRejectedValueOnce(new Error("private provider details"));
    await expect(f.adapter.consume({}, "account-a", "same-key", () => true)).rejects.toMatchObject({
      code: "usage_reset_result_unknown",
      message: "usage_reset_result_unknown",
    });
    await f.adapter.consume({}, "account-a", "same-key", () => true);
    expect(
      f.calls.filter((call) => call.method.endsWith("/consume")).map((call) => call.params),
    ).toEqual([{ idempotencyKey: "same-key" }, { idempotencyKey: "same-key" }]);
  });
  it("retains known outcome if cleanup fails", async () => {
    const f = fixture();
    f.dispose.mockRejectedValue(new Error("cleanup"));
    expect(await f.adapter.consume({}, "account-a", "same-key", () => true)).toBe("reset");
  });
});
