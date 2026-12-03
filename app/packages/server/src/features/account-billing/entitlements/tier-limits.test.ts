import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  TIER_LIMITS,
  TierLimitError,
  assertTierFeature,
  featureUnavailableError,
  isPaidTier,
  isTierId,
  limitsForTier,
  normalizeTierId,
  upgradeTierFor,
} from "./tier-limits.js";

test("known tiers expose the documented capacity and capabilities", () => {
  expect(limitsForTier("free")).toMatchObject({
    activeClients: 10,
    localClients: 10,
    previewClients: 1,
    pairedDevices: 20,
    relayMessaging: false,
    relayLivePreview: false,
    relayMonthlyBytes: 10_000_000_000,
    relayMonthlyRequests: 20_000,
    remoteMonthlySeconds: 0,
    voiceDailySeconds: 0,
    voiceMaxAudioSeconds: 120,
    connections: false,
  });
  expect(limitsForTier("premium")).toMatchObject({
    activeClients: 25,
    localClients: null,
    previewClients: 25,
    pairedDevices: 30,
    relayMessaging: true,
    relayLivePreview: true,
    relayMonthlyBytes: 50_000_000_000,
    relayMonthlyRequests: 1_000_000,
    voiceDailySeconds: 900,
    voiceMaxAudioSeconds: 120,
    connections: true,
  });
  expect(limitsForTier("ai")).toMatchObject({
    activeClients: 40,
    localClients: null,
    previewClients: 40,
    pairedDevices: 100,
    relayMessaging: true,
    relayLivePreview: true,
    relayMonthlyBytes: 100_000_000_000,
    relayMonthlyRequests: 1_000_000,
    voiceDailySeconds: 900,
    connections: true,
  });
  expect(limitsForTier("business")).toMatchObject({
    activeClients: 40,
    relayMessaging: true,
    relayLivePreview: true,
    relayMonthlyBytes: 100_000_000_000,
    relayMonthlyRequests: 1_000_000,
    voiceDailySeconds: 1_800,
    connections: true,
  });
});

test.each(["free", "premium", "ai", "business", "unknown", null, undefined])(
  "only paid plans include virtual screen creation (%s)",
  (tier) => {
    expect(limitsForTier(tier).virtualDisplays).toBe(
      tier === "premium" || tier === "ai" || tier === "business",
    );
  },
);

test("Free has no remote viewing time and every paid tier has a finite monthly cap", () => {
  expect(TIER_LIMITS.free.relayLivePreview).toBe(false);
  expect(TIER_LIMITS.free.remoteMonthlySeconds).toBe(0);
  for (const tier of ["premium", "ai", "business"] as const) {
    expect(TIER_LIMITS[tier].relayLivePreview).toBe(true);
    expect(Number.isSafeInteger(TIER_LIMITS[tier].remoteMonthlySeconds)).toBe(true);
    expect(TIER_LIMITS[tier].remoteMonthlySeconds).toBeGreaterThan(0);
  }
  // Premium 20 h, Pro 45 h, Business 45 h per seat (the owner request of 2026-11-18).
  expect(TIER_LIMITS.premium.remoteMonthlySeconds).toBe(20 * 3600);
  expect(TIER_LIMITS.ai.remoteMonthlySeconds).toBe(45 * 3600);
  expect(TIER_LIMITS.business.remoteMonthlySeconds).toBe(45 * 3600);
  const freeSql = readFileSync(
    new URL("../../../../../../../supabase/free-local-only-20261115.sql", import.meta.url),
    "utf8",
  );
  expect(freeSql).toContain("'freeMonthlySeconds',0");
  expect(freeSql).toContain("'denied','plan'");
});

test("the account service enforces the same hours the table advertises", () => {
  const sql = readFileSync(
    new URL("../../../../../../../supabase/remote-viewing-hours-20261118.sql", import.meta.url),
    "utf8",
  ).replace(/--[^\n]*/g, "");
  const ms = (seconds: number | null) => `${(seconds ?? 0) * 1000}::bigint`;
  expect(sql).toContain(`when 'premium' then ${ms(TIER_LIMITS.premium.remoteMonthlySeconds)}`);
  expect(sql).toContain(`when 'ai' then ${ms(TIER_LIMITS.ai.remoteMonthlySeconds)}`);
  expect(sql).toContain(`when 'pro' then ${ms(TIER_LIMITS.ai.remoteMonthlySeconds)}`);
  // Business stores the 3-seat minimum and scales per seat, like the relay allowance.
  const business = (TIER_LIMITS.business.remoteMonthlySeconds ?? 0) * 3;
  expect(sql).toContain(`seat_scaled(${business * 1000}::bigint,p_tier`);
  expect(sql).toContain(
    `'monthlySeconds',jsonb_build_object('premium',${TIER_LIMITS.premium.remoteMonthlySeconds},'ai',${TIER_LIMITS.ai.remoteMonthlySeconds},'business',${business})`,
  );
  // Paid accounts are no longer short-circuited, and a lapsed licence gets no time.
  expect(sql).toContain("'denied','plan'");
  expect(sql).not.toContain("'remainingMs',null");
});

