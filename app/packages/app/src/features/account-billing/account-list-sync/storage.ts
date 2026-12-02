import { z } from "zod";
// AsyncStorage's shape satisfies zustand's StateStorage, so no adapter is needed.
import type { PersistStorage, StateStorage } from "zustand/middleware";
import {
  AccountListEntrySchema,
  accountListEntryKey,
  type AccountListEntries,
} from "@getpaseo/protocol/account-list-sync";

/**
 * Durable local persistence for account list sync.
 *
 * Two budgets exist and only one of them is the network's. `ACCOUNT_LIST_SYNC_MAX_BYTES`
 * bounds what may be *exchanged* with the service; it must never bound what this device
 * *retains*. Pending edits, the cached account snapshot and the independent device backup
 * are the only presentation state that survives a restart, so an account that outgrows
 * the network budget is exactly the account that still needs its local copy. The envelope
 * therefore uses its own, larger, practical limits, and nothing here is ever deleted to
 * make a write fit.
 *
 * The write rule is deliberately blunt: a proposed write that is not storable leaves the
 * stored envelope byte-for-byte unchanged and leaves the caller's in-memory state alone.
 * No account is isolated out of a write, no valid snapshot is replaced with empty maps,
 * `removeItem` is never reached to make a write fit, and a rejection never becomes data
 * loss.
 *
 * Read does not prune either, and that is load-bearing rather than an omission. Hydration
 * is followed by a normal write, so anything `getItem` dropped would be persisted over
 * intact bytes -- permanently destroying pending edits because a budget had changed or the
 * device held more accounts than some earlier cap allowed. A structurally valid envelope
 * therefore always hydrates intact; the only read-time salvage is `salvageEnvelope`, which
 * runs when the stored envelope itself cannot be parsed and rebuilds it per account.
 */
const STORAGE_KEY = "amble-account-list-sync-v1";

/** One entry: the same identity rule as the wire schema, without an aggregate budget. */
const durableEntries = z
  .record(z.string().min(1).max(4096), AccountListEntrySchema)
  .refine((entries) =>
    Object.entries(entries).every(([key, entry]) => key === accountListEntryKey(entry)),
  );

const byAccount = z.record(z.string().min(1).max(128), durableEntries);

/**
 * Practical local limits, far larger than the network budget and the 2,048-entry wire
 * cap, so a long history is retained rather than discarded. They bound one device's own
 * disk use; they are not a mirror of any server rule.
 */
export const ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES = 16 * 262144;
export const ACCOUNT_LIST_SYNC_LOCAL_MAX_ENTRIES = 65536;

/**
 * Write-only ceiling on the whole envelope. Per-map limits bound any single account's map;
 * this bounds all of them together, so many large accounts cannot accumulate without limit.
 *
 * Write-only by construction: `getItem` never consults it, so an envelope stored under a
 * larger ceiling still hydrates intact. It is always evaluated against the *proposed* state,
 * so a smaller proposal is accepted — a device can drain back under the ceiling through
 * ordinary successful exchanges and can never be wedged by its own budget.
 */
export const ACCOUNT_LIST_SYNC_LOCAL_MAX_TOTAL_BYTES = 32 * 1024 * 1024;

/**
 * What happened to the last proposed write. Reported so the row can stop promising that
 * changes were kept when they were not.
 *
 * `invalid` means the proposal was not a storable envelope at all; `per-map` and `aggregate`
 * mean it was storable but past a budget; `backing` means the device itself refused it. No
 * account identifier, byte count or timestamp travels here: the UI needs the category, and
 * those details would name accounts and leak storage shape.
 */
export type DurableWriteResult =
  | { readonly status: "stored" }
  | { readonly status: "rejected"; readonly reason: "invalid" | "per-map" | "aggregate" }
  | { readonly status: "failed"; readonly reason: "backing" };

const persisted = z.strictObject({
  enabled: z.boolean(),
  pendingByAccount: byAccount,
  localBackup: durableEntries.nullable(),
  cachedByAccount: byAccount,
});
export type DurableSyncState = z.infer<typeof persisted>;

const envelope = z.strictObject({
  state: persisted,
  version: z.number().int().nonnegative().optional(),
});

/** Bytes this device would store, counted the same way the network budget is counted. */
export function durableBytes(entries: AccountListEntries): number {
  return new TextEncoder().encode(JSON.stringify(entries)).length;
}

