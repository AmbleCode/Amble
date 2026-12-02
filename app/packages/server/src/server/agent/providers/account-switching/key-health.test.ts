import { describe, expect, test } from "vitest";
import { ProviderKeyHealth } from "./key-health.js";

describe("ProviderKeyHealth", () => {
  test("a failed key cools down, then recovers on its own", () => {
    let now = 1_000;
    const health = new ProviderKeyHealth(() => now);
    health.recordFailure("k1", "authentication", null);
    expect(health.isCooling("k1")).toBe(true);
    now += 10 * 60_000 + 1;
    expect(health.isCooling("k1")).toBe(false);
  });
  test("a provider reset hint extends the cooldown, bounded", () => {
    let now = 0;
    const health = new ProviderKeyHealth(() => now);
    health.recordFailure("k1", "usage", now + 60 * 60_000);
    now += 30 * 60_000;
    expect(health.isCooling("k1")).toBe(true);
    health.recordFailure("k2", "usage", now + 365 * 24 * 3_600_000);
    now += 6 * 3_600_000 + 1;
    expect(health.isCooling("k2")).toBe(false);
  });
  test("success clears; non-account kinds never cool", () => {
    const health = new ProviderKeyHealth(() => 0);
    health.recordFailure("k1", "rate", null);
    health.recordSuccess("k1");
    expect(health.isCooling("k1")).toBe(false);
    health.recordFailure("k2", "overloaded", null);
    expect(health.isCooling("k2")).toBe(false);
  });
});

describe("ProviderKeyHealth pool benches", () => {
  test("a model-scoped bench leaves the connection's other models usable", () => {
    const health = new ProviderKeyHealth(() => 0);
    health.recordBench(
      "k1",
      { status: "exhausted", scope: "model", ttlMs: 3_600_000, reason: "rate" },
      "opus",
    );
    expect(health.isCooling("k1", "opus")).toBe(true);
    expect(health.isCooling("k1", "sonnet")).toBe(false);
    expect(health.isCooling("k1")).toBe(false);
  });

  test("a dead connection never recovers on a timer and returns on reset", () => {
    let now = 0;
    const health = new ProviderKeyHealth(() => now);
    health.recordBench("k1", {
      status: "dead",
      scope: "credential",
      ttlMs: null,
      reason: "terminal-authentication",
    });
    now += 400 * 24 * 3_600_000;
    expect(health.isDead("k1")).toBe(true);
    health.reset("k1");
    expect(health.isDead("k1")).toBe(false);
  });

  test("a success clears the model bench it served", () => {
    const health = new ProviderKeyHealth(() => 0);
    health.recordBench(
      "k1",
      { status: "exhausted", scope: "model", ttlMs: 60_000, reason: "rate" },
      "opus",
    );
    health.recordSuccess("k1", "opus");
    expect(health.isCooling("k1", "opus")).toBe(false);
  });
});
