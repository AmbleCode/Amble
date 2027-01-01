import type {
  PoolEntrySummary,
  ProviderPoolInput,
  ProviderPoolResponse,
} from "@getpaseo/protocol/credential-pool";

export type PoolPayload = ProviderPoolResponse["payload"];

export interface PoolSnapshot {
  describesConnections?: boolean;
  replacesAccounts?: boolean;
  entries: PoolEntrySummary[];
  strategies: PoolPayload["strategies"];
  adoptExternalLogins: boolean;
  /** Set by a Mac host whose Claude Code sign-in may be in the Keychain. */
  keychainCopy?: PoolPayload["keychainCopy"];
}

export interface PoolClient {
  providerPool: (input: ProviderPoolInput) => Promise<PoolPayload>;
}

export interface PoolState {
  load: "idle" | "loading" | "ready" | "error";
  loadError: string | null;
  snapshot: PoolSnapshot | null;
  /** A tracked mutation is in flight. Further tracked requests are refused. */
  pending: boolean;
}

export type PoolRunResult =
  | { ok: true; payload: PoolPayload }
  | { ok: false; error: string; busy?: boolean };

export interface PoolController {
  getState: () => PoolState;
  subscribe: (listener: () => void) => () => void;
  load: () => Promise<void>;
  /**
   * Sends one request and adopts the snapshot in its response. A response carrying `diagnostic`
   * still resolves ok; the caller decides how to show it. `track: false` is for polling and
   * skips the single-flight guard.
   */
  run: (input: ProviderPoolInput, options?: { track?: boolean }) => Promise<PoolRunResult>;
  close: () => void;
}

function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Request failed";
}

/**
 * Owns one host's pool snapshot. Created once per mounted host body (the body is keyed by host),
 * and `close()` makes every late response from it inert, so a previous host's answer can never
 * update a newly selected host. Mutations adopt the snapshot in the response; no second `list`.
 */
export function createPoolController(deps: { client: PoolClient }): PoolController {
  let state: PoolState = { load: "idle", loadError: null, snapshot: null, pending: false };
  let closed = false;
  // A reload asked for during a load: the running one may have read the older list.
  let again = false;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<PoolState>): void => {
    if (closed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  const adopt = (payload: PoolPayload): Partial<PoolState> => ({
    snapshot: {
      entries: payload.entries,
      strategies: payload.strategies,
      adoptExternalLogins: payload.adoptExternalLogins,
      keychainCopy: payload.keychainCopy,
      describesConnections: payload.describesConnections,
      replacesAccounts: payload.replacesAccounts,
    },
  });

  const load = async (): Promise<void> => {
    if (closed) return;
    if (state.load === "loading") {
      again = true;
      return;
    }
    set({ load: "loading", loadError: null });
    try {
      const payload = await deps.client.providerPool({ operation: "list" });
      set({ ...adopt(payload), load: "ready", loadError: null });
    } catch (error) {
      set({ load: "error", loadError: messageOf(error) });
    }
    if (!again) return;
    again = false;
    await load();
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load,
    run: async (input, options) => {
      const track = options?.track !== false;
      if (closed) return { ok: false, error: "Closed" };
      if (track && state.pending) return { ok: false, error: "Busy", busy: true };
      if (track) set({ pending: true });
      try {
        const payload = await deps.client.providerPool(input);
        if (closed) return { ok: false, error: "Closed" };
        set({ ...adopt(payload), ...(track ? { pending: false } : {}) });
        return { ok: true, payload };
      } catch (error) {
        if (track) set({ pending: false });
        return { ok: false, error: messageOf(error) };
      }
    },
    close: () => {
      closed = true;
      listeners.clear();
    },
  };
}