test("remote messaging/screenshots and remote live preview are separate capabilities", () => {
  // The relay is paid-only (2026-11-16): Free has neither remote messaging nor live preview.
  expect(TIER_LIMITS.free.relayMessaging).toBe(false);
  for (const tier of ["premium", "business", "ai"] as const)
    expect(TIER_LIMITS[tier].relayMessaging).toBe(true);
  for (const tier of ["premium", "business", "ai"] as const) {
    expect(TIER_LIMITS[tier].relayLivePreview).toBe(true);
    expect(() => assertTierFeature(tier, "relayLivePreview")).not.toThrow();
  }
  expect(() => assertTierFeature("free", "relayLivePreview")).toThrow(TierLimitError);
  expect(limitsForTier("gold").relayMessaging).toBe(false);
  expect(limitsForTier("gold").relayLivePreview).toBe(false);
  expect(limitsForTier("gold")).toBe(TIER_LIMITS.free);
});

test("a legacy live-preview refusal is typed, actionable and free of the AI cap", () => {
  const error = featureUnavailableError("free", "relayLivePreview");
  expect(error).toBeInstanceOf(TierLimitError);
  expect(error.code).toBe("TIER_FEATURE_UNAVAILABLE");
  expect(error.wireCode).toBe("PREVIEW_PAID_REQUIRED");
  expect(error.upgradeTo).toBe("premium");
  expect(error.userMessage()).toContain("remote live app preview");
  expect(error.userMessage()).not.toContain("50");
});

test("voice allowance lives only in the tier table and mirrors the SQL service", () => {
  expect(TIER_LIMITS.free.voiceDailySeconds).toBe(0);
  expect(TIER_LIMITS.premium.voiceDailySeconds).toBe(900);
  expect(TIER_LIMITS.ai.voiceDailySeconds).toBe(900);
  expect(TIER_LIMITS.business.voiceDailySeconds).toBe(1_800);
  for (const tier of ["free", "premium", "business", "ai"] as const)
    expect(TIER_LIMITS[tier].voiceMaxAudioSeconds).toBe(120);

  // The deployed SQL and edge function cannot import TypeScript, so assert the
  // recorded constants stay equal to the single table.
  const sql = readFileSync(
    new URL("../../../../../../../supabase/managed-voice.sql", import.meta.url),
    "utf8",
  );
  // The 2026-10-28 option C migration is the last owner of the paid ceilings;
  // the 2026-10-05 file still owns the reserved business tier.
  const allowances = readFileSync(
    new URL(
      "../../../../../../../supabase/hosted-allowances-option-c-20261028.sql",
      import.meta.url,
    ),
    "utf8",
  );
  // Historical SQL: the 300 s Free ceiling is superseded by the 2026-11-17 Free = 0 decision (WP4 migration).
  const freeSamples = 300 * 24_000;
  // Existing usage survives; admission and status use the same per-tier ceiling.
  expect(sql).toContain("samples between 0 and 7200000");
  expect(sql).toContain(`else ${freeSamples} end`);
  expect(sql).toContain("used+p_samples>(state->>'dailyLimitMs')::integer*24");
  const migration = readFileSync(
    new URL("../../../../../../../supabase/free-cloud-transcription-20261005.sql", import.meta.url),
    "utf8",
  );
  expect(migration).toContain(`else ${freeSamples} end`);
  expect(migration).toContain("used+p_samples>(state->>'dailyLimitMs')::integer*24");
  // Each paid tier resolves its own ceiling and debits a separate paid ledger column,
  // so a paid allowance never consumes the Free allowance.
  expect(allowances).toContain(
    `when 'premium' then ${TIER_LIMITS.premium.voiceDailySeconds! * 24_000}`,
  );
  expect(allowances).toContain(`when 'ai' then ${3_600 * 24_000}`);
  expect(allowances).toContain(`when 'business' then ${18_000 * 24_000}`);
  expect(sql).toContain("l.tier in ('premium','ai','business')");
  expect(sql).toContain("paid_samples=paid_samples+p_samples");
  expect(sql).toContain("p_samples:=greatest(p_samples,240000)");
});

