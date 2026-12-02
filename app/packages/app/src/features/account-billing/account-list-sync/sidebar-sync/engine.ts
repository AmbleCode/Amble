import {
  compareSidebarSyncEntries,
  SidebarSyncEntriesSchema,
  type SidebarSyncEntries,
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
    ): Promise<{ entries: SidebarSyncEntries }>;
  } | null;
  clientGeneration: number;
  supported: boolean;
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
          const response = await host.client.exchangeSidebarSync(deps.entries(), seed);
          if (!current(id, host)) continue;
          const remote = SidebarSyncEntriesSchema.parse(response.entries);
          deps.onSynchronized?.();
          // The current snapshot may contain a gesture made while this request was pending.
          const merged = mergeSidebarEntries(remote, deps.entries());
          if (!entriesEqual(merged, remote)) pending = true;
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
      if (!equal(baseline[key] ?? null, value)) {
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
    close() {
      closed = true;
      clearTimeout(timer);
      stopPreferences();
      stopHosts();
    },
  };
}
