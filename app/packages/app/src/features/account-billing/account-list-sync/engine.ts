import {
  AccountListSyncResponseSchema,
  type AccountListEntries,
  type AccountListSyncRequest,
} from "@getpaseo/protocol/account-list-sync";

/**
 * The service refuses a merge that would exceed its budget with this one code. It is a
 * property of the account's accumulated state, not a transient fault, so callers use it
 * to stop retrying instead of backing off. Only the code is inspected; a service error
 * body is never surfaced.
 */
export const ACCOUNT_SYNC_LIMIT = "ACCOUNT_SYNC_LIMIT";
export function isCapacityRefusal(error: unknown): boolean {
  return error instanceof Error && error.message === ACCOUNT_SYNC_LIMIT;
}

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function changedListEntries(
  previous: AccountListEntries,
  next: AccountListEntries,
): AccountListEntries {
  const changes: AccountListEntries = {};
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    const prior = previous[key];
    const value = next[key] ?? clearedEntry(prior);
    if (value && !equal(prior, value)) changes[key] = value;
  }
  return changes;
}

/**
 * The durable absolute entry that stands in for one which has disappeared locally. A
 * closed chat is not deleted: `open:false, hidden:true, pinned:false` is what every other
 * device must apply, and an emptied list is what an ordering must fall back to.
 */
function clearedEntry(entry: AccountListEntries[string] | undefined) {
  if (!entry) return undefined;
  if (entry.kind === "chat") return { ...entry, open: false, hidden: true, pinned: false };
  return { ...entry, keys: [] };
}
/**
 * What the account has a use for. Open and closed chats travel through the connected hosts, so the
 * account only needs a chat while it is pinned, and once more to say it was unpinned. The service
 * merges and never removes an entry, so every other chat sent would fill the account's budget for
 * good. `known` holds the entries the account already has or is already waiting for.
 */
export function accountEntries(
  entries: AccountListEntries,
  ...known: AccountListEntries[]
): AccountListEntries {
  return Object.fromEntries(
    Object.entries(entries).filter(
      ([key, entry]) =>
        entry.kind !== "chat" || entry.pinned || known.some((held) => Object.hasOwn(held, key)),
    ),
  );
}
export interface ListSyncDependencies {
  userId: string;
  current(): boolean;
  read(): AccountListEntries;
  apply(entries: AccountListEntries): void;
  subscribe(listener: () => void): () => void;
  exchange(input: AccountListSyncRequest): Promise<unknown>;
  pending(): AccountListEntries;
  savePending(entries: AccountListEntries): void;
  cached?(): AccountListEntries | undefined;
  saveCache?(entries: AccountListEntries): void;
  status(phase: "syncing" | "synced" | "unavailable" | "capacity"): void;
}
/** One account, one request owner. Absolute per-entry edits are retryable; server arrival wins. */
export function startListSync(deps: ListSyncDependencies) {
  let closed = false;
  let applying = false;
  let inFlight = false;
  let initial = true;
  let retryDelay = 2000;
  let failed = false;
  let capacity = false;
  let baseline = deps.read();
  const seed = accountEntries(baseline);
  let remote: AccountListEntries = deps.cached?.() ?? {};
  let hasRemote = deps.cached?.() !== undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const live = () => !closed && deps.current();
  const apply = (entries: AccountListEntries) => {
    applying = true;
    try {
      deps.apply(entries);
      baseline = deps.read();
    } finally {
      applying = false;
    }
  };
  const schedule = (delay: number) => {
    // After a capacity refusal the account cannot make progress, so no debounce, poll or
    // backoff may arm another exchange. Only retryAfterCapacity reopens it.
    if (!live() || capacity) return;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delay);
  };
  async function flush() {
    if (!live() || inFlight) return;
    inFlight = true;
    let sent = deps.pending();
    // A backlog saved by an earlier version may hold chats the account never had and has no use
    // for. Once the account's own state is known, drop them instead of sending them.
    if (hasRemote) {
      const useful = accountEntries(sent, remote);
      if (Object.keys(useful).length !== Object.keys(sent).length) {
        sent = useful;
        deps.savePending(sent);
      }
    }
    if (initial || Object.keys(sent).length) deps.status("syncing");
    try {
      const result = AccountListSyncResponseSchema.parse(
        await deps.exchange({ userId: deps.userId, changes: sent, ...(initial ? { seed } : {}) }),
      );
      if (!live()) return;
      if (result.userId !== deps.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
      initial = false;
      failed = false;
      retryDelay = 2000;
      const remaining = { ...deps.pending() };
      for (const [key, entry] of Object.entries(sent))
        if (equal(remaining[key], entry)) delete remaining[key];
      deps.savePending(remaining);
      remote = result.entries;
      hasRemote = true;
      deps.saveCache?.(remote);
      apply({ ...remote, ...remaining });
      deps.status(Object.keys(remaining).length ? "syncing" : "synced");
    } catch (error) {
      failed = true;
      // ACCOUNT_SYNC_LIMIT is permanent for this account: its accumulated presentation
      // history cannot shrink by reconnecting, so retrying can only refuse again. Stop,
      // keep every pending edit, and report the real condition. A missing or older
      // service answers with a different error and stays on the retrying "unavailable"
      // path, so it is never reported as capacity.
      if (isCapacityRefusal(error)) {
        capacity = true;
        if (live()) deps.status("capacity");
      } else if (live()) deps.status("unavailable");
    } finally {
      inFlight = false;
      nextDelay();
    }
  }

  /** The next delay, or no timer at all once the account is at capacity. */
  function nextDelay() {
    // Capacity stops the timer entirely: the account cannot make progress by retrying,
    // so no debounce, poll or backoff may arm another exchange.
    if (capacity) return;
    if (failed) {
      retryDelay = Math.min(60000, retryDelay * 2);
      schedule(retryDelay);
      return;
    }
    schedule(Object.keys(deps.pending()).length ? 300 : 10000);
  }
  if (hasRemote) apply({ ...remote, ...deps.pending() });
  const unsubscribe = deps.subscribe(() => {
    if (!live() || applying) return;
    const next = deps.read();
    // A chat that was pinned a moment ago is "known" too, so its unpin is sent.
    const changes = accountEntries(
      changedListEntries(baseline, next),
      accountEntries(baseline),
      remote,
      deps.pending(),
    );
    baseline = next;
    if (Object.keys(changes).length) {
      deps.savePending({ ...deps.pending(), ...changes });
      schedule(300);
    }
  });
  void flush();
  return {
    // A newly connected authorized host can now resolve entries skipped earlier.
    reapply: () => {
      if (live() && hasRemote) apply({ ...remote, ...deps.pending() });
    },
    /**
     * One deliberate exchange after a capacity refusal. The condition is permanent for
     * the account, so this is never automatic: the UI has no recovery action yet and must
     * not imply one. Exposed so a future owner-triggered recovery can reuse the same
     * in-flight and ownership rules instead of building a second exchange path.
     */
    retryAfterCapacity: () => {
      if (!live() || inFlight) return Promise.resolve();
      clearTimeout(timer);
      capacity = false;
      return flush();
    },
    get atCapacity() {
      return capacity;
    },
    close: () => {
      closed = true;
      clearTimeout(timer);
      unsubscribe();
    },
    flush,
  };
}
