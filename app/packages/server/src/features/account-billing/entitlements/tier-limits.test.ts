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

test("voice allowance lives only in the tier table", () => {
  expect(TIER_LIMITS.free.voiceDailySeconds).toBe(0);
  expect(TIER_LIMITS.premium.voiceDailySeconds).toBe(900);
  expect(TIER_LIMITS.ai.voiceDailySeconds).toBe(900);
  expect(TIER_LIMITS.business.voiceDailySeconds).toBe(1_800);
  for (const tier of ["free", "premium", "business", "ai"] as const)
    expect(TIER_LIMITS[tier].voiceMaxAudioSeconds).toBe(120);
});

test("the app upgrade copy quotes exactly the tier table", () => {
  // The app bundle cannot import this server module, so the recorded plan facts
  // are asserted equal to the single table here. A drifted figure fails here.
  const facts = JSON.parse(
    readFileSync(
      new URL("../../../../../app/src/features/account-billing/subscriptions/plan-facts.json", import.meta.url),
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
});

test("Pro never gets a lower voice ceiling than Premium", () => {
  expect(TIER_LIMITS.ai.voiceDailySeconds!).toBeGreaterThanOrEqual(
    TIER_LIMITS.premium.voiceDailySeconds!,
  );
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
