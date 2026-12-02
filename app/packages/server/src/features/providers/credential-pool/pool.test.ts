import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { planPoolRecovery } from "./failure-policy.js";
import { CredentialPool } from "./pool.js";

let home: string;
let clock = 1_800_000_000_000;
const now = () => clock;

function open(random = () => 0) {
  return new CredentialPool({ home, now, random });
}
function add(
  pool: CredentialPool,
  name: string,
  extra: Partial<Parameters<CredentialPool["addEntry"]>[0]> = {},
) {
  return pool.addEntry({
    provider: "anthropic",
    connectionId: `direct-key-${name}`,
    label: name,
    authType: "api_key",
    source: "manual",
    ...extra,
  }).entry;
}

beforeEach(() => {
  home = mkdtempSync(path.join(os.tmpdir(), "pool-"));
  clock = 1_800_000_000_000;
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("CredentialPool", () => {
  it("appends entries in priority order and survives a reopen", () => {
    const pool = open();
    add(pool, "a");
    add(pool, "b");
    expect(
      open()
        .list("anthropic")
        .map((e) => e.label),
    ).toEqual(["a", "b"]);
  });

  it("flags a second login to the same account and honors a requested priority", () => {
    const pool = open();
    add(pool, "a", { accountFingerprint: "acct-1" });
    const second = pool.addEntry({
      provider: "anthropic",
      connectionId: "cli-account-2",
      label: "b",
      authType: "oauth",
      source: "manual:oauth",
      accountFingerprint: "acct-1",
      priority: 0,
    });
    expect(second.sameAccountAs).toBeDefined();
    expect(pool.list("anthropic")[0].label).toBe("b");
  });

  it("selects by fill_first, round_robin and least_used", () => {
    const pool = open();
    const a = add(pool, "a");
    const b = add(pool, "b");
    expect(pool.select("anthropic")?.id).toBe(a.id);
    pool.setStrategy("anthropic", "round_robin");
    expect(pool.select("anthropic")?.id).toBe(b.id);
    expect(pool.select("anthropic")?.id).toBe(a.id);
    pool.setStrategy("anthropic", "least_used");
    expect(pool.select("anthropic")?.id).toBe(b.id);
  });

  it("peek does not count a use", () => {
    const pool = open();
    const a = add(pool, "a");
    pool.peek("anthropic");
    expect(pool.get("anthropic", a.id)?.requestCount).toBe(0);
  });

  it("benches an exhausted entry, rotates, and returns it when the bench ends", () => {
    const pool = open();
    const a = add(pool, "a");
    const b = add(pool, "b");
    const plan = planPoolRecovery({ message: "402 insufficient credits", now: clock });
    if (plan.action !== "rotate") throw new Error("expected rotate");
    expect(pool.markFailure({ provider: "anthropic", id: a.id, bench: plan.bench })?.id).toBe(b.id);
    expect(pool.peek("anthropic")?.id).toBe(b.id);
    clock += 61 * 60_000;
    expect(pool.peek("anthropic")?.id).toBe(a.id);
  });

  it("benches only one model for a model-scoped failure", () => {
    const pool = open();
    const a = add(pool, "a");
    const plan = planPoolRecovery({
      message: "429 rate_limit_error",
      service: "anthropic",
      model: "opus",
      retriedSame: true,
      now: clock,
    });
    if (plan.action !== "rotate") throw new Error("expected rotate");
    pool.markFailure({ provider: "anthropic", id: a.id, bench: plan.bench, model: "opus" });
    expect(pool.peek("anthropic", { model: "opus" })).toBeUndefined();
    expect(pool.peek("anthropic", { model: "sonnet" })?.id).toBe(a.id);
  });

  it("keeps a dead entry out of rotation until reset", () => {
    const pool = open();
    const a = add(pool, "a", { authType: "oauth" });
    const plan = planPoolRecovery({ message: "refresh_token_reused", oauth: true, now: clock });
    if (plan.action !== "rotate") throw new Error("expected rotate");
    pool.markFailure({ provider: "anthropic", id: a.id, bench: plan.bench });
    clock += 365 * 24 * 3_600_000;
    expect(pool.peek("anthropic")).toBeUndefined();
    expect(pool.nextAvailableAt("anthropic")).toBeNull();
    pool.resetStatus("anthropic", a.id);
    expect(pool.peek("anthropic")?.id).toBe(a.id);
  });

  it("returns no recovery when the only entry just failed", () => {
    const pool = open();
    const a = add(pool, "a");
    const plan = planPoolRecovery({ message: "402 insufficient credits", sole: true, now: clock });
    if (plan.action !== "rotate") throw new Error("expected rotate");
    expect(
      pool.markFailure({ provider: "anthropic", id: a.id, bench: plan.bench }),
    ).toBeUndefined();
  });

  it("suppresses a removed seeded source until it is added again", () => {
    const pool = open();
    const a = add(pool, "env", { source: "env:ANTHROPIC_API_KEY" });
    pool.removeEntry("anthropic", a.id);
    expect(pool.isSourceSuppressed("anthropic", "env:ANTHROPIC_API_KEY")).toBe(true);
    add(pool, "env", { source: "env:ANTHROPIC_API_KEY" });
    expect(pool.isSourceSuppressed("anthropic", "env:ANTHROPIC_API_KEY")).toBe(false);
  });

  it("leases the least-leased entry and honors the concurrency cap", () => {
    const pool = open();
    const a = add(pool, "a");
    const b = add(pool, "b");
    expect(pool.acquireLease("anthropic")?.id).toBe(a.id);
    expect(pool.acquireLease("anthropic")?.id).toBe(b.id);
    expect(pool.acquireLease("anthropic")).toBeUndefined();
    pool.releaseLease(a.id);
    expect(pool.acquireLease("anthropic")?.id).toBe(a.id);
  });

  it("keeps a corrupt file aside and starts empty", async () => {
    const { writeFileSync, readdirSync } = await import("node:fs");
    writeFileSync(path.join(home, "credential-pool.json"), "{ nope");
    expect(open().list("anthropic")).toEqual([]);
    expect(readdirSync(home).some((name) => name.includes("corrupt"))).toBe(true);
  });
});
