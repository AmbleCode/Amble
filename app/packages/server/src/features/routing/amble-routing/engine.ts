import type { AmbleRoutingEntry, AmbleRoutingList } from "@getpaseo/protocol/amble-routing";
import type { RoutingFailureReason } from "./limit-info.js";
import type {
  PolicyEntry,
  PolicyEntryVerdict,
  RoutingConnection,
  RoutingPolicy,
} from "./policy.js";

/**
 * Errors no other entry could fix: the request itself was refused or stopped by the host or the
 * person, not by the provider. A region or eligibility block belongs here too: a switch must
 * not be used to get around it, and moving the same chat to another key of that vendor would. Cancellation normally arrives as its own event; the patterns here
 * are a second fence for text that still names it.
 */
const NOT_SWITCHABLE =
  /\bIMAGE_[A-Z_]+|REGION_BLOCK|(?:not|isn't|unavailable) (?:available|supported) in your (?:country|region|location)|(?:country|region|territory|location) (?:is )?not supported|unsupported (?:country|region|territory)|access (?:is )?(?:denied|blocked|restricted) (?:from|in) your (?:country|region|location)|not (?:available|offered) in your (?:country|region)|REMOTE_MODEL_DENIED|[A-Z_]+_DENIED\b|permission (?:was )?denied|not permitted|(?:request|turn|operation) (?:was )?(?:cancell?ed|aborted)|AbortError|canceled by (?:the )?user/i;

/** Any provider error switches, except the ones the host or the person caused. */
export function isRoutingSwitchableFailure(message: string): boolean {
  return !NOT_SWITCHABLE.test(message);
}

export type SkipReason =
  | "disabled"
  | "unavailable"
  | "attempted"
  | "cooling-down"
  | "manual-only"
  | "policy"
  | "consent";

export interface SkippedEntry {
  entryId: string;
  reason: SkipReason;
  note?: string;
  /** Epoch ms for a cooling-down entry. */
  until?: number;
}

export type SwitchMode = "resume" | "fork";

export interface SelectEntryInput {
  list: AmbleRoutingList;
  connections: ReadonlyMap<string, RoutingConnection>;
  verdicts: readonly PolicyEntryVerdict[];
  policy: RoutingPolicy;
  /** Epoch ms the entry's connection, or its model on that connection, clears; null when ready. */
  coolingDownUntil: (providerId: string, modelId?: string) => number | null;
  /** Entries already tried for this request. */
  attempted: ReadonlySet<string>;
  /** Services that already hold this chat's history. */
  usedServices: ReadonlySet<string>;
  /** The entry the chat is on now; null for a chat that has not started on one. */
  currentEntryId: string | null;
  /**
   * "after-current" scans circularly from the entry after the current one (failure recovery).
   * "top" scans from the first entry (a new request that returns to the top).
   */
  scan: "top" | "after-current";
  /** Present when the current entry just failed. */
  failure?: { reason: RoutingFailureReason };
  /** Entries that hit a rate or usage limit in this request or are cooling down from one. */
  limitedEntryIds: ReadonlySet<string>;
  /** Start scanning here when the chosen strategy names a preferred entry. */
  preferredEntryId?: string;
}

export type EntrySelection =
  | {
      kind: "entry";
      entry: AmbleRoutingEntry;
      index: number;
      connection: RoutingConnection;
      /** "none" when the chosen entry is already the chat's entry. */
      mode: SwitchMode | "none";
      skipped: SkippedEntry[];
    }
  | { kind: "none"; nextResetAt: number | null; skipped: SkippedEntry[] };

/** Only the same native session owner resumes the native session; every other pair Forks. */
export function switchModeBetween(from: RoutingConnection, to: RoutingConnection): SwitchMode {
  return from.sessionOwner === to.sessionOwner ? "resume" : "fork";
}

interface SkipContext {
  input: SelectEntryInput;
  verdicts: ReadonlyMap<string, PolicyEntryVerdict>;
  current: AmbleRoutingEntry | undefined;
  currentConnection: RoutingConnection | undefined;
}

type SkipDecision = Omit<SkippedEntry, "entryId">;

function limitedPolicyEntries(context: SkipContext): PolicyEntry[] {
  const { input } = context;
  return input.list.entries.flatMap((entry) => {
    const connection = input.connections.get(entry.providerId);
    return connection && input.limitedEntryIds.has(entry.id) ? [{ entry, connection }] : [];
  });
}

/** Why an entry cannot be the target right now, or null when it can. */
function skipDecision(
  context: SkipContext,
  entry: AmbleRoutingEntry,
  connection: RoutingConnection | undefined,
): SkipDecision | null {
  const { input } = context;
  if (entry.enabled === false) return { reason: "disabled" };
  if (!connection?.available) return { reason: "unavailable" };
  if (input.attempted.has(entry.id)) return { reason: "attempted" };
  const until = input.coolingDownUntil(entry.providerId, entry.modelId);
  if (until !== null) return { reason: "cooling-down", until };
  // The chat's own entry is never blocked by switch rules: staying is not a switch.
  if (entry.id === input.currentEntryId) return null;
  const verdict = context.verdicts.get(entry.id);
  if (verdict?.autoRotation === "manual-only") return { reason: "manual-only", note: verdict.note };
  const switchVerdict = input.policy.allowSwitch({
    from:
      context.current && context.currentConnection
        ? { entry: context.current, connection: context.currentConnection }
        : null,
    to: { entry, connection },
    reason: input.failure?.reason ?? null,
    limited: limitedPolicyEntries(context),
  });
  if (!switchVerdict.allowed) return { reason: "policy", note: switchVerdict.note };
  // A chat with no history yet has nothing to disclose; the owner's list is the choice.
  const holdsHistory = input.usedServices.size > 0;
  const allowed =
    input.usedServices.has(connection.service) ||
    (input.list.allowedServices ?? []).includes(connection.service);
  return holdsHistory && !allowed ? { reason: "consent" } : null;
}

function modeFor(
  isCurrent: boolean,
  currentConnection: RoutingConnection | undefined,
  connection: RoutingConnection,
): SwitchMode | "none" {
  if (isCurrent) return "none";
  return currentConnection ? switchModeBetween(currentConnection, connection) : "fork";
}

/**
 * Every entry the chat may ever run on, whether or not it is cooling down or was already tried:
 * enabled, available and allowed by the switch rules.
 */
export function eligibleEntries(
  input: Omit<SelectEntryInput, "coolingDownUntil" | "attempted" | "scan">,
): AmbleRoutingEntry[] {
  const current = input.list.entries.find((entry) => entry.id === input.currentEntryId);
  const context: SkipContext = {
    input: { ...input, coolingDownUntil: () => null, attempted: new Set(), scan: "top" },
    verdicts: new Map(input.verdicts.map((verdict) => [verdict.entryId, verdict])),
    current,
    currentConnection: current ? input.connections.get(current.providerId) : undefined,
  };
  return input.list.entries.filter(
    (entry) => !skipDecision(context, entry, input.connections.get(entry.providerId)),
  );
}

/** Pure choice of the next entry. Applies every skip rule once and records why. */
export function selectEntry(input: SelectEntryInput): EntrySelection {
  const entries = input.list.entries;
  const currentIndex = entries.findIndex((entry) => entry.id === input.currentEntryId);
  const current = currentIndex >= 0 ? entries[currentIndex] : undefined;
  const context: SkipContext = {
    input,
    verdicts: new Map(input.verdicts.map((verdict) => [verdict.entryId, verdict])),
    current,
    currentConnection: current ? input.connections.get(current.providerId) : undefined,
  };
  const start = input.scan === "top" || currentIndex < 0 ? 0 : currentIndex + 1;
  const preferredIndex = input.preferredEntryId
    ? entries.findIndex((entry) => entry.id === input.preferredEntryId)
    : -1;
  const skipped: SkippedEntry[] = [];
  let nextResetAt: number | null = null;

  const scanStart = input.scan === "top" && preferredIndex >= 0 ? preferredIndex : start;
  for (let offset = 0; offset < entries.length; offset += 1) {
    const index = (scanStart + offset) % entries.length;
    const entry = entries[index];
    const connection = input.connections.get(entry.providerId);
    const blocked = skipDecision(context, entry, connection);
    if (blocked || !connection) {
      const decision = blocked ?? { reason: "unavailable" as const };
      skipped.push({ entryId: entry.id, ...decision });
      if (decision.until !== undefined)
        nextResetAt = nextResetAt === null ? decision.until : Math.min(nextResetAt, decision.until);
      continue;
    }
    const mode = modeFor(entry.id === input.currentEntryId, context.currentConnection, connection);
    return { kind: "entry", entry, index, connection, mode, skipped };
  }
  return { kind: "none", nextResetAt, skipped };
}
