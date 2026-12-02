import { expect, test } from "vitest";
import {
  PLAN_FACTS,
  normalizeTierId,
  tierIncludesCloud,
  RECOMMENDED_TIER,
  TIER_RANK,
  UPGRADE_PLANS,
  formatMonthlyPrice,
  monthlyPriceParts,
  planAction,
  planFeatures,
  sharedPlanFeatures,
} from "./plans";

test("only the two self-serve tiers are offered, under their canonical public names", () => {
  // Wire ids are unchanged: `premium` is Amble Premium and `ai` is Amble Pro.
  expect(UPGRADE_PLANS.map((plan) => plan.tier)).toEqual(["premium", "ai"]);
  expect(UPGRADE_PLANS.map((plan) => plan.name)).toEqual(["Amble Premium", "Amble Pro"]);
});

test("held team tiers are still ranked, and neither is ever a purchasable card", () => {
  expect(UPGRADE_PLANS.map((plan) => plan.tier)).not.toContain("business");
  expect(UPGRADE_PLANS.map((plan) => plan.tier)).not.toContain("enterprise");
  expect(TIER_RANK.business).toBeGreaterThan(TIER_RANK.ai);
  expect(TIER_RANK.enterprise).toBeGreaterThan(TIER_RANK.business);
});

test("older and newer tier ids are read without throwing", () => {
  expect(normalizeTierId("ai")).toBe("ai");
  expect(normalizeTierId("pro")).toBe("ai");
  expect(normalizeTierId("Premium")).toBe("premium");
  expect(normalizeTierId("enterprise")).toBe("enterprise");
  expect(normalizeTierId("something-new")).toBeNull();
  expect(normalizeTierId(undefined)).toBeNull();
  expect(normalizeTierId(7)).toBeNull();
});

test("Cloud is included with Pro (and Enterprise), never on Free, Premium or Business", () => {
  expect(tierIncludesCloud("ai")).toBe(true);
  expect(tierIncludesCloud("business")).toBe(false);
  expect(tierIncludesCloud("enterprise")).toBe(true);
  expect(tierIncludesCloud("premium")).toBe(false);
  expect(tierIncludesCloud("free")).toBe(false);
  expect(tierIncludesCloud(null)).toBe(false);
});

test("Pro quotes the owner relay, video fallback and voice allowances and adds Amble Cloud", () => {
  const premium = PLAN_FACTS.find((plan) => plan.tier === "premium")!;
  const pro = PLAN_FACTS.find((plan) => plan.tier === "ai")!;
  expect(premium.limits.relayMonthlyBytes).toBe(50_000_000_000);
  expect(pro.limits.relayMonthlyBytes).toBe(100_000_000_000);
  expect(premium.estimatedTurnMonthlyBytes).toBe(10_000_000_000);
  expect(pro.estimatedTurnMonthlyBytes).toBe(20_000_000_000);
  expect(pro.limits.relayMonthlyRequests).toBe(premium.limits.relayMonthlyRequests);
  expect(pro.limits.voiceDailySeconds).toBe(premium.limits.voiceDailySeconds);
});

test("the top tier quotes strictly more implemented capacity and includes Amble Cloud", () => {
  const copy = Object.fromEntries(
    UPGRADE_PLANS.map((plan) => [plan.tier, plan.features.map((f) => f.label).join("\n")]),
  );
  expect(copy.ai).toContain("Amble Cloud included: 100 running hours and 10 GiB of storage");
  expect(copy.premium).not.toContain("Amble Cloud included");
  // Hosted AI is gone from every plan.
  expect(copy.ai).not.toMatch(/Amble AI/);
  expect(copy.premium).not.toMatch(/Amble AI/);
  expect(copy.ai).toContain("40 concurrent clients per host");
  expect(copy.premium).toContain("25 concurrent clients per host");
  expect(copy.ai).toContain("100 saved pairings per host");
  expect(copy.premium).toContain("30 saved pairings per host");
  for (const plan of UPGRADE_PLANS)
    expect(plan.features.map((f) => f.label)).toContain("Remote app previews and desktop");
  expect(copy.premium).toContain("15 minutes of cloud transcription per day");
  expect(copy.ai).toContain("15 minutes of cloud transcription per day");
  expect(copy.premium).toContain("50 GB of application relay traffic per account per month");
  expect(copy.ai).toContain("100 GB of application relay traffic per account per month");
  expect(copy.premium).toContain("10 GB/month of hosted video fallback (estimated)");
  expect(copy.ai).toContain("20 GB/month of hosted video fallback (estimated)");
});

test("free-tier limits keep local/LAN viewing and show hosted voice as not included", () => {
  const features = planFeatures({
    activeClients: 10,
    localClients: 10,
    previewClients: 1,
    pairedDevices: 20,
    ambleAi: false,
    virtualDisplays: false,
    relayMessaging: true,
    relayLivePreview: false,
    relayMonthlyBytes: 10_000_000_000,
    relayMonthlyRequests: 20_000,
    remoteMonthlySeconds: 0,
    voiceDailySeconds: 0,
    voiceMaxAudioSeconds: 120,
    teamFeatures: true,
    connections: false,
  });
  const labels = features.map((feature) => feature.label);
  expect(
    features.find((feature) => feature.label === "Cloud transcription is not included")?.included,
  ).toBe(false);
  expect(labels).toContain("Hosted video fallback is not included");
  expect(labels).toContain("Remote viewing off your local network is not included");
  expect(labels).not.toContain("Remote app previews");
  expect(labels).toContain("10 concurrent clients per host");
  expect(labels.join(" ")).not.toContain("Amble AI");
  expect(labels.join(" ")).not.toContain("Amble Cloud");
  expect(labels.join(" ")).not.toContain("GB");
  expect(labels.join(" ")).not.toContain("host computers");
});

