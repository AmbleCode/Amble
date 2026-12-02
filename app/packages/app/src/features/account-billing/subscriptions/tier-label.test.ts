import { describe, expect, test } from "vitest";
import { PLAN_FACTS } from "./plans";
import { subscriptionBadgeLabel, tierDisplayName } from "./tier-label";

describe("tierDisplayName", () => {
  test("maps every internal tier to its product name", () => {
    expect(tierDisplayName("free")).toBe("Free");
    expect(tierDisplayName("premium")).toBe("Amble Premium");
    expect(tierDisplayName("ai")).toBe("Amble Pro");
    // A business account still shows its own label.
    expect(tierDisplayName("business")).toBe("Amble Business");
  });

  test("reuses the plan-card names instead of hard-coding them", () => {
    for (const plan of PLAN_FACTS) {
      expect(tierDisplayName(plan.tier)).toBe(plan.name);
    }
  });

  test("reads the newer pro spelling and enterprise, and never names an unknown tier", () => {
    expect(tierDisplayName("pro")).toBe("Amble Pro");
    expect(tierDisplayName("enterprise")).toBe("Amble Enterprise");
    expect(tierDisplayName("mystery-tier")).toBeNull();
  });

  test("returns null for a missing tier so no label can be invented", () => {
    expect(tierDisplayName(null)).toBeNull();
    expect(tierDisplayName(undefined)).toBeNull();
  });
});

describe("subscriptionBadgeLabel", () => {
  test("shows the verified plan for a signed-in account", () => {
    expect(subscriptionBadgeLabel({ known: true, connected: true, currentTier: "ai" })).toBe(
      "Amble Pro",
    );
    expect(subscriptionBadgeLabel({ known: true, connected: true, currentTier: "free" })).toBe(
      "Free",
    );
  });

  test("shows nothing while loading, signed out, or with an unknown tier", () => {
    expect(subscriptionBadgeLabel({ known: false, connected: true, currentTier: "ai" })).toBeNull();
    expect(subscriptionBadgeLabel({ known: true, connected: false, currentTier: "ai" })).toBeNull();
    expect(subscriptionBadgeLabel({ known: true, connected: true, currentTier: null })).toBeNull();
  });
});
