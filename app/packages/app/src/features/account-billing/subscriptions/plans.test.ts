import { expect, test } from "vitest";
import { planCardResources } from "@/i18n/resources/plan-card";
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
  planHighlights,
  sharedPlanFeatures,
  type PlanFeature,
} from "./plans";

/** The English line a buyer reads for one feature. */
function english({ key, values }: PlanFeature): string {
  let text: unknown = planCardResources.en;
  for (const part of key.split(".")) text = (text as Record<string, unknown>)[part];
  return String(text).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values?.[name]));
}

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

test("Pro quotes the owner relay and video fallback allowances and adds Amble Cloud", () => {
  const premium = PLAN_FACTS.find((plan) => plan.tier === "premium")!;
  const pro = PLAN_FACTS.find((plan) => plan.tier === "ai")!;
  expect(premium.limits.relayMonthlyBytes).toBe(50_000_000_000);
  expect(pro.limits.relayMonthlyBytes).toBe(100_000_000_000);
  expect(premium.estimatedTurnMonthlyBytes).toBe(10_000_000_000);
  expect(pro.estimatedTurnMonthlyBytes).toBe(20_000_000_000);
  expect(pro.limits.relayMonthlyRequests).toBe(premium.limits.relayMonthlyRequests);
});

test("the top tier quotes strictly more implemented capacity and includes Amble Cloud", () => {
  const copy = Object.fromEntries(
    UPGRADE_PLANS.map((plan) => [plan.tier, plan.features.map(english).join("\n")]),
  );
  expect(copy.ai).toContain("Amble Cloud: 100 running hours and 10 GiB of storage");
  expect(copy.premium).not.toContain("Amble Cloud:");
  // Hosted AI is gone from every plan.
  expect(copy.ai).not.toMatch(/Amble AI/);
  expect(copy.premium).not.toMatch(/Amble AI/);
  expect(copy.ai).toContain("40 devices connected to each computer at once");
  expect(copy.premium).toContain("25 devices connected to each computer at once");
  expect(copy.ai).toContain("100 saved device pairings per computer");
  expect(copy.premium).toContain("30 saved device pairings per computer");
  for (const plan of UPGRADE_PLANS)
    expect(plan.features.map(english)).toContain("Remote app previews and desktop");
  expect(copy.premium).not.toMatch(/speak|voice|minutes a day/i);
  expect(copy.ai).not.toMatch(/speak|voice|minutes a day/i);
  expect(copy.premium).toContain("50 GB of app relay data a month per account");
  expect(copy.ai).toContain("100 GB of app relay data a month per account");
  expect(copy.premium).toContain(
    "10 GB a month of backup video, when a direct connection fails (estimated)",
  );
  expect(copy.ai).toContain(
    "20 GB a month of backup video, when a direct connection fails (estimated)",
  );
});

test("free-tier limits keep local/LAN viewing and say nothing about voice", () => {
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
  const labels = features.map(english);
  expect(features.some((feature) => feature.key.includes("voice"))).toBe(false);
  expect(labels).toContain("Backup video is not included");
  expect(labels).toContain("Remote viewing outside your local network is not included");
  expect(labels).not.toContain("Remote app previews");
  expect(labels).toContain("10 devices connected to each computer at once");
  expect(labels.join(" ")).not.toContain("Amble AI");
  expect(labels.join(" ")).not.toContain("Amble Cloud");
  expect(labels.join(" ")).not.toContain("GB");
  expect(labels.join(" ")).not.toContain("host computers");
});

test("free-tier metered preview limits show 1 hour preview and 3 GB relay data without backup video or voice", () => {
  const features = planFeatures({
    activeClients: 10,
    localClients: 10,
    previewClients: 1,
    pairedDevices: 20,
    virtualDisplays: false,
    relayMessaging: true,
    relayLivePreview: true,
    relayMonthlyBytes: 3_000_000_000,
    relayMonthlyRequests: 6_000,
    remoteMonthlySeconds: 3_600,
    voiceDailySeconds: 0,
    voiceMaxAudioSeconds: 120,
    teamFeatures: true,
    connections: false,
  });
  const labels = features.map(english);
  expect(labels).toContain("Messages to your computer from anywhere, over the relay");
  expect(labels).toContain("Remote app previews and desktop");
  expect(labels).toContain("Up to 1 hours a month of remote viewing");
  expect(labels).toContain("3 GB of app relay data a month per account");
  expect(labels).toContain("Backup video is not included");
});

test("every feature row marks whether the tier includes it", () => {
  const premium = UPGRADE_PLANS.find((plan) => plan.tier === "premium")!;
  const ai = UPGRADE_PLANS.find((plan) => plan.tier === "ai")!;
  expect(ai.features.find((f) => f.key === "limit.cloud")?.included).toBe(true);
  expect(premium.features.some((f) => f.key === "limit.cloud")).toBe(false);
  for (const plan of UPGRADE_PLANS) {
    for (const feature of plan.features) {
      expect(english(feature)).not.toMatch(/undefined|\{\{/);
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

test("the cards say only what matters, and Pro does not repeat what Premium gives", () => {
  const lines = Object.fromEntries(
    UPGRADE_PLANS.map((plan) => [plan.tier, plan.highlights.map(english)]),
  );
  expect(lines.premium).toEqual([
    "Your apps and desktop away from home, up to 20 hours a month",
    "25 devices connected to a computer at once",
    "Connect Google, Microsoft, Slack and more",
  ]);
  expect(lines.ai).toEqual([
    "A cloud computer: 100 running hours and 10 GiB of storage",
    "Your apps and desktop away from home, up to 45 hours a month",
    "40 devices connected to a computer at once",
  ]);
});

test("a higher tier's short list follows the limits, not fixed copy", () => {
  const [premium, pro] = PLAN_FACTS;
  const keys = planHighlights(
    { ...pro!.limits, activeClients: premium!.limits.activeClients },
    null,
    premium!.limits,
  ).map((feature) => feature.key);
  expect(keys).not.toContain("short.devices");
  expect(keys).not.toContain("short.connections");
});

test("retired hosted voice allowances are never quoted, whatever the plan data says", () => {
  for (const voiceDailySeconds of [0, 900, null]) {
    const limits = { ...PLAN_FACTS[0]!.limits, voiceDailySeconds };
    const keys = [...planFeatures(limits), ...planHighlights(limits)].map((f) => f.key);
    expect(keys.filter((key) => key.includes("voice"))).toEqual([]);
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
    [
      plan.name,
      planCardResources.en.headline[plan.tier],
      ...plan.highlights.map(english),
      ...plan.features.map(english),
    ].join(" "),
  ).join(" ");
  expect(rendered).not.toMatch(/Amble AI|hosted AI|usage cap/i);
});

test("the shared capabilities both paid tiers carry are grounded in the facts", () => {
  const shared = sharedPlanFeatures();
  expect(shared.map(english)).toEqual([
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
