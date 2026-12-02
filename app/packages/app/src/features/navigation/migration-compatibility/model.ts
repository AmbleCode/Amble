import {
  discoverProjectConfiguration,
  type CompatibilityReport,
  type MigrationCompatibilityClient,
} from "./discovery";

export interface CompatibilityInputs {
  client: MigrationCompatibilityClient | null;
  cwd: string;
  scopeKey: string;
  active: boolean;
}
export interface CompatibilityState {
  pending: boolean;
  report: CompatibilityReport | null;
  stale: boolean;
}

/** An explicit scan has no timers, provider startup, credential reads or write operations. */
export function openMigrationCompatibility(inputs: CompatibilityInputs) {
  let current = inputs;
  let disposed = false;
  let generation = 0;
  let state: CompatibilityState = { pending: false, report: null, stale: false };
  const listeners = new Set<() => void>();
  const publish = (next: Partial<CompatibilityState>) => {
    if (disposed) return;
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };
  const canScan = () =>
    !disposed &&
    current.active &&
    current.client !== null &&
    current.cwd.trim().length > 0 &&
    !state.pending;
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    activate() {
      disposed = false;
    },
    close() {
      generation += 1;
      disposed = true;
      state = { ...state, pending: false, stale: state.report !== null };
    },
    applyInputs(next: CompatibilityInputs) {
      const changed = next.scopeKey !== current.scopeKey || next.cwd !== current.cwd;
      const changedClient = next.client !== current.client;
      const interrupted = current.active && !next.active;
      current = next;
      if (changed) {
        generation += 1;
        publish({ report: null, pending: false, stale: false });
      } else if (interrupted || changedClient) {
        generation += 1;
        publish({ pending: false, stale: state.report !== null });
      }
    },
    canScan,
    async scan() {
      if (!canScan()) return;
      const token = ++generation;
      const client = current.client!;
      const cwd = current.cwd;
      const isCurrent = () => !disposed && current.active && token === generation;
      publish({ pending: true, stale: state.report !== null });
      const report = await discoverProjectConfiguration(client, cwd, isCurrent);
      if (!isCurrent() || !report) return;
      publish({ pending: false, report, stale: false });
    },
  };
}
export type MigrationCompatibilityModel = ReturnType<typeof openMigrationCompatibility>;
