/**
 * One authoritative per-tier capacity table. Every host/client/device limit and
 * every premium-only capability is read from here, so enforcement and copy do not
 * drift. The daemon never derives a limit from a client-supplied plan; it resolves
 * the tier from the server-verified lease first, then calls `limitsForTier`.
 *
 * Tier ids are internal wire ids. `premium` is public "Amble Premium" (the old
 * "Amble Pro"). `ai` is public "Amble Pro" (from $50, includes Cloud); the id is kept
 * on the wire for compatibility and `pro` is accepted as the same tier. `business` is
 * the Business/Enterprise row. Amble AI (hosted inference) no longer exists. Hosted
 * voice for Free is 0: Free costs nothing. An unknown, missing or unverified tier
 * resolves to Free limits, so a broken entitlement can never widen access.
 */

export type TierId = "free" | "premium" | "business" | "ai";

export interface TierLimits {
  readonly id: TierId;
  /**
   * Pooled concurrent client identities per host, counting every authenticated
   * active client regardless of transport or whether it also runs a host. This is
   * the accepted per-host cap (D01): Free 10, Premium 25, Pro 40. Reconnects and
   * extra sessions for one installation reuse a slot; saved pairings are a
   * separate ceiling.
   */
  readonly activeClients: number;
  /**
   * Legacy split fields. The accepted contract is pooled (`activeClients`);
   * these are retained only until the deployed RPC payload and the legacy
   * desktop/app copy migrate, and must not be used for new enforcement.
   * @deprecated use `activeClients`
   */
  readonly localClients: number | null;
  /**
   * @deprecated use `activeClients`. Remote-only preview cap retained for the
   * deployed `plans` row payload; the daemon enforces the pooled `activeClients`.
   */
  readonly previewClients: number;
  /** Enrolled preview devices (saved pairings) per host. */
  readonly pairedDevices: number;
  /** Owner-created virtual screens, including replacement via display settings. */
  readonly virtualDisplays: boolean;
  /**
   * Chat messages and screenshots delivered over the encrypted relay. Every tier
   * carries it: remote conversation is baseline access, not an upgrade.
   */
  readonly relayMessaging: boolean;
  /**
   * Interactive streamed app preview over the encrypted relay. Local (IPC) and
   * direct (LAN) preview are separate transports and never read this flag.
   */
  readonly relayLivePreview: boolean;
  /**
   * Managed relay traffic included per account per UTC month, in bytes. This is the
   * cost-control ceiling that keeps remote live preview solvent: relay is the one
   * uncapped marginal cost, so the modeled full-use margin depends on finite allowances.
   * Declared here as the single source of truth; the enforcement reader lands
   * with the relay quota gate, which also needs the host-owner mapping.
   * Advertised as plain GB, but request units bind first at typical frame sizes
   * (launch: Premium 50 GB / 25k abuse-guard units, Pro 100 GB / 25k units, Business 100 GB
   * pooled with its earlier 1M units; source of truth `docs/plan/amble-pricing-market-20261117.md`;
   * the owner may raise Premium to 100 GB at about 30 paying accounts: change it here only).
   */
  readonly relayMonthlyBytes: number;
  /**
   * Monthly Cloudflare request units included per account, counted as accepted sockets
   * plus incoming messages at the documented 20:1 ratio. The second cost-control
   * ceiling: it bounds the shared request budget and catches small-payload traffic
   * that never approaches the byte allowance. Roughly 1,000 units per GB of
   * `relayMonthlyBytes`, which covers the capped 4 fps relayed preview down to
   * ~150 KB frames; smaller frames reach this ceiling first. Metered and enforced
   * by the relay; see `packages/relay/USAGE.md`.
   */
  readonly relayMonthlyRequests: number;
  /**
   * Relayed remote viewing in seconds per account per UTC month. A paid plan spends it on app
   * preview and remote desktop: Premium 20 h, Pro 45 h, Business 45 h per seat (pooled; this is
   * the per-seat figure). Free spends its 1 h on app preview only; relayed remote desktop is a
   * paid feature (see `allowsDesktopRelay`). Metered and enforced by the
   * account service (`supabase/remote-viewing-hours-20261118.sql`, which must carry the same
   * figures; `tier-limits.test.ts` checks it). `null` is only a value an older host may report
   * and means no cap. Local and direct-LAN viewing are never counted.
   */
  readonly remoteMonthlySeconds: number | null;
  /**
   * Hosted transcription billed seconds per account per UTC day; zero disables
   * hosted voice and null means no product quota. Each dispatched clip costs at
   * least ten seconds. Local dictation retains its own allowance. Paid
   * tiers are finite so the Groq Whisper marginal cost stays bounded; the value
   * is enforced by `supabase/managed-voice.sql`.
   */
  readonly voiceDailySeconds: number | null;
  /** Longest single voice transcription segment in seconds. */
  readonly voiceMaxAudioSeconds: number;
  /** Named teams under User access (invite/kick/ban). */
  readonly teamFeatures: boolean;
  /** Third-party Connections add-ons (Google, Microsoft, Slack, GitHub and more). */
  readonly connections: boolean;
}

