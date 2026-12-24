import { z } from "zod";
import { normalizeAmbleWireProviderId } from "./amble-wire-names.js";

// COMPAT(amble-routing): added in v0.1.10, remove the server_info.features.ambleRouting gate
// after 2027-05-01 once the supported host floor is >= v0.1.9.
// Wire schemas stay pure (no transform/catch/preprocess) and every field added after the
// first release must be optional. Objects are not strict so older peers ignore new fields.

/** Provider id a chat selects to run through the saved routing list. */
export const AMBLE_ROUTING_PROVIDER_ID = "amble-routing";
/** Host-persisted chat label. Exactly "true" enables routing for that chat. */
export const AMBLE_ROUTING_ENABLED_LABEL = "amble.routing.enabled";
/**
 * An ordered subset of the host Routing list a Bot fails over through. The value is a JSON array
 * of host entry ids; it can only narrow the host list, never add a connection.
 */
export const AMBLE_ROUTING_BACKUPS_LABEL = "amble.routing.backups";
export const AMBLE_ROUTING_MAX_ENTRIES = 50;

/** Entry ids from a Bot's `amble.routing.backups` label. Invalid or duplicate ids are dropped. */
export function parseRoutingBackupIds(value: string | undefined): string[] {
  if (!value?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const ids: string[] = [];
  for (const item of parsed) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!id || id.length > 200 || ids.includes(id)) continue;
    ids.push(id);
    if (ids.length >= AMBLE_ROUTING_MAX_ENTRIES) break;
  }
  return ids;
}

/** How a routed chat chooses its starting entry from the saved ordered list. */
export const AMBLE_ROUTING_STRATEGIES = [
  "priority",
  "round-robin",
  "random",
  "least-used",
  "fill-first",
  "auto",
] as const;
export const AmbleRoutingStrategySchema = z.enum(AMBLE_ROUTING_STRATEGIES);
export type AmbleRoutingStrategy = z.infer<typeof AmbleRoutingStrategySchema>;

/** Provider model id for one strategy. Plain "amble-routing" keeps the priority behavior. */
export function ambleRoutingModelId(strategy: AmbleRoutingStrategy): string {
  return `${AMBLE_ROUTING_PROVIDER_ID}:${strategy}`;
}

/** Read a strategy from a selected model id or an MCP provider/model pair. */
export function parseAmbleRoutingStrategy(value: string | undefined): AmbleRoutingStrategy {
  const text = value === undefined ? undefined : normalizeAmbleWireProviderId(value.trim());
  if (!text) return "priority";
  let separator: string | null = null;
  if (text.startsWith(`${AMBLE_ROUTING_PROVIDER_ID}:`)) separator = ":";
  else if (text.startsWith(`${AMBLE_ROUTING_PROVIDER_ID}/`)) separator = "/";
  const candidate = separator ? text.slice(AMBLE_ROUTING_PROVIDER_ID.length + 1) : text;
  return (AMBLE_ROUTING_STRATEGIES as readonly string[]).includes(candidate)
    ? (candidate as AmbleRoutingStrategy)
    : "priority";
}

const Id = z.string().min(1).max(200);

/**
 * One position in the ordered list. `providerId` names a saved connection (a native login,
 * a saved API key or any other provider the host already lists). Credentials never appear here.
 */
export const AmbleRoutingEntrySchema = z.object({
  id: Id,
  providerId: Id,
  modelId: Id.optional(),
  label: z.string().max(120).optional(),
  enabled: z.boolean().optional(),
  /**
   * Owner attestation that this API key belongs to a separately held account. Without it the
   * host does not switch to another key of the same service after a rate or usage limit.
   */
  separateAccount: z.boolean().optional(),
  /**
   * Permission mode a new chat starts in when it begins on this entry, such as the provider's
   * bypass mode. Absent means the provider's own default. It applies only at chat creation by an
   * owner session; a switch or fork keeps its existing mode mapping.
   */
  defaultModeId: Id.optional(),
  /**
   * Owner opt-in for a provider that lists no permission modes at all (some providers have none).
   * Without it the host refuses to switch a chat onto such a provider, because it cannot confirm
   * the chat keeps at least its current approvals. With it the chat runs in the provider's own
   * default and the switch notice says so. It never applies to a provider that does list modes.
   */
  acceptProviderDefaultMode: z.boolean().optional(),
});