export interface DurableSyncStorageOptions {
  /** Required. `StateStorage` from zustand; AsyncStorage structurally satisfies it. */
  backing: StateStorage;
  key?: string;
  /**
   * Called once per completed write attempt. Never called from inside a notification, and
   * a notification must not trigger another write: the caller reports into a separate
   * non-persisted store, which cannot reach this path.
   */
  onWriteResult?: (result: DurableWriteResult) => void;
  /**
   * Overrides for the practical local write budgets. Production uses the exported
   * constants. These exist so the write-refusal path is reachable with small fixtures
   * instead of megabyte-scale data. There is deliberately no account-count cap and no
   * read-time use of these limits: see the note above `createDurableSyncStorage`.
   */
  maxBytes?: number;
  maxEntries?: number;
  maxTotalBytes?: number;
}

interface LocalLimits {
  maxBytes: number;
  maxEntries: number;
  maxTotalBytes: number;
}

/** Whether one account's entries fit this device's practical local budget. */
function fits(entries: AccountListEntries, limits: LocalLimits): boolean {
  return (
    Object.keys(entries).length <= limits.maxEntries && durableBytes(entries) <= limits.maxBytes
  );
}

/**
 * Bytes the whole proposal would occupy as stored, including the envelope wrapper and its
 * version. This is the exact string handed to the device, so the ceiling bounds what is
 * actually written rather than an approximation of it.
 */
function envelopeBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/** Why this proposal cannot be stored, or a `stored` verdict when it can. */
function refusal(value: unknown, state: DurableSyncState, limits: LocalLimits): DurableWriteResult {
  // The backup is bounded like any other stored map: it is the largest single thing here.
  const maps = [
    state.localBackup ?? {},
    ...Object.values(state.pendingByAccount),
    ...Object.values(state.cachedByAccount),
  ];
  if (!maps.every((entries) => fits(entries, limits))) {
    return { status: "rejected", reason: "per-map" };
  }
  if (envelopeBytes(value) > limits.maxTotalBytes) {
    return { status: "rejected", reason: "aggregate" };
  }
  return { status: "stored" };
}

/**
 * Runs `task` after `previous`, always resolving, so one failing write or a throwing
 * callback cannot break the chain that later writes depend on.
 */
async function enqueue(previous: Promise<void>, task: () => Promise<void>): Promise<void> {
  try {
    await previous;
  } catch {
    // The previous step already reported its own outcome.
  }
  try {
    await task();
  } catch {
    // A write that threw has nothing left to report.
  }
}

