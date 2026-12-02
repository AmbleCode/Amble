import type {
  AmbleRoutingEntry,
  AmbleRoutingListSnapshot,
  AmbleRoutingUsageEntry,
  RoutingConnectionOption,
  RoutingRowModel,
  RoutingRowStatus,
} from "./types";

/** The host treats an absent flag as on. */
export function isEntryEnabled(entry: AmbleRoutingEntry): boolean {
  return entry.enabled !== false;
}

/** The host treats an absent flag as on: return to the first usable entry after a reset. */
export function isReturnToTop(value: boolean | undefined): boolean {
  return value !== false;
}

/** Moves one entry by `delta` positions; out-of-range moves return the same array. */
export function moveEntry(entries: AmbleRoutingEntry[], id: string, delta: -1 | 1) {
  const from = entries.findIndex((entry) => entry.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= entries.length) return entries;
  const next = entries.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Applies a drag result: `orderedIds` must be a permutation of the current entries. */
export function applyOrder(entries: AmbleRoutingEntry[], orderedIds: string[]) {
  if (orderedIds.length !== entries.length) return entries;
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const next: AmbleRoutingEntry[] = [];
  for (const id of orderedIds) {
    const entry = byId.get(id);
    if (!entry || next.includes(entry)) return entries;
    next.push(entry);
  }
  return next;
}

export function isSameOrder(a: AmbleRoutingEntry[], b: AmbleRoutingEntry[]): boolean {
  return a.length === b.length && a.every((entry, index) => entry.id === b[index]?.id);
}

export type AddEntryValidation =
  | { ok: true }
  | {
      ok: false;
      reason: "missing_connection" | "missing_model" | "duplicate" | "unknown" | "full";
    };

export const MAX_ENTRIES = 50;

/** Describes the pair that would actually be submitted; the same pair cannot be listed twice. */
export function validateNewEntry(
  entries: AmbleRoutingEntry[],
  catalog: RoutingConnectionOption[],
  providerId: string | null,
  modelId: string | null,
): AddEntryValidation {
  if (entries.length >= MAX_ENTRIES) return { ok: false, reason: "full" };
  if (!providerId) return { ok: false, reason: "missing_connection" };
  const connection = catalog.find((item) => item.id === providerId);
  if (!connection) return { ok: false, reason: "unknown" };
  if (connection.models.length > 0) {
    if (!modelId) return { ok: false, reason: "missing_model" };
    if (!connection.models.some((model) => model.id === modelId)) {
      return { ok: false, reason: "unknown" };
    }
  }
  const duplicate = entries.some(
    (entry) => entry.providerId === providerId && (entry.modelId ?? null) === (modelId ?? null),
  );
  return duplicate ? { ok: false, reason: "duplicate" } : { ok: true };
}

export interface AddConfirmations {
  /** The chat history would go to a service this list does not already include. */
  newService: boolean;
  /** Another saved key or login from the same service is already listed. */
  secondEntryOfService: boolean;
}

/** Which acknowledgements adding this connection needs before it is saved. */
export function requiredConfirmations(
  entries: AmbleRoutingEntry[],
  catalog: RoutingConnectionOption[],
  connection: RoutingConnectionOption,
): AddConfirmations {
  const byId = new Map(catalog.map((item) => [item.id, item]));
  const listed = entries
    .map((entry) => byId.get(entry.providerId))
    .filter((item): item is RoutingConnectionOption => item !== undefined);
  const sameService = listed.filter((item) => item.serviceId === connection.serviceId);
  return {
    newService: listed.length > 0 && sameService.length === 0,
    // Any second connection of one service, key or login: the host's policy treats each as a
    // separate account that must be attested before it is switched to after a limit.
    secondEntryOfService: sameService.some((item) => item.id !== connection.id),
  };
}

export function parseResetMs(resetsAt: string | undefined): number | null {
  if (!resetsAt) return null;
  const value = Date.parse(resetsAt);
  return Number.isFinite(value) ? value : null;
}

/** Host warnings that name each entry, in the host's own words. */
function warningsByEntry(snapshot: Pick<AmbleRoutingListSnapshot, "warnings"> | null) {
  const byEntry = new Map<string, string[]>();
  for (const warning of snapshot?.warnings ?? []) {
    for (const entryId of warning.entryIds) {
      byEntry.set(entryId, [...(byEntry.get(entryId) ?? []), warning.message]);
    }
  }
  return byEntry;
}

/** Warnings the host reported without naming an entry; shown beside the list. */
export function listLevelWarnings(snapshot: Pick<AmbleRoutingListSnapshot, "warnings"> | null) {
  return (snapshot?.warnings ?? []).filter((warning) => warning.entryIds.length === 0);
}

function usageStatus(usage: AmbleRoutingUsageEntry | undefined, nowMs: number): RoutingRowStatus {
  if (!usage || usage.status === "available") return { kind: "ready" };
  if (usage.reason === "authentication") return { kind: "needs_attention", reason: "sign_in" };
  const untilMs = parseResetMs(usage.resetsAt);
  // The host drops a cooldown at its reset time; an elapsed one is stale until the next read.
  if (untilMs !== null && untilMs <= nowMs) return { kind: "ready" };
  return { kind: "cooling_down", untilMs };
}

type HostConnectionInfo = NonNullable<AmbleRoutingListSnapshot["connections"]>[number];

/** Credential class and policy as the host reports them, with the saved kind as a fallback. */
function hostTraits(
  info: HostConnectionInfo | undefined,
  connection: RoutingConnectionOption | null,
) {
  return {
    serviceLabel: connection?.serviceLabel ?? info?.service ?? null,
    connectionKind: connection?.kind ?? null,
    freeTier: connection?.freeTier === true,
    subscription: info?.credentialClass
      ? info.credentialClass === "subscription"
      : connection?.kind === "login",
    manualOnly: info?.autoRotation === "manual-only",
    policyNote: info?.policyNote ?? null,
  };
}

function rowStatus(input: {
  enabled: boolean;
  missing: boolean;
  usage: AmbleRoutingUsageEntry | undefined;
  nowMs: number;
}): RoutingRowStatus {
  if (!input.enabled) return { kind: "off" };
  if (input.missing) return { kind: "needs_attention", reason: "connection_missing" };
  return usageStatus(input.usage, input.nowMs);
}

/**
 * Joins entries with the connections they point at. A connection that is gone is reported as
 * needing attention rather than hidden, and an off entry never claims a live status.
 */
export function buildRows(input: {
  entries: AmbleRoutingEntry[];
  catalog: RoutingConnectionOption[];
  snapshot: Pick<AmbleRoutingListSnapshot, "connections" | "warnings"> | null;
  usage: AmbleRoutingUsageEntry[];
  activeEntryId?: string;
  nowMs: number;
}): RoutingRowModel[] {
  const warnings = warningsByEntry(input.snapshot);
  const byProvider = new Map(input.catalog.map((item) => [item.id, item]));
  const hostInfo = new Map((input.snapshot?.connections ?? []).map((item) => [item.entryId, item]));
  const usageByEntry = new Map(input.usage.map((item) => [item.entryId, item]));
  return input.entries.map((entry) => {
    const connection = byProvider.get(entry.providerId) ?? null;
    const info = hostInfo.get(entry.id);
    const model = connection?.models.find((item) => item.id === entry.modelId) ?? null;
    const enabled = isEntryEnabled(entry);
    const missing = info ? !info.available : connection === null;
    const live = rowStatus({
      enabled,
      missing,
      usage: usageByEntry.get(entry.id),
      nowMs: input.nowMs,
    });
    // Only an entry that can run is marked active, so a stale id never hides a cooldown.
    const status: RoutingRowStatus =
      live.kind === "ready" && entry.id === input.activeEntryId ? { kind: "active" } : live;
    return {
      entry,
      enabled,
      modelLabel: model?.label ?? entry.modelId ?? "",
      connectionLabel: missing ? null : (info?.displayName ?? connection?.label ?? null),
      ...hostTraits(info, connection),
      modes: connection?.modes ?? [],
      defaultModeId: entry.defaultModeId ?? null,
      offersNoModes: connection?.modeless === true,
      acceptsProviderDefaultMode: entry.acceptProviderDefaultMode === true,
      warnings: warnings.get(entry.id) ?? [],
      status,
    };
  });
}

/** The earliest future cooldown end, so a screen can refresh exactly when a row clears. */
export function nextCooldownEnd(rows: RoutingRowModel[], nowMs: number): number | null {
  let next: number | null = null;
  for (const row of rows) {
    if (row.status.kind !== "cooling_down" || row.status.untilMs === null) continue;
    if (row.status.untilMs > nowMs && (next === null || row.status.untilMs < next)) {
      next = row.status.untilMs;
    }
  }
  return next;
}

/** Wall-clock text for a cooldown end: the time today, otherwise date and time. */
export function formatCooldownEnd(untilMs: number, nowMs: number, locale?: string): string {
  const until = new Date(untilMs);
  const now = new Date(nowMs);
  const sameDay =
    until.getFullYear() === now.getFullYear() &&
    until.getMonth() === now.getMonth() &&
    until.getDate() === now.getDate();
  return new Intl.DateTimeFormat(
    locale,
    sameDay
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
  ).format(until);
}

/**
 * Why the Routing page is or is not usable. The host advertises `features.ambleRouting` to the
 * owner only, but lists the `amble-routing` provider for every session that can create chats, so
 * a listed provider without the flag means "supported, but not for this session".
 */
export function routingAvailability(input: {
  supported: boolean;
  providerListed: boolean;
}): "available" | "denied" | "unsupported" {
  if (input.supported) return "available";
  return input.providerListed ? "denied" : "unsupported";
}