export const TIER_LIMITS: Readonly<Record<TierId, TierLimits>> = Object.freeze({
  // Free covers one host computer and up to ten concurrent clients: a household
  // running its own project, or a small team the owner invites to their staff.
  // Local/IPC and direct-LAN viewing are unlimited. From 0.2.7 a signed-in Free host also
  // reaches the hosted relay: remote messaging, and relayed app preview within a small
  // monthly allowance that the account service meters (owner decision, 2026-12-15).
  // Remote desktop off the local network stays paid, and so does hosted TURN.
  // The Free numbers below are the proposed defaults; the account service holds the live
  // values in its plans row, so changing them is a data change plus this mirror.
  // The legacy preview count mirrors the deployed SQL payload; production admission
  // uses the pooled activeClients cap. Hosted TURN retains its paid allowance.
  free: Object.freeze({
    id: "free",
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
  }),
  premium: Object.freeze({
    id: "premium",
    activeClients: 25,
    localClients: null,
    previewClients: 25,
    pairedDevices: 30,
    virtualDisplays: true,
    relayMessaging: true,
    relayLivePreview: true,
    relayMonthlyBytes: 50_000_000_000,
    relayMonthlyRequests: 1_000_000,
    remoteMonthlySeconds: 72_000,
    voiceDailySeconds: 900,
    voiceMaxAudioSeconds: 120,
    teamFeatures: true,
    connections: true,
  }),
  business: Object.freeze({
    id: "business",
    activeClients: 40,
    localClients: null,
    previewClients: 40,
    pairedDevices: 100,
    virtualDisplays: true,
    relayMessaging: true,
    relayLivePreview: true,
    relayMonthlyBytes: 100_000_000_000,
    relayMonthlyRequests: 1_000_000,
    remoteMonthlySeconds: 162_000,
    voiceDailySeconds: 1_800,
    voiceMaxAudioSeconds: 120,
    teamFeatures: true,
    connections: true,
  }),
  ai: Object.freeze({
    id: "ai",
    activeClients: 40,
    localClients: null,
    previewClients: 40,
    pairedDevices: 100,
    virtualDisplays: true,
    relayMessaging: true,
    relayLivePreview: true,
    relayMonthlyBytes: 100_000_000_000,
    relayMonthlyRequests: 1_000_000,
    remoteMonthlySeconds: 162_000,
    voiceDailySeconds: 900,
    voiceMaxAudioSeconds: 120,
    teamFeatures: true,
    connections: true,
  }),
});

const TIER_ORDER: readonly TierId[] = ["free", "premium", "ai"];

/** True only for an exact known tier id; fail-closed check for untrusted input. */
export function isTierId(value: unknown): value is TierId {
  return typeof value === "string" && Object.hasOwn(TIER_LIMITS, value);
}

/**
 * COMPAT(proTierId): Amble Pro travels as `ai` on the wire; newer peers may send `pro`.
 * `enterprise` (contact sales) resolves to the reserved `business` row until it has its own.
 * Returns null for anything else, so callers fail closed to Free.
 */
export function normalizeTierId(value: unknown): TierId | null {
  if (typeof value !== "string") return null;
  if (value === "pro") return "ai";
  if (value === "enterprise") return "business";
  return isTierId(value) ? value : null;
}

/** Resolve limits, failing closed to Free for null, unknown or unverified tiers. */
export function limitsForTier(tier: string | null | undefined): TierLimits {
  const id = normalizeTierId(tier);
  return id ? TIER_LIMITS[id] : TIER_LIMITS.free;
}

/** Paid tiers include hosted allowances and raised limits beyond Free. */
export function isPaidTier(tier: string | null | undefined): boolean {
  const id = normalizeTierId(tier);
  return id !== null && id !== "free";
}

