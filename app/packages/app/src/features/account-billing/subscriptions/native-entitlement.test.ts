import { describe, expect, it } from "vitest";
import {
  ENTITLEMENT_LOADING,
  ENTITLEMENT_UNAVAILABLE,
  entitlementViewFromReply,
  firstPurchasableTier,
  offerLabel,
  parseEntitlement,
  planOffer,
  type EntitlementSource,
  type EntitlementView,
  type ServerEntitlement,
} from "./native-entitlement";

const date = (value: number) => `D${value}`;
const entitlement = (
  tier: ServerEntitlement["tier"],
  source: EntitlementSource = "apple",
  extra: Partial<ServerEntitlement> = {},
): ServerEntitlement => ({
  tier,
  source: tier === "free" ? "none" : source,
  ending: false,
  expiresAt: 1_000,
  overlap: false,
  cloudIncluded: tier === "ai",
  ...extra,
});
const known = (value: ServerEntitlement, fresh = true): EntitlementView => ({
  status: "known",
  entitlement: value,
  fresh,
});
const offers = (view: EntitlementView, store: "apple" | "google" = "apple") =>
  (["premium", "ai"] as const).map((tier) => planOffer(view, tier, store).kind);

describe("server entitlement parsing", () => {
  it("accepts the bounded projection and rejects anything else as unknown", () => {
    expect(parseEntitlement(entitlement("premium"))?.tier).toBe("premium");
    for (const bad of [
      null,
      undefined,
      "free",
      [],
      {},
      { ...entitlement("ai"), tier: "gold" },
      { ...entitlement("ai"), source: "paypal" },
      { ...entitlement("ai"), ending: "no" },
      { ...entitlement("ai"), overlap: undefined },
      { ...entitlement("ai"), cloudIncluded: 1 },
    ])
      expect(parseEntitlement(bad)).toBeNull();
    expect(parseEntitlement({ ...entitlement("ai"), expiresAt: "soon" })?.expiresAt).toBeNull();
  });

  it("a reply without a plan field keeps the view; a null plan makes it unavailable", () => {
    const view = known(entitlement("premium"));
    expect(entitlementViewFromReply({ status: "free" }, view)).toBe(view);
    expect(entitlementViewFromReply(null, view)).toBe(view);
    expect(entitlementViewFromReply({ entitlement: null }, view)).toEqual(ENTITLEMENT_UNAVAILABLE);
    expect(entitlementViewFromReply({ entitlement: { tier: "gold" } }, view)).toEqual(
      ENTITLEMENT_UNAVAILABLE,
    );
    expect(
      entitlementViewFromReply({ entitlement: entitlement("ai") }, ENTITLEMENT_LOADING),
    ).toEqual(known(entitlement("ai")));
  });
});

describe("plan card state matrix (Apple)", () => {
  it("loading and unavailable never offer a purchase", () => {
    expect(offers(ENTITLEMENT_LOADING)).toEqual(["checking", "checking"]);
    expect(offers(ENTITLEMENT_UNAVAILABLE)).toEqual(["unavailable", "unavailable"]);
    expect(firstPurchasableTier(ENTITLEMENT_LOADING, ["premium", "ai"], "apple")).toBeNull();
    expect(firstPurchasableTier(ENTITLEMENT_UNAVAILABLE, ["premium", "ai"], "apple")).toBeNull();
  });

  it("a free account can buy either plan", () => {
    expect(planOffer(known(entitlement("free")), "premium", "apple")).toEqual({
      kind: "purchase",
      action: "new",
    });
    expect(planOffer(known(entitlement("free")), "ai", "google")).toEqual({
      kind: "purchase",
      action: "new",
    });
    expect(firstPurchasableTier(known(entitlement("free")), ["premium", "ai"], "apple")).toBe(
      "premium",
    );
  });

  it("Pro through the App Store: Pro is current and AI is an upgrade", () => {
    const view = known(entitlement("premium", "apple"));
    expect(offers(view)).toEqual(["current", "purchase"]);
    expect(planOffer(view, "ai", "apple")).toEqual({ kind: "purchase", action: "upgrade" });
    expect(firstPurchasableTier(view, ["premium", "ai"], "apple")).toBe("ai");
  });

  it("AI through the App Store: AI is current and Pro is included, with nothing to buy", () => {
    const view = known(entitlement("ai", "apple"));
    expect(offers(view)).toEqual(["included", "current"]);
    expect(firstPurchasableTier(view, ["premium", "ai"], "apple")).toBeNull();
  });

  it("a cancelled plan stays current until the period ends and is not re-sold", () => {
    const view = known(entitlement("premium", "apple", { ending: true, expiresAt: 5 }));
    const offer = planOffer(view, "premium", "apple");
    expect(offer).toEqual({ kind: "current", ending: true, expiresAt: 5 });
    expect(offerLabel(offer, date)).toBe("Current plan — renewal cancelled, active until D5");
    expect(offerLabel({ kind: "current", ending: false, expiresAt: 5 }, date)).toBe("Current plan");
  });

  it("a plan bought elsewhere is managed there, never bought again", () => {
    for (const [source, name] of [
      ["stripe", "web billing"],
      ["google", "Google Play"],
      ["grant", "an Amble grant"],
    ] as const) {
      const view = known(entitlement("premium", source));
      expect(planOffer(view, "premium", "apple").kind).toBe("current");
      const upgrade = planOffer(view, "ai", "apple");
      expect(upgrade).toEqual({ kind: "manage", source });
      expect(offerLabel(upgrade, date)).toBe(
        `Your plan is managed through ${name}. Change it there.`,
      );
    }
  });

  it("a Business grant outranks Premium and Pro, so neither is offered", () => {
    const view = known(entitlement("business", "grant"));
    expect(offers(view)).toEqual(["included", "included"]);
  });

  it("Amble Pro includes the Cloud pool; Premium does not", () => {
    expect(entitlement("ai").cloudIncluded).toBe(true);
    expect(entitlement("premium").cloudIncluded).toBe(false);
  });
});

describe("plan card state matrix (Google Play)", () => {
  it("a Google upgrade is changed in Google Play, because the server cannot follow it", () => {
    const view = known(entitlement("premium", "google"));
    expect(offers(view, "google")).toEqual(["current", "manage"]);
    expect(firstPurchasableTier(view, ["premium", "ai"], "google")).toBeNull();
  });

  it("a free account can still buy; an Apple-held plan is managed in the App Store", () => {
    expect(offers(known(entitlement("free")), "google")).toEqual(["purchase", "purchase"]);
    expect(offers(known(entitlement("premium", "apple")), "google")).toEqual(["current", "manage"]);
  });
});

describe("a last-known plan labels the card but never offers a purchase", () => {
  it("shows what is held immediately and waits for a fresh read before offering", () => {
    expect(offers(known(entitlement("premium"), false))).toEqual(["current", "checking"]);
    expect(offers(known(entitlement("ai"), false))).toEqual(["included", "current"]);
    expect(offers(known(entitlement("free"), false))).toEqual(["checking", "checking"]);
    expect(
      firstPurchasableTier(known(entitlement("free"), false), ["premium", "ai"], "apple"),
    ).toBeNull();
  });
});

describe("labels", () => {
  it("states each condition in words", () => {
    expect(offerLabel({ kind: "checking" }, date)).toBe("Checking your plan…");
    expect(offerLabel({ kind: "unavailable" }, date)).toContain("Couldn’t check your plan");
    expect(offerLabel({ kind: "included" }, date)).toBe("Included in your plan");
    expect(offerLabel({ kind: "purchase", action: "new" }, date)).toBeNull();
  });
});