export const AmbleRoutingListSchema = z.object({
  entries: z.array(AmbleRoutingEntrySchema).max(AMBLE_ROUTING_MAX_ENTRIES),
  /** Absent means true: go back to the first usable entry once its limit resets. */
  returnToTopWhenReset: z.boolean().optional(),
  /**
   * Services the owner allowed to receive this chat's history when a switch crosses services.
   * Service ids are the `service` values in the list snapshot's `connections`.
   */
  allowedServices: z.array(Id).max(AMBLE_ROUTING_MAX_ENTRIES).optional(),
});

/** Read-only host knowledge about one saved entry's connection. */
export const AmbleRoutingEntryConnectionSchema = z.object({
  entryId: Id,
  available: z.boolean(),
  displayName: z.string().max(200).optional(),
  /** Entries with the same service can keep their native session when switched. */
  service: z.string().max(200).optional(),
  credentialClass: z.enum(["subscription", "api-key", "other"]).optional(),
  /** "manual-only" entries stay in the list but are never a target of automatic switching. */
  autoRotation: z.enum(["automatic", "manual-only"]).optional(),
  /** Short reason for a manual-only entry or a skipped switch condition. */
  policyNote: z.string().max(300).optional(),
});

export const AmbleRoutingErrorSchema = z.object({
  code: z.string().max(100),
  message: z.string().max(1000),
});

/**
 * A list-level warning the UI renders next to the list. It never blocks a save or a switch.
 * `message` is a complete English fallback; clients may localize from `code`.
 */
export const AmbleRoutingWarningSchema = z.object({
  code: z.string().max(100),
  message: z.string().max(500),
  entryIds: z.array(Id).max(AMBLE_ROUTING_MAX_ENTRIES),
});

export const AmbleRoutingListSnapshotSchema = AmbleRoutingListSchema.extend({
  revision: z.string().max(160),
  /**
   * Present when the saved list could not be read as written: the host started with an empty
   * list (`AMBLE_ROUTING_LIST_QUARANTINED`, the file was copied aside) or found a list written by a
   * newer Amble and keeps it untouched (`AMBLE_ROUTING_LIST_NEWER_SCHEMA`, saves are refused).
   */
  diagnostic: AmbleRoutingErrorSchema.optional(),
  warnings: z.array(AmbleRoutingWarningSchema).max(10).optional(),
  connections: z.array(AmbleRoutingEntryConnectionSchema).max(AMBLE_ROUTING_MAX_ENTRIES).optional(),
});

export const AmbleRoutingUsageEntrySchema = z.object({
  entryId: Id,
  providerId: Id,
  status: z.enum(["available", "cooling_down"]),
  /** ISO time the limit clears. Present when status is cooling_down and the provider said when. */
  resetsAt: z.string().max(64).optional(),
  reason: z.enum(["usage", "rate", "authentication", "error"]).optional(),
  remaining: z.number().optional(),
  limit: z.number().optional(),
  observedAt: z.string().max(64).optional(),
});

/**
 * One saved connection's own usage reading, independent of the routing list, so a model picker or
 * switch target can show "used" and "back at" for any connection the host has observed.
 */
export const AmbleRoutingConnectionUsageSchema = z.object({
  providerId: Id,
  /** Present when the reading belongs to one model rather than the whole connection. */
  modelId: Id.optional(),
  /** 0-100, rounded; absent when the provider did not report both remaining and limit. */
  usedPct: z.number().min(0).max(100).nullable(),
  /** ISO time a reported limit clears; null when the connection is usable now. */
  backAt: z.string().max(64).nullable(),
  /** ISO time the connection is forecast to run out at its current pace; absent on older hosts. */
  runsOutAt: z.string().max(64).nullable().optional(),
  observedAt: z.string().max(64).optional(),
});

/**
 * Liveness snapshot of Amble Routing on the host. Additive: older hosts omit `health` from the
 * usage response and clients show "unavailable". Times are ISO strings from the host clock;
 * no entry label, key or provider output appears here.
 */
export const AmbleRoutingHealthSchema = z.object({
  /** Host clock when the snapshot was taken; clients use it to decide staleness. */
  generatedAt: z.string().max(64),
  /** True when the saved list has at least one enabled entry. */
  enabled: z.boolean(),
  activeEntryId: Id.optional(),
  activeProviderId: Id.optional(),
  activeModelId: Id.optional(),
  /** Entries currently cooling down. */
  coolingDownEntryIds: z.array(Id).max(AMBLE_ROUTING_MAX_ENTRIES),
  /** True when no enabled entry can run right now. */
  allExhausted: z.boolean(),
  lastSuccessAt: z.string().max(64).optional(),
  lastFailoverAt: z.string().max(64).optional(),
  lastFailoverReason: z.enum(["usage", "rate", "authentication", "error"]).optional(),
  /** A routing-level problem, such as a quarantined or newer-schema list. Diagnostic code only. */
  errorCode: z.string().max(120).optional(),
});