/** A `PersistStorage` that never destroys stored state to accept or reject a write. */
export function createDurableSyncStorage(
  options: DurableSyncStorageOptions,
): PersistStorage<DurableSyncState> {
  const { backing } = options;
  if (!backing) throw new Error("ACCOUNT_LIST_SYNC_STORAGE_REQUIRED");
  const key = options.key ?? STORAGE_KEY;
  const report = options.onWriteResult;
  const limits: LocalLimits = {
    maxBytes: options.maxBytes ?? ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES,
    maxEntries: options.maxEntries ?? ACCOUNT_LIST_SYNC_LOCAL_MAX_ENTRIES,
    maxTotalBytes: options.maxTotalBytes ?? ACCOUNT_LIST_SYNC_LOCAL_MAX_TOTAL_BYTES,
  };
  // Writes are serialized so the reported outcome always describes the newest state. Two
  // overlapping writes could otherwise finish out of order and let a stale success clear a
  // newer refusal, which is exactly the message the row must not get wrong. Serializing
  // costs nothing here: the caller is a debounced persistence path, not a hot loop.
  let pending: Promise<void> = Promise.resolve();
  // Whether a notification is currently running. Read at INVOCATION, not inside the task:
  // a callback that calls setItem queues work that only runs after the `finally` below has
  // already cleared the flag, so testing it at execution time would let the chain notify
  // again and run away. Deciding at invocation means a callback-origin write is still
  // stored, but never reports, which ends the chain.
  let notifying = false;

  async function attempt(name: string | undefined, value: unknown): Promise<DurableWriteResult> {
    const storageKey = name ?? key;
    const result = envelope.safeParse(value);
    if (!result.success) return { status: "rejected", reason: "invalid" };
    // Per-map first, then the whole envelope. Both are evaluated against the proposal, so a
    // smaller state is always accepted and a device can drain back under either ceiling.
    const verdict = refusal(value, result.data.state, limits);
    if (verdict.status !== "stored") return verdict;
    try {
      await backing.setItem(storageKey, JSON.stringify(value));
    } catch {
      // The device refused the write. Nothing is attached: the cause may describe the
      // filesystem, and this outcome reaches diagnostics through the row.
      return { status: "failed", reason: "backing" };
    }
    return { status: "stored" };
  }

  return {
    async getItem(name) {
      const storageKey = name ?? key;
      const raw = await backing.getItem(storageKey);
      if (raw === null) return null;
      let decoded: unknown;
      try {
        decoded = JSON.parse(raw);
      } catch {
        // Unreadable bytes are not an envelope at all, and there is no last good copy to
        // keep. This is the one case with no recoverable alternative.
        await backing.removeItem(storageKey);
        return null;
      }
      const result = envelope.safeParse(decoded);
      if (!result.success) {
        // The stored envelope cannot be parsed, which includes a stale envelope from an
        // older schema. Salvage the accounts that are individually valid instead of
        // discarding every account's recovery data with it. Never writes, so the original
        // bytes remain for a later run or an operator.
        const salvaged = salvageEnvelope(decoded);
        if (salvaged) return { state: salvaged };
        await backing.removeItem(storageKey);
        return null;
      }
      // Structurally valid: hydrate intact, whatever the current budget or account count.
      // Returned whole, envelope `version` included, so the write that follows hydration
      // reproduces the stored bytes rather than a subtly different envelope.
      return result.data;
    },

    /**
     * Store the proposal exactly, or store nothing at all, and report which happened.
     *
     * A proposal this feature cannot represent, or whose maps or total size exceed the
     * practical local budgets, is refused without touching what is already stored. Replacing
     * the last good envelope with a partial copy would silently discard valid pending edits
     * and caches for accounts that had nothing wrong with them. The refusal is reported so
     * the row can stop claiming the changes were kept.
     */
    setItem(name, value) {
      // Captured synchronously, while a callback-origin invocation still sees the flag.
      const reportThisWrite = !notifying;
      // Chained so writes stay in order. Always resolves, so a throwing callback cannot
      // reject the caller's persistence promise or break the writes that follow.
      pending = enqueue(pending, async () => {
        const outcome = await attempt(name, value);
        // A write is always stored; only the notification is skipped, so a callback-origin
        // write can never be lost.
        if (!reportThisWrite) return;
        notifying = true;
        try {
          report?.(outcome);
        } finally {
          notifying = false;
        }
      });
      return pending;
    },

    async removeItem(name) {
      await backing.removeItem(name ?? key);
    },
  };
}

/**
 * Rebuild an envelope from individually valid accounts when the whole envelope failed to
 * parse. Returns null when nothing at all is recoverable.
 */
function salvageEnvelope(decoded: unknown): DurableSyncState | null {
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return null;
  const raw = (decoded as { state?: unknown }).state;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;
  // Per account, not per map: one broken account must not cost its neighbours their state.
  const collect = (value: unknown) => {
    const collected: Record<string, AccountListEntries> = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return collected;
    for (const [account, entries] of Object.entries(value as Record<string, unknown>)) {
      const parsed = durableEntries.safeParse(entries);
      if (parsed.success) collected[account] = parsed.data;
    }
    return collected;
  };
  const backup = durableEntries.safeParse(source.localBackup ?? null);
  const next: DurableSyncState = {
    enabled: typeof source.enabled === "boolean" ? source.enabled : true,
    pendingByAccount: collect(source.pendingByAccount),
    localBackup: backup.success ? backup.data : null,
    cachedByAccount: collect(source.cachedByAccount),
  };
  const recovered =
    Object.keys(next.pendingByAccount).length +
    Object.keys(next.cachedByAccount).length +
    (next.localBackup ? 1 : 0);
  return recovered > 0 ? next : null;
}

/** Exported so the store's initial state lives with the storage rules it depends on. */
export const durableSyncInitialState = (): DurableSyncState => ({
  enabled: true,
  pendingByAccount: {},
  localBackup: null,
  cachedByAccount: {},
});

export { STORAGE_KEY as ACCOUNT_LIST_SYNC_STORAGE_KEY };
