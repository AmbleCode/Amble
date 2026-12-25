import { normalizeTierId, planAction, type HeldTierId, type PaidTierId } from "./plans";

/**
 * The plan the account holds, as the server reports it (`amble_mobile_account_entitlement`).
 * It is the only input to the purchase offer: the local store state, a receipt on the device
 * or a controller phase never decides whether a plan can be bought. The server refuses a
 * repeat, lower-tier or unfollowable purchase on its own; this model only labels the cards
 * so a person is not offered a purchase the server would refuse.
 */
export type EntitlementSource = "none" | "apple" | "google" | "stripe" | "grant";

export interface ServerEntitlement {
  readonly tier: HeldTierId | "free";
  readonly source: EntitlementSource;
  /** Renewal is cancelled; the plan stays current until `expiresAt`. */
  readonly ending: boolean;
  readonly expiresAt: number | null;
  /** More than one live paid source: a charge landed on top of another plan. */
  readonly overlap: boolean;
  /** The plan includes the Cloud pool (Amble Pro and above). */
  readonly cloudIncluded: boolean;
}

/** What the card knows about the account's plan right now. */
export type EntitlementView =
  | { readonly status: "loading" }
  | { readonly status: "unavailable" }
  | {
      readonly status: "known";
      readonly entitlement: ServerEntitlement;
      /** False for a last-known value shown while the server is being asked again. */
      readonly fresh: boolean;
    };

export const ENTITLEMENT_LOADING: EntitlementView = { status: "loading" };
export const ENTITLEMENT_UNAVAILABLE: EntitlementView = { status: "unavailable" };

const SOURCES = new Set(["none", "apple", "google", "stripe", "grant"]);

/**
 * Validate the server projection. Anything missing or malformed is `null` (unknown), never
 * "free", so a bad reply can only disable a purchase, not open one.
 */
export function parseEntitlement(raw: unknown): ServerEntitlement | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  // COMPAT(tierIds): `pro` reads as `ai`; an unrecognised tier is unknown, never free.
  const tier = normalizeTierId(value.tier);
  if (!tier) return null;
  if (typeof value.source !== "string" || !SOURCES.has(value.source)) return null;
  if (typeof value.ending !== "boolean" || typeof value.overlap !== "boolean") return null;
  if (typeof value.cloudIncluded !== "boolean") return null;
  const expiresAt =
    typeof value.expiresAt === "number" && Number.isFinite(value.expiresAt)
      ? value.expiresAt
      : null;
  return {
    tier,
    source: value.source as EntitlementSource,
    ending: value.ending,
    expiresAt,
    overlap: value.overlap,
    cloudIncluded: value.cloudIncluded,
  };
}

/** `undefined` (a reply with no plan field) leaves the view unchanged; `null` is unknown. */
export function entitlementViewFromReply(
  reply: unknown,
  previous: EntitlementView,
): EntitlementView {
  if (!reply || typeof reply !== "object" || !("entitlement" in reply)) return previous;
  const entitlement = parseEntitlement((reply as { entitlement?: unknown }).entitlement);
  return entitlement ? { status: "known", entitlement, fresh: true } : { status: "unavailable" };
}

/** What a plan card offers. Only `purchase` may open a store sheet. */
export type PlanOffer =
  | { readonly kind: "checking" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "purchase"; readonly action: "new" | "upgrade" }
  | { readonly kind: "current"; readonly ending: boolean; readonly expiresAt: number | null }
  | { readonly kind: "included" }
  | { readonly kind: "manage"; readonly source: EntitlementSource };

/**
 * The offer for one plan. Mirrors the server's `purchaseDecision`: a free account may buy
 * either plan; the held plan and anything below it is never purchasable; an upgrade is offered
 * only over this platform's own store subscription (Apple follows one subscription group;
 * a Google replacement token cannot be followed, and a plan bought on the web, in the other
 * store or granted is changed where it was bought). The order comes from `planAction`.
 * A last-known (stale) value can label a held plan but never offers a purchase.
 */
export function planOffer(
  view: EntitlementView,
  tier: PaidTierId,
  store: "apple" | "google",
): PlanOffer {
  if (view.status === "loading") return { kind: "checking" };
  if (view.status === "unavailable") return { kind: "unavailable" };
  const { entitlement, fresh } = view;
  const action = planAction(entitlement.tier, tier);
  if (action === "current")
    return { kind: "current", ending: entitlement.ending, expiresAt: entitlement.expiresAt };
  if (action === "downgrade") return { kind: "included" };
  if (!fresh) return { kind: "checking" };
  if (action === "new") return { kind: "purchase", action: "new" };
  if (entitlement.source !== store || store === "google")
    return { kind: "manage", source: entitlement.source };
  return { kind: "purchase", action: "upgrade" };
}

/** Whether any plan is purchasable, so the single Subscribe action can be shown. */
export function firstPurchasableTier(
  view: EntitlementView,
  tiers: readonly PaidTierId[],
  store: "apple" | "google",
): PaidTierId | null {
  return tiers.find((tier) => planOffer(view, tier, store).kind === "purchase") ?? null;
}

const SOURCE_NAMES: Record<EntitlementSource, string> = {
  none: "",
  apple: "the App Store",
  google: "Google Play",
  stripe: "web billing",
  grant: "an Amble grant",
};

/** The label under a plan card. Plain text, not colour, carries the state. */
export function offerLabel(offer: PlanOffer, formatDate: (value: number) => string): string | null {
  switch (offer.kind) {
    case "checking":
      return "Checking your plan…";
    case "unavailable":
      return "Couldn’t check your plan. Refresh to try again. No purchase has been started.";
    case "current":
      return offer.ending && offer.expiresAt !== null
        ? `Current plan — renewal cancelled, active until ${formatDate(offer.expiresAt)}`
        : "Current plan";
    case "included":
      return "Included in your plan";
    case "manage":
      return offer.source === "none"
        ? null
        : `Your plan is managed through ${SOURCE_NAMES[offer.source]}. Change it there.`;
    case "purchase":
      return null;
  }
}
