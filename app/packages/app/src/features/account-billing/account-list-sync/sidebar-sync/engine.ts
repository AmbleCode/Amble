import {
  compareSidebarSyncEntries,
  SIDEBAR_SYNC_MAX_BYTES,
  SIDEBAR_SYNC_MAX_ENTRIES,
  SidebarSyncEntriesSchema,
  withoutSidebarListEntries,
  type SidebarSyncEntries,
  type SidebarSyncValue,
} from "@getpaseo/protocol/sidebar-sync";
import type { SidebarPreferences } from "./model";

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const entriesEqual = (left: SidebarSyncEntries, right: SidebarSyncEntries | undefined) =>
  right !== undefined &&
  Object.keys(left).length === Object.keys(right).length &&
  Object.entries(left).every(([key, entry]) => equal(entry, right[key]));
export function mergeSidebarEntries(left: SidebarSyncEntries, right: SidebarSyncEntries) {
  const merged = { ...left };
  for (const [key, entry] of Object.entries(right)) {
    const prior = merged[key];
    if (!prior || compareSidebarSyncEntries(entry, prior) > 0) merged[key] = entry;
  }
  return merged;
}

export interface SidebarSyncHost {
  client: {
    readonly isConnected: boolean;
    exchangeSidebarSync(
      changes: SidebarSyncEntries,
      seed?: SidebarSyncEntries,
      lists?: boolean,
    ): Promise<{ entries: SidebarSyncEntries; lists?: boolean }>;
  } | null;
  clientGeneration: number;
  supported: boolean;
  /** The computer is this person's own and keeps pins and order to its owner. */
  lists: boolean;
}
/** A document as one computer may see it: pins and order only when every condition holds. */
function listView(...conditions: Array<boolean | undefined>) {
  const shared = conditions.every((condition) => condition === true);
  return (entries: SidebarSyncEntries) => (shared ? entries : withoutSidebarListEntries(entries));
}
interface Dependencies {
  sourceId: string;
  read(): SidebarPreferences;
  apply(entries: SidebarSyncEntries): void;
  entries(): SidebarSyncEntries;
  save(entries: SidebarSyncEntries): void;
  hosts(): Record<string, SidebarSyncHost>;
  subscribe(listener: () => void): () => void;
  subscribeHosts(listener: () => void): () => void;
  status(phase: "checking" | "syncing" | "synced" | "unavailable"): void;
  onSynchronized?(): void;
  now?(): number;
  /** True for a local change that must stay on this device rather than be stamped. */
  keepLocal?(key: string, before: SidebarSyncValue, after: SidebarSyncValue): boolean;
}

function fits(entries: SidebarSyncEntries): boolean {
  return (
    Object.keys(entries).length <= SIDEBAR_SYNC_MAX_ENTRIES &&
    new TextEncoder().encode(JSON.stringify(entries)).byteLength <= SIDEBAR_SYNC_MAX_BYTES
  );
}

/** One device owner; forwards existing stamps between Hosts without creating echo edits. */
export function startSidebarSync(deps: Dependencies) {
  let closed = false;
  let applying = false;
  let running = false;
  let initial = true;
  let baseline = deps.read();
  let applied: SidebarSyncEntries | undefined;
  const seed: SidebarSyncEntries = Object.fromEntries(
    Object.entries(baseline).map(([key, value]) => [
      key,
      { value, clock: 0, sourceId: deps.sourceId },
    ]),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (delay: number) => {
    if (closed) return;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), delay);
  };
  const current = (id: string, host: SidebarSyncHost) => {
    const next = deps.hosts()[id];
    return (
      !closed &&
      next?.supported &&
      next.client === host.client &&
      next.clientGeneration === host.clientGeneration &&
      next.lists === host.lists &&
      next.client?.isConnected
    );
  };
  function applyEntries(entries: SidebarSyncEntries) {
    if (entriesEqual(entries, applied)) return;
    applying = true;
    try {
      deps.apply(entries);
      baseline = deps.read();
      applied = entries;
    } finally {
      applying = false;
    }
  }
  async function flush() {
    if (closed || running) return;
    running = true;
    let available = false;
    let failed = false;
    let pending = false;
    try {
      for (const [id, session] of Object.entries(deps.hosts())) {
        const host = { ...session };
        if (!host.supported || !host.client?.isConnected) continue;
        available = true;
        if (initial) deps.status("syncing");
        try {
          const outgoing = listView(host.lists);
          const response = await host.client.exchangeSidebarSync(
            outgoing(deps.entries()),
            outgoing(seed),
            host.lists,
          );
          if (!current(id, host)) continue;
          // Pins and order are taken only from a computer they were also offered to.
          const accepted = listView(host.lists, response.lists);
          const remote = accepted(SidebarSyncEntriesSchema.parse(response.entries));
          deps.onSynchronized?.();
          // The current snapshot may contain a gesture made while this request was pending.
          const merged = mergeSidebarEntries(remote, deps.entries());
          if (!entriesEqual(accepted(merged), remote)) pending = true;
          if (!entriesEqual(merged, deps.entries())) deps.save(merged);
          applyEntries(merged);
        } catch {
          if (current(id, host)) failed = true;
        }
      }
      let phase: "checking" | "syncing" | "synced" | "unavailable" = "checking";
      if (available) phase = "synced";
      if (pending) phase = "syncing";
      if (failed) phase = "unavailable";
      if (!closed) {
        deps.status(phase);
        initial = false;
      }
    } finally {
      running = false;
      let delay = pending ? 200 : 2000;
      if (failed) delay = 10000;
      schedule(delay);
    }
  }
  const stopPreferences = deps.subscribe(() => {
    if (closed || applying) return;
    const next = deps.read();
    const entries = { ...deps.entries() };
    let clock = Math.max(
      0,
      deps.now?.() ?? Date.now(),
      ...Object.values(entries).map((entry) => entry.clock),
    );
    let changed = false;
    for (const key of new Set([...Object.keys(baseline), ...Object.keys(next)])) {
      const value = next[key] ?? null;
      const before = baseline[key] ?? null;
      if (!equal(before, value) && !deps.keepLocal?.(key, before, value)) {
        entries[key] = { value, clock: ++clock, sourceId: deps.sourceId };
        changed = true;
      }
    }
    baseline = next;
    if (changed) {
      deps.save(entries);
      deps.status("syncing");
      schedule(200);
    }
  });
  const stopHosts = deps.subscribeHosts(() => schedule(0));
  void flush();
  return {
    flush,
    /**
     * Offers values that predate their entry, at the lowest clock: any real change, from any
     * device, beats them. Keys that already have an entry are left alone, and nothing is added
     * that would push the shared document over the host's budget.
     */
    offer(values: SidebarPreferences) {
      if (closed) return;
      const entries = { ...deps.entries() };
      let changed = false;
      for (const [key, value] of Object.entries(values)) {
        if (Object.hasOwn(entries, key)) continue;
        const candidate = { ...entries, [key]: { value, clock: 0, sourceId: deps.sourceId } };
        if (!fits(candidate)) continue;
        entries[key] = candidate[key];
        changed = true;
      }
      if (!changed) return;
      deps.save(entries);
      applied = undefined;
      applyEntries(entries);
      schedule(0);
    },
    /** Applies the same entries again, for values that were waiting on a host's chat list. */
    reapply() {
      if (closed) return;
      applied = undefined;
      applyEntries(deps.entries());
    },
    close() {
      closed = true;
      clearTimeout(timer);
      stopPreferences();
      stopHosts();
    },
  };
}
