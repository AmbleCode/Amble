/**
 * COMPAT(lyreWireNames): added 2026-11-16 (ADR-0145), remove the `lyre-*` spellings from the
 * ACCEPT side after 2027-05-16 and flip EMIT to the `amble-*` spellings only once the
 * supported host/client floor is a release that accepts them (see
 * docs/implementation/lyre-wire-names-compat-20261116.md for the retention map).
 *
 * Commit aa1690e570 renamed protocol literals that Amble v0.1.11 emits, accepts and persists.
 * Every such literal is accepted in both spellings. Nothing negotiates the spelling, so every
 * emitter writes the v0.1.11 spelling (`*_EMIT`): a v0.1.11 peer, saved pin or saved pairing
 * parses it, and a current peer accepts it.
 */

export function isWireName<const T extends readonly string[]>(
  names: T,
  value: unknown,
): value is T[number] {
  return typeof value === "string" && (names as readonly string[]).includes(value);
}

// Owner enrollment / route offers (QR, LAN, overlay, nearby, developer, team viewer).
export const OWNER_V1_KINDS = ["lyre-owner-v1", "amble-owner-v1"] as const;
export const OWNER_V1_EMIT = "lyre-owner-v1" as const;
export const OWNER_LAN_KINDS = ["lyre-owner-lan-v1", "amble-owner-lan-v1"] as const;
export const OWNER_LAN_EMIT = "lyre-owner-lan-v1" as const;
export const OWNER_LAN_ENROLLMENT_KINDS = [
  "lyre-owner-lan-enrollment-v1",
  "amble-owner-lan-enrollment-v1",
] as const;
export const OWNER_LAN_ENROLLMENT_EMIT = "lyre-owner-lan-enrollment-v1" as const;
export const OWNER_NEARBY_KINDS = ["lyre-owner-nearby-v1", "amble-owner-nearby-v1"] as const;
export const OWNER_NEARBY_EMIT = "lyre-owner-nearby-v1" as const;
export const OWNER_OVERLAY_KINDS = ["lyre-owner-overlay-v1", "amble-owner-overlay-v1"] as const;
export const OWNER_OVERLAY_EMIT = "lyre-owner-overlay-v1" as const;
export const DEVELOPER_V1_KINDS = ["lyre-developer-v1", "amble-developer-v1"] as const;
export const DEVELOPER_V1_EMIT = "lyre-developer-v1" as const;
export const TEAM_VIEWER_V1_KINDS = ["lyre-team-viewer-v1", "amble-team-viewer-v1"] as const;
export const TEAM_VIEWER_V1_EMIT = "lyre-team-viewer-v1" as const;

// Signed / MAC'd context labels. The verifier derives the label from what the peer sent.
export const STUDIO_LOCAL_PROOF_LABELS = ["lyre-studio-local-v1", "amble-studio-local-v1"] as const;
export const STUDIO_LOCAL_PROOF_EMIT = "lyre-studio-local-v1" as const;

// Record owners and provenance values (wire and persisted project files).
export const PROJECT_BRIEF_OWNERS = ["lyre-project-brief", "amble-project-brief"] as const;
export const PROJECT_BRIEF_OWNER_EMIT = "lyre-project-brief" as const;
export const REVIEW_PRESETS_OWNERS = ["lyre-review-presets", "amble-review-presets"] as const;
export const REVIEW_PRESETS_OWNER_EMIT = "lyre-review-presets" as const;
export const SDK_INITIALIZE_TOOLS_LIST_PROVENANCE = [
  "lyre-sdk-initialize-tools-list",
  "amble-sdk-initialize-tools-list",
] as const;
export const SDK_INITIALIZE_TOOLS_LIST_EMIT = "lyre-sdk-initialize-tools-list" as const;
export const CLIENT_PREVIEW_DIAGNOSTIC_SOURCES = ["lyre-mobile", "amble-mobile"] as const;
export const CLIENT_PREVIEW_DIAGNOSTIC_SOURCE_EMIT = "lyre-mobile" as const;
export const CONNECTED_CLI_TERMINAL_ORIGINS = ["lyre-terminal", "amble-terminal"] as const;
export const CONNECTED_CLI_TERMINAL_ORIGIN_EMIT = "lyre-terminal" as const;

// Consent / policy version strings (persisted consent state and request fields).
export const MANAGED_AI_SCREENING_POLICIES = [
  "lyre-ai-screening-20261016-1",
  "amble-ai-screening-20261016-1",
] as const;
export const MANAGED_AI_SCREENING_POLICY_EMIT = "lyre-ai-screening-20261016-1" as const;
export const IMAGE_REVIEW_NOTICE_VERSIONS = [
  "lyre-image-transfer-1",
  "amble-image-transfer-1",
] as const;
export const IMAGE_REVIEW_NOTICE_VERSION_EMIT = "lyre-image-transfer-1" as const;