export const AmbleRoutingListGetRequestSchema = z.object({
  type: z.literal("amble.routing.list.get.request"),
  requestId: z.string().min(1).max(256),
});

export const AmbleRoutingListSaveRequestSchema = z.object({
  type: z.literal("amble.routing.list.save.request"),
  requestId: z.string().min(1).max(256),
  list: AmbleRoutingListSchema,
  /** When set, the save fails with AMBLE_ROUTING_REVISION_CONFLICT if the host list changed. */
  expectedRevision: z.string().max(160).optional(),
});

export const AmbleRoutingUsageGetRequestSchema = z.object({
  type: z.literal("amble.routing.usage.get.request"),
  requestId: z.string().min(1).max(256),
});

export const AmbleRoutingListGetResponseSchema = z.object({
  type: z.literal("amble.routing.list.get.response"),
  payload: z.object({
    requestId: z.string(),
    list: AmbleRoutingListSnapshotSchema.nullable(),
    error: AmbleRoutingErrorSchema.nullable(),
  }),
});

export const AmbleRoutingListSaveResponseSchema = z.object({
  type: z.literal("amble.routing.list.save.response"),
  payload: z.object({
    requestId: z.string(),
    list: AmbleRoutingListSnapshotSchema.nullable(),
    error: AmbleRoutingErrorSchema.nullable(),
  }),
});

export const AmbleRoutingUsageGetResponseSchema = z.object({
  type: z.literal("amble.routing.usage.get.response"),
  payload: z.object({
    requestId: z.string(),
    entries: z.array(AmbleRoutingUsageEntrySchema).max(AMBLE_ROUTING_MAX_ENTRIES),
    /** The entry a new request would use right now. Absent when no entry can run. */
    activeEntryId: Id.optional(),
    /** COMPAT(amble-routing-health): absent on hosts older than this field. */
    health: AmbleRoutingHealthSchema.optional(),
    /** Per-connection readings outside the list; absent on hosts older than this field. */
    connections: z.array(AmbleRoutingConnectionUsageSchema).max(500).optional(),
    error: AmbleRoutingErrorSchema.nullable(),
  }),
});

/** List-level warning codes returned in `warnings[].code`. */
export const AMBLE_ROUTING_WARNING_CODES = {
  OPENROUTER_MULTIPLE: "AMBLE_ROUTING_OPENROUTER_MULTIPLE",
  COPILOT_MULTIPLE: "AMBLE_ROUTING_COPILOT_MULTIPLE",
} as const;

export const AMBLE_ROUTING_DIAGNOSTIC_CODES = {
  UNAVAILABLE: "AMBLE_ROUTING_UNAVAILABLE",
  INVALID_LIST: "AMBLE_ROUTING_INVALID_LIST",
  REVISION_CONFLICT: "AMBLE_ROUTING_REVISION_CONFLICT",
  SAVE_FAILED: "AMBLE_ROUTING_SAVE_FAILED",
  LIST_QUARANTINED: "AMBLE_ROUTING_LIST_QUARANTINED",
  LIST_NEWER_SCHEMA: "AMBLE_ROUTING_LIST_NEWER_SCHEMA",
  READ_ONLY: "AMBLE_ROUTING_READ_ONLY",
  SWITCHED: "AMBLE_ROUTING_SWITCHED",
  MOVED: "AMBLE_ROUTING_MOVED",
  RETURNED: "AMBLE_ROUTING_RETURNED",
  EXHAUSTED: "AMBLE_ROUTING_EXHAUSTED",
  SWITCH_FAILED: "AMBLE_ROUTING_SWITCH_FAILED",
} as const;

export type AmbleRoutingEntry = z.infer<typeof AmbleRoutingEntrySchema>;
export type AmbleRoutingList = z.infer<typeof AmbleRoutingListSchema>;
export type AmbleRoutingListSnapshot = z.infer<typeof AmbleRoutingListSnapshotSchema>;
export type AmbleRoutingUsageEntry = z.infer<typeof AmbleRoutingUsageEntrySchema>;
export type AmbleRoutingConnectionUsage = z.infer<typeof AmbleRoutingConnectionUsageSchema>;
export type AmbleRoutingHealth = z.infer<typeof AmbleRoutingHealthSchema>;
export type AmbleRoutingWarning = z.infer<typeof AmbleRoutingWarningSchema>;
export type AmbleRoutingError = z.infer<typeof AmbleRoutingErrorSchema>;