/**
 * The tier that would raise the given tier's capacity. `business` is not sold as
 * a self-serve upgrade, so it suggests `ai`. Null when already highest.
 */
export function upgradeTierFor(tier: TierId): TierId | null {
  if (tier === "business") return "ai";
  const index = TIER_ORDER.indexOf(tier);
  return index >= 0 && index < TIER_ORDER.length - 1 ? TIER_ORDER[index + 1] : null;
}

export type TierLimitCode =
  | "TIER_CLIENT_LIMIT"
  | "TIER_DEVICE_LIMIT"
  | "TIER_HOST_LIMIT"
  | "TIER_FEATURE_UNAVAILABLE";

export type TierFeature = "relayMessaging" | "relayLivePreview" | "teamFeatures" | "connections";

const FEATURE_LABELS: Record<TierFeature, string> = {
  relayMessaging: "remote messaging over the relay",
  relayLivePreview: "remote live app preview",
  teamFeatures: "team features",
  connections: "third-party connections",
};

/**
 * Typed capacity/feature refusal. `message` is the stable internal code so callers
 * can map it to a wire denial code; `wireCode` is what an existing client already
 * understands. Nothing here carries a secret or a client-supplied value.
 */
export class TierLimitError extends Error {
  constructor(
    public readonly code: TierLimitCode,
    public readonly tier: TierId,
    /** The cap that was reached, or null when the whole feature is gated. */
    public readonly limit: number | null,
    /** The next tier that would satisfy the request, or null when none does. */
    public readonly upgradeTo: TierId | null,
    public readonly feature: TierFeature | null = null,
    message: string = code,
  ) {
    super(message);
    this.name = "TierLimitError";
  }

  /**
   * Reuse an existing denial code: adding a new `lyre.preview.denied` value would
   * break older clients that validate the enum, so capacity refusals ride the
   * paid-required code and pairing refusals ride the pairing-limit code.
   */
  get wireCode(): string {
    switch (this.code) {
      case "TIER_DEVICE_LIMIT":
        return "PAIRING_LIMIT_REACHED";
      case "TIER_HOST_LIMIT":
        return "ACCOUNT_SERVER_CONFLICT";
      default:
        return "PREVIEW_PAID_REQUIRED";
    }
  }

  /** Short, actionable, secret-free text for a UI or a log line. */
  userMessage(): string {
    const upgrade = this.upgradeTo ? TIER_LIMITS[this.upgradeTo] : null;
    if (this.code === "TIER_FEATURE_UNAVAILABLE" && this.feature) {
      return `${FEATURE_LABELS[this.feature]} is included in the ${
        this.upgradeTo ?? "paid"
      } plan. Upgrade to use it.`;
    }
    if (this.code === "TIER_DEVICE_LIMIT") {
      const next = upgrade ? ` Upgrade to ${this.upgradeTo} for ${upgrade.pairedDevices}.` : "";
      return `Your ${this.tier} plan allows ${this.limit} paired devices. Remove one, or upgrade.${next}`;
    }
    if (this.code === "TIER_HOST_LIMIT") {
      return `This host is already registered to another account. Sign out of it there, then try again.`;
    }
    const next = upgrade ? ` Upgrade to ${this.upgradeTo} for ${upgrade.previewClients}.` : "";
    return `Your ${this.tier} plan allows ${this.limit} concurrent clients. Disconnect a client, or upgrade.${next}`;
  }
}

export function clientLimitError(tier: TierId, limit: number): TierLimitError {
  return new TierLimitError(
    "TIER_CLIENT_LIMIT",
    tier,
    limit,
    upgradeTierFor(tier),
    null,
    "PREVIEW_CLIENT_LIMIT",
  );
}

export function deviceLimitError(tier: TierId, limit: number): TierLimitError {
  return new TierLimitError(
    "TIER_DEVICE_LIMIT",
    tier,
    limit,
    upgradeTierFor(tier),
    null,
    "PAIRING_LIMIT_REACHED",
  );
}

export function featureUnavailableError(tier: TierId, feature: TierFeature): TierLimitError {
  return new TierLimitError(
    "TIER_FEATURE_UNAVAILABLE",
    tier,
    null,
    upgradeTierFor(tier),
    feature,
    "PREVIEW_PAID_REQUIRED",
  );
}

/** Throw a typed refusal when the tier does not include `feature`. */
export function assertTierFeature(tier: TierId, feature: TierFeature): void {
  if (!TIER_LIMITS[tier][feature]) throw featureUnavailableError(tier, feature);
}
