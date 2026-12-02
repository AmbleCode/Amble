import { describe, expect, it } from "vitest";
import { POOL_BENCH_MS, planPoolRecovery } from "./failure-policy.js";

const now = 1_800_000_000_000;

describe("planPoolRecovery (failure routes)", () => {
  it("retries the same credential on the first 429, rotates on the second", () => {
    const first = planPoolRecovery({ message: "429 Too Many Requests", now });
    expect(first).toEqual({ action: "retry-same" });
    const second = planPoolRecovery({ message: "429 Too Many Requests", retriedSame: true, now });
    expect(second).toMatchObject({
      action: "rotate",
      bench: { status: "exhausted", scope: "credential", ttlMs: POOL_BENCH_MS.default },
    });
  });

  it("rotates a quota-shaped usage limit immediately", () => {
    const plan = planPoolRecovery({ message: "usage_limit_reached for this account", now });
    expect(plan).toMatchObject({ action: "rotate", bench: { reason: "usage" } });
  });

  it("rotates on billing failures with a one hour bench", () => {
    const plan = planPoolRecovery({ message: "402 insufficient credits", now });
    expect(plan).toMatchObject({
      action: "rotate",
      bench: { reason: "billing", ttlMs: POOL_BENCH_MS.default },
    });
  });

  it("refreshes an OAuth grant on 401 before rotating", () => {
    const plan = planPoolRecovery({ message: "401 unauthorized", oauth: true, now });
    expect(plan).toMatchObject({
      action: "refresh-then-rotate",
      bench: { ttlMs: POOL_BENCH_MS.authentication },
    });
    const afterRefresh = planPoolRecovery({
      message: "401 unauthorized",
      oauth: true,
      refreshTried: true,
      now,
    });
    expect(afterRefresh.action).toBe("rotate");
  });

  it("rotates an API key 401 without a refresh", () => {
    expect(planPoolRecovery({ message: "401 invalid api key", now }).action).toBe("rotate");
  });

  it("marks a revoked grant dead with no timed recovery", () => {
    const plan = planPoolRecovery({ message: "error: refresh_token_reused", oauth: true, now });
    expect(plan).toMatchObject({
      action: "rotate",
      bench: { status: "dead", ttlMs: null, reason: "terminal-authentication" },
    });
  });

  it("benches only the model for an entitlement failure, until reset", () => {
    const plan = planPoolRecovery({
      message: "The 'gpt-5-codex' model is not supported when using Codex with a ChatGPT account",
      model: "gpt-5-codex",
      now,
    });
    expect(plan).toMatchObject({
      action: "rotate",
      bench: { scope: "model", ttlMs: POOL_BENCH_MS.entitlement, reason: "entitlement" },
    });
  });

  it("benches only the model for Anthropic's generic 429", () => {
    const plan = planPoolRecovery({
      message: "429 rate_limit_error",
      service: "anthropic",
      model: "claude-opus",
      retriedSame: true,
      now,
    });
    expect(plan).toMatchObject({ action: "rotate", bench: { scope: "model" } });
  });

  // Model cooldowns: a spent Claude plan window cannot clear on a retry.
  it.each([
    '429 rate_limit_error "representative-claim": "five_hour"',
    '429 rate_limit_error "rateLimitType": "seven_day"',
  ])("benches the whole credential at once for a spent account-wide window (%s)", (message) => {
    const plan = planPoolRecovery({ message, service: "anthropic", model: "claude-opus", now });
    expect(plan).toMatchObject({
      action: "rotate",
      bench: { scope: "credential", reason: "usage", ttlMs: POOL_BENCH_MS.default },
    });
  });

  it.each([
    "You've hit your Opus limit · resets 3pm (America/Chicago)",
    "You’ve reached your Sonnet weekly limit",
    "Opus weekly limit reached ∙ resets 3pm",
    '429 rate_limit_error "representative-claim": "seven_day_opus"',
  ])("benches only the model for a spent model-family window (%s)", (message) => {
    const plan = planPoolRecovery({ message, model: "claude-opus-4", now });
    expect(plan).toMatchObject({ action: "rotate", bench: { scope: "model", reason: "usage" } });
  });

  it("benches the credential for a family window when the model is unknown", () => {
    const plan = planPoolRecovery({ message: "You've hit your Opus limit", now });
    expect(plan).toMatchObject({ action: "rotate", bench: { scope: "credential" } });
  });

  it.each([
    "You've hit your session limit · resets 3pm",
    "You've hit your weekly limit",
    "5-hour limit reached ∙ resets 3pm",
    "You've hit your limit · resets 3pm",
  ])("keeps an account-wide limit on the whole credential (%s)", (message) => {
    const plan = planPoolRecovery({ message, service: "anthropic", model: "claude-opus", now });
    expect(plan).toMatchObject({ action: "rotate", bench: { scope: "credential" } });
  });

  it("does not rotate on aggregator upstream throttling", () => {
    const plan = planPoolRecovery({
      message: "Provider returned error 429: model is temporarily rate-limited upstream",
      now,
    });
    expect(plan).toEqual({ action: "defer-fallback" });
  });

  it("uses the short bench when the only credential fails transiently", () => {
    const plan = planPoolRecovery({ message: "429 rate limit", sole: true, now });
    expect(plan).toMatchObject({
      action: "rotate",
      bench: { ttlMs: POOL_BENCH_MS.soleTransient },
    });
  });

  it("prefers a provider reset hint over the default bench", () => {
    const plan = planPoolRecovery({
      message: "402 insufficient credits",
      resetAt: now + 10 * 60_000,
      now,
    });
    expect(plan).toMatchObject({ bench: { ttlMs: 10 * 60_000 } });
  });

  it("leaves the pool alone for overload and region failures", () => {
    expect(planPoolRecovery({ message: "529 overloaded", now })).toEqual({ action: "none" });
    expect(
      planPoolRecovery({ message: "country, region, or territory not supported", now }),
    ).toEqual({ action: "none" });
  });
});