test("every feature row marks whether the tier includes it", () => {
  const premium = UPGRADE_PLANS.find((plan) => plan.tier === "premium")!;
  const ai = UPGRADE_PLANS.find((plan) => plan.tier === "ai")!;
  expect(ai.features.find((f) => f.label.startsWith("Amble Cloud included"))?.included).toBe(true);
  expect(premium.features.some((f) => f.label.startsWith("Amble Cloud"))).toBe(false);
  for (const plan of UPGRADE_PLANS) {
    for (const feature of plan.features) {
      expect(feature.label.length).toBeGreaterThan(0);
      expect(typeof feature.included).toBe("boolean");
    }
  }
});

test("Amble Premium is the recommended tier and exactly one plan carries the badge", () => {
  const recommended = UPGRADE_PLANS.filter((plan) => plan.recommended);
  expect(recommended).toHaveLength(1);
  expect(recommended[0]!.tier).toBe(RECOMMENDED_TIER);
  expect(RECOMMENDED_TIER).toBe("premium");
  expect(recommended[0]!.name).toBe("Amble Premium");
});

test("the top tier names the tier below it so upgrade copy can lead in", () => {
  const withLeadIn = UPGRADE_PLANS.filter((plan) => plan.lowerTierName !== null);
  expect(withLeadIn).toHaveLength(1);
  expect(withLeadIn[0]!.tier).toBe("ai");
  expect(withLeadIn[0]!.lowerTierName).toBe("Amble Premium");
});

test("each plan carries a short headline and a one-line description", () => {
  expect(UPGRADE_PLANS.map((plan) => plan.headline)).toEqual([
    "Expanded access",
    "Amble Cloud included",
  ]);
  expect(UPGRADE_PLANS.map((plan) => plan.description)).toEqual([
    "More capacity for everyday work across your computers and devices.",
    "Hosted Amble Cloud computers and higher limits for demanding work.",
  ]);
  for (const plan of UPGRADE_PLANS) {
    expect(plan.description.length).toBeGreaterThan(0);
    expect(plan.description.startsWith(plan.headline)).toBe(false);
  }
});

test("a held business tier outranks both sold tiers for plan changes", () => {
  expect(TIER_RANK.business).toBeGreaterThan(TIER_RANK.premium);
  expect(TIER_RANK.business).toBeGreaterThan(TIER_RANK.ai);
  expect(TIER_RANK.enterprise).toBeGreaterThan(TIER_RANK.business);
  expect(planAction("business", "ai")).toBe("downgrade");
  expect(planAction("business", "premium")).toBe("downgrade");
  expect(planAction("premium", "ai")).toBe("upgrade");
  expect(planAction(null, "ai")).toBe("new");
});

test("a monthly price formats as dollars per month, split for display", () => {
  expect(formatMonthlyPrice({ cents: 1500, interval: "month" })).toBe("$15 / month");
  expect(formatMonthlyPrice({ cents: 1550, interval: "month" })).toBe("$15.50 / month");
  expect(monthlyPriceParts({ cents: 1500, interval: "month" })).toEqual({
    amount: "$15",
    interval: "/ month",
  });
  expect(monthlyPriceParts({ cents: 5000, interval: "month" })).toEqual({
    amount: "$50",
    interval: "/ month",
  });
});

test("customer-facing plan copy never mentions hosted AI or a usage cap", () => {
  const rendered = UPGRADE_PLANS.map((plan) =>
    [plan.name, plan.headline, plan.description, ...plan.features.map((f) => f.label)].join(" "),
  ).join(" ");
  expect(rendered).not.toMatch(/Amble AI|hosted AI|usage cap/i);
});

test("the shared capabilities both paid tiers carry are grounded in the facts", () => {
  const shared = sharedPlanFeatures();
  expect(shared.map((feature) => feature.label)).toEqual([
    "End-to-end encrypted relay messaging",
    "Team features under User access",
  ]);
  for (const feature of shared) expect(feature.included).toBe(true);
  // Every quoted tier actually carries both flags, so the UI may state them as
  // included without implying the paid tiers add them.
  for (const plan of PLAN_FACTS) {
    expect(plan.limits.relayMessaging).toBe(true);
    expect(plan.limits.teamFeatures).toBe(true);
  }
});

test("shared capabilities are omitted when the facts do not support them", () => {
  expect(sharedPlanFeatures([])).toEqual([]);
  expect(
    sharedPlanFeatures([
      {
        tier: "premium",
        name: "Fixture",
        headline: "Fixture",
        description: "Fixture",
        estimatedTurnMonthlyBytes: 0,
        limits: {
          activeClients: 3,
          localClients: 3,
          previewClients: 0,
          pairedDevices: 20,
          virtualDisplays: false,
          relayMessaging: false,
          relayLivePreview: false,
          relayMonthlyBytes: 10_000_000_000,
          relayMonthlyRequests: 20_000,
          remoteMonthlySeconds: 0,
          voiceDailySeconds: 0,
          voiceMaxAudioSeconds: 120,
          teamFeatures: false,
          connections: false,
        },
      },
    ]),
  ).toEqual([]);
});