// Provider ids (agent snapshots, saved agents, provider config, harness experiments).
export const MANAGED_AI_PROVIDER_IDS = ["lyre-ai", "amble-ai"] as const;
export const MANAGED_AI_PROVIDER_EMIT = "lyre-ai" as const;
export const ROUTING_PROVIDER_IDS = ["lyre-routing", "amble-routing"] as const;
export const ROUTING_PROVIDER_EMIT = "lyre-routing" as const;

/** Map a legacy spelling to the current one for lookups keyed by the current spelling. */
export function normalizeLyreWireProviderId(id: string): string {
  if (id === "lyre-ai") return "amble-ai";
  if (id === "lyre-routing") return "amble-routing";
  for (const separator of ["/", ":"])
    if (id.startsWith(`lyre-routing${separator}`))
      return `amble-routing${separator}${id.slice("lyre-routing".length + 1)}`;
  return id;
}

/** Map a current spelling to the one a v0.1.11 peer understands. */
export function legacyLyreWireProviderId(id: string): string {
  if (id === "amble-ai") return "lyre-ai";
  if (id === "amble-routing") return "lyre-routing";
  for (const separator of ["/", ":"])
    if (id.startsWith(`amble-routing${separator}`))
      return `lyre-routing${separator}${id.slice("amble-routing".length + 1)}`;
  return id;
}

/**
 * Rewrite the provider-id fields of an outbound session message to the v0.1.11 spelling.
 * Used for a peer that did not advertise `CLIENT_CAPS.ambleProviderIds`. Only known
 * provider-id keys are rewritten (never free text, tool input or timeline content), and the
 * original message is returned untouched when nothing changes.
 */
const PROVIDER_ID_KEYS = new Set([
  "provider",
  "providerId",
  "displayProvider",
  "derivedFromProviderId",
  "extends",
]);
const PROVIDER_ID_LIST_KEYS = new Set(["supportedRuntimes"]);
const PROVIDER_PROJECTION_SKIP_KEYS = new Set([
  "timeline",
  "item",
  "event",
  "input",
  "output",
  "raw",
  "metadata",
  "content",
  "text",
  "messages",
]);

export function legacyLyreWireProviderIds<T>(value: T, depth = 0): T {
  if (depth > 12 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((entry) => {
      const mapped = legacyLyreWireProviderIds(entry, depth + 1);
      if (mapped !== entry) changed = true;
      return mapped;
    });
    return (changed ? next : value) as T;
  }
  const source = value as Record<string, unknown>;
  let result: Record<string, unknown> | null = null;
  for (const [key, entry] of Object.entries(source)) {
    let mapped: unknown = entry;
    if (PROVIDER_PROJECTION_SKIP_KEYS.has(key)) continue;
    if (typeof entry === "string" && PROVIDER_ID_KEYS.has(key)) {
      mapped = legacyLyreWireProviderId(entry);
    } else if (Array.isArray(entry) && PROVIDER_ID_LIST_KEYS.has(key)) {
      mapped = entry.map((item) =>
        typeof item === "string" ? legacyLyreWireProviderId(item) : item,
      );
      if ((mapped as unknown[]).every((item, index) => item === entry[index])) mapped = entry;
    } else {
      mapped = legacyLyreWireProviderIds(entry, depth + 1);
    }
    if (mapped !== entry) {
      result ??= { ...source };
      result[key] = mapped;
    }
  }
  return (result ?? value) as T;
}

// Persisted document markers (project files, shared bundles, shared configuration).
export const MEMORY_SCOPE_OWNERS = ["lyre-memory-scope", "amble-memory-scope"] as const;
export const MEMORY_SCOPE_OWNER_EMIT = "lyre-memory-scope" as const;
export const REPOSITORY_MEMORY_OWNERS = [
  "lyre-repository-memory",
  "amble-repository-memory",
] as const;
export const REPOSITORY_MEMORY_OWNER_EMIT = "lyre-repository-memory" as const;
export const SESSION_REFERENCE_FORMATS = [
  "lyre-session-reference",
  "amble-session-reference",
] as const;
export const SESSION_REFERENCE_FORMAT_EMIT = "amble-session-reference" as const;
export const AGENT_PROFILES_FORMATS = ["lyre-agent-profiles", "amble-agent-profiles"] as const;
export const AGENT_PROFILES_FORMAT_EMIT = "lyre-agent-profiles" as const;
export const VERIFICATION_CHECKPOINTS_OWNERS = [
  "lyre-verification-checkpoints",
  "amble-verification-checkpoints",
] as const;
export const VERIFICATION_CHECKPOINTS_OWNER_EMIT = "lyre-verification-checkpoints" as const;

/** Narrowing form of the LAN-kind check: true for an owner LAN offer in either spelling. */
export function isOwnerLanOffer<T extends { kind: string }>(
  offer: T,
): offer is Extract<T, { kind: (typeof OWNER_LAN_KINDS)[number] }> {
  return isWireName(OWNER_LAN_KINDS, offer.kind);
}