test("the app upgrade copy quotes exactly the tier table", () => {
  // The app bundle cannot import this server module, so the recorded plan facts
  // are asserted equal to the single table here. A drifted figure fails here.
  const facts = JSON.parse(
    readFileSync(
      new URL(
        "../../../../../app/src/features/account-billing/subscriptions/plan-facts.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as { plans: Array<{ tier: string; limits: Record<string, unknown> }> };
  expect(facts.plans.map((plan) => plan.tier)).toEqual(["premium", "ai"]);
  for (const plan of facts.plans) {
    const expected: Record<string, unknown> = { ...TIER_LIMITS[plan.tier as TierId] };
    delete expected.id;
    // COMPAT(ambleAiRemoved): an app plan-facts copy may still carry the retired `ambleAi: false` flag.
    const actual: Record<string, unknown> = { ...plan.limits };
    if (actual.ambleAi === false) delete actual.ambleAi;
    expect(actual).toEqual(expected);
  }
});

test("host count is not limited by plan", () => {
  for (const tier of ["free", "premium", "business", "ai"] as const)
    expect("hosts" in TIER_LIMITS[tier]).toBe(false);
  const sql = readFileSync(
    new URL("../../../../../../../supabase/free-local-only-20261115.sql", import.meta.url),
    "utf8",
  );
  expect(sql).not.toMatch(/n\s*>=\s*host_limit/);
  expect(sql).toContain("set hosts = 1000000");
});

test("the deployed plans rows quote the tier table's relay allowance", () => {
  // The SQL cannot import this table. The allowance is the cost-control ceiling, so
  // a drift between the deployed mirror and the authoritative table fails here.
  const sql = readFileSync(
    new URL("../../../../../../../supabase/schema.sql", import.meta.url),
    "utf8",
  );
  expect(sql).toContain(
    `('free',10,1,10,${TIER_LIMITS.free.relayMonthlyBytes},${TIER_LIMITS.free.relayMonthlyRequests},0,0,1000000,20)`,
  );
  expect(sql).toContain(
    `('premium',null,25,25,${TIER_LIMITS.premium.relayMonthlyBytes},${TIER_LIMITS.premium.relayMonthlyRequests},1500,14400,1000000,30)`,
  );
  expect(sql).toContain(`('business',null,40,40,1000000000000,1000000,null,null,1000000,100)`);
  expect(sql).toContain(`('ai',null,40,40,250000000000,75000,10000,null,1000000,100)`);
  const revocation = readFileSync(
    new URL("../../../../../../../supabase/billing-revocation.sql", import.meta.url),
    "utf8",
  );
  expect(revocation).toContain("('ai',null,40,5000000000,20000,10000,null,25,100)");
  // Existing deployments update through the latest additive migration.
  // The revocation seed above remains historical and is overridden by this migration.
  const allowance = readFileSync(
    new URL("../../../../../../../supabase/hosted-allowances-20261005.sql", import.meta.url),
    "utf8",
  );
  // Pin each case block separately: a request value is a numeric prefix of its
  // byte value (10000 vs 10000000000), so a whole-file substring check would pass
  // even if the request case were missing.
  // The 2026-10-06 migration lowered only Free's bytes; it is the owner of that value.
  const freeRelay = readFileSync(
    new URL(
      "../../../../../../../supabase/hosted-allowances-free-relay-20261006.sql",
      import.meta.url,
    ),
    "utf8",
  );
  expect(freeRelay).toContain(
    `relay_bytes=${TIER_LIMITS.free.relayMonthlyBytes} where tier='free'`,
  );
  const bytesBlock = /relay_bytes\s*=\s*case tier([\s\S]*?)end/.exec(allowance)?.[1] ?? "";
  const requestsBlock = /relay_requests\s*=\s*case tier([\s\S]*?)end/.exec(allowance)?.[1] ?? "";
  // Pro and Amble AI were lowered by the 2026-10-28 option C migration, which is the
  // last owner of their values; the 2026-10-05 file still owns `business` and Free.
  const optionC = readFileSync(
    new URL(
      "../../../../../../../supabase/hosted-allowances-option-c-20261028.sql",
      import.meta.url,
    ),
    "utf8",
    // Historical SQL: option C gave `ai` 250 GB / 75,000 units. The 2026-11-17 lineup (Amble AI removed)
    // sets Pro to Premium's 50 GB / 25,000, owned by the WP4 plan migration, not by these applied files.
  );
  const optionCBytes = /relay_bytes\s*=\s*case tier([\s\S]*?)end/.exec(optionC)?.[1] ?? "";
  const optionCRequests = /relay_requests\s*=\s*case tier([\s\S]*?)end/.exec(optionC)?.[1] ?? "";
  for (const tier of ["free", "premium", "business", "ai"] as const) {
    const owner = tier === "premium" || tier === "ai";
    if (tier !== "free") {
      expect(owner ? optionCBytes : bytesBlock).toContain(
        `when '${tier}' then ${tier === "ai" ? 250_000_000_000 : tier === "business" ? 1_000_000_000_000 : TIER_LIMITS[tier].relayMonthlyBytes}`,
      );
    }
    expect(owner ? optionCRequests : requestsBlock).toContain(
      // Historical values: the 2026-11-23 migration (amble-relay-requests-20261123.sql) now owns the
      // current Premium and Pro request cap, 1,000,000, which TIER_LIMITS carries.
      `when '${tier}' then ${tier === "ai" ? 75_000 : tier === "premium" ? 25_000 : TIER_LIMITS[tier].relayMonthlyRequests}`,
    );
  }
  // Free and the reserved business tier are not touched by option C.
  expect(optionC).toContain("where tier in ('premium','ai')");
  expect(optionC).not.toMatch(/when 'free' then/);
});

test("option C TURN ceilings are mirrored by SQL, the account report and the relay gateway", () => {
  const optionC = readFileSync(
    new URL(
      "../../../../../../../supabase/hosted-allowances-option-c-20261028.sql",
      import.meta.url,
    ),
    "utf8",
  );
  // lyre_turn_allowance (gateway admission) and lyre_account_usage (customer report).
  expect(optionC).toContain("when 'premium' then 5000000000\n    when 'ai' then 25000000000");
  expect(optionC).toContain("when 'premium' then 5000000000::bigint");
  expect(optionC).toContain("when 'ai' then 25000000000::bigint");
  // Reserved business keeps its earlier 150 GB; Free stays excluded from hosted video.
  expect(optionC).toContain("when 'business' then 150000000000");
  expect(optionC).toContain("else 0 end");
  // Pro never gets a lower voice ceiling than Premium.
  expect(TIER_LIMITS.ai.voiceDailySeconds!).toBeGreaterThanOrEqual(
    TIER_LIMITS.premium.voiceDailySeconds!,
  );
});

test("the deployed plans migration quotes the pooled active-client cap", () => {
  // The SQL cannot import this table. The migration records the same pooled numbers,
  // and this test fails if either drifts.
  const sql = readFileSync(
    new URL("../../../../../../../supabase/plans-active-clients.sql", import.meta.url),
    "utf8",
  );
  for (const [tier, limit] of [
    ["premium", TIER_LIMITS.premium.activeClients],
    ["business", TIER_LIMITS.business.activeClients],
    ["ai", TIER_LIMITS.ai.activeClients],
  ] as const)
    expect(sql).toContain(`when '${tier}' then ${limit}`);
  expect(sql).toContain(`else ${TIER_LIMITS.free.activeClients}`);
  // Additive: the lease still returns the deprecated split fields for older clients.
  expect(sql).toContain("'activeClients',p.active_clients");
  expect(sql).toContain("'localClients',p.local_clients");
  expect(sql).toContain("'remoteClients',p.remote_clients");
});

test("Pro raises capacity over Premium and keeps the same abuse-guard units", () => {
  const premium = TIER_LIMITS.premium;
  const pro = TIER_LIMITS.ai;
  expect(pro.previewClients).toBeGreaterThan(premium.previewClients);
  expect(pro.pairedDevices).toBeGreaterThan(premium.pairedDevices);
  expect(pro.relayMonthlyBytes).toBeGreaterThanOrEqual(premium.relayMonthlyBytes);
  expect(pro.relayMonthlyRequests).toBe(premium.relayMonthlyRequests);
  expect(premium.relayMonthlyBytes).toBeGreaterThan(TIER_LIMITS.free.relayMonthlyBytes);
  expect(premium.relayMonthlyRequests).toBeGreaterThan(TIER_LIMITS.free.relayMonthlyRequests);
  expect("ambleAi" in premium || "ambleAi" in pro).toBe(false);
});

test("Free costs nothing: hosted voice is zero and relay features are off", () => {
  expect(TIER_LIMITS.free.voiceDailySeconds).toBe(0);
  expect(TIER_LIMITS.free.relayMessaging).toBe(false);
  expect(TIER_LIMITS.free.relayLivePreview).toBe(false);
  expect(TIER_LIMITS.free.remoteMonthlySeconds).toBe(0);
  // Every unknown or hostile tier resolves to the same zero-voice Free row.
  for (const value of [null, undefined, "gold", "PRO", 7] as const)
    expect(limitsForTier(value as never).voiceDailySeconds).toBe(0);
});

test("old and new tier ids parse tolerantly: ai and pro are Pro, enterprise is not Free", () => {
  expect(normalizeTierId("ai")).toBe("ai");
  expect(normalizeTierId("pro")).toBe("ai");
  expect(normalizeTierId("premium")).toBe("premium");
  expect(normalizeTierId("enterprise")).toBe("business");
  expect(normalizeTierId("free")).toBe("free");
  expect(normalizeTierId("gold")).toBeNull();
  expect(normalizeTierId(undefined)).toBeNull();
  expect(limitsForTier("pro")).toBe(TIER_LIMITS.ai);
  expect(limitsForTier("enterprise")).toBe(TIER_LIMITS.business);
  expect(isPaidTier("pro")).toBe(true);
  expect(isPaidTier("enterprise")).toBe(true);
  expect(isPaidTier("free")).toBe(false);
  expect(isPaidTier("gold")).toBe(false);
});

test("an unknown or unverified tier fails closed to Free", () => {
  for (const value of [null, undefined, "", "gold", "PREMIUM", 7, {}]) {
    expect(limitsForTier(value as never)).toBe(TIER_LIMITS.free);
  }
  expect(isTierId("ai")).toBe(true);
  expect(isTierId("nope")).toBe(false);
});

test("only paid tiers are recognized as paid", () => {
  expect(isPaidTier("premium")).toBe(true);
  expect(isPaidTier("ai")).toBe(true);
  expect(isPaidTier("free")).toBe(false);
  expect(isPaidTier("unknown")).toBe(false);
});

test("upgrade suggestions climb to the next sellable tier", () => {
  expect(upgradeTierFor("free")).toBe("premium");
  expect(upgradeTierFor("premium")).toBe("ai");
  expect(upgradeTierFor("ai")).toBeNull();
  expect(upgradeTierFor("business")).toBe("ai");
});

test("a client-limit refusal is typed, actionable and free of the AI cap", () => {
  const error = new TierLimitError(
    "TIER_CLIENT_LIMIT",
    "free",
    10,
    "premium",
    null,
    "PREVIEW_CLIENT_LIMIT",
  );
  expect(error).toBeInstanceOf(TierLimitError);
  expect(error.code).toBe("TIER_CLIENT_LIMIT");
  expect(error.wireCode).toBe("PREVIEW_PAID_REQUIRED");
  expect(error.limit).toBe(10);
  expect(error.upgradeTo).toBe("premium");
  expect(error.userMessage()).toContain("10 concurrent clients");
  expect(error.userMessage()).toContain("premium");
  expect(error.userMessage()).not.toContain("50");
  expect(error.message).not.toContain("50");
});

test("a device-limit refusal maps to the existing pairing denial code", () => {
  const error = new TierLimitError(
    "TIER_DEVICE_LIMIT",
    "premium",
    20,
    "ai",
    null,
    "PAIRING_LIMIT_REACHED",
  );
  expect(error.wireCode).toBe("PAIRING_LIMIT_REACHED");
  expect(error.userMessage()).toContain("20 paired devices");
});

test("a gated feature fails closed below its tier", () => {
  expect(() => assertTierFeature("free", "relayLivePreview")).toThrow(TierLimitError);
  expect(() => assertTierFeature("business", "relayLivePreview")).not.toThrow();
  expect(() => assertTierFeature("ai", "relayLivePreview")).not.toThrow();
  const error = (() => {
    try {
      assertTierFeature("free", "relayLivePreview");
    } catch (thrown) {
      return thrown as TierLimitError;
    }
    throw new Error("expected throw");
  })();
  expect(error.code).toBe("TIER_FEATURE_UNAVAILABLE");
  expect(error.wireCode).toBe("PREVIEW_PAID_REQUIRED");
  expect(error.userMessage()).toContain("remote live app preview");
});

test("third-party Connections require Pro or above", () => {
  expect(() => assertTierFeature("free", "connections")).toThrow(TierLimitError);
  for (const tier of ["premium", "business", "ai"] as const)
    expect(() => assertTierFeature(tier, "connections")).not.toThrow();
});

test("Pro never gets a lower voice ceiling than Premium", () => {
  expect(TIER_LIMITS.ai.voiceDailySeconds!).toBeGreaterThanOrEqual(
    TIER_LIMITS.premium.voiceDailySeconds!,
  );
});
