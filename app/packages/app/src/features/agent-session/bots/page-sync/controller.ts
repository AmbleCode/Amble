import type { BotsPageRefreshResult } from "../actions";

export interface BotsPageSyncTarget {
  spaceId: string;
  serverId: string;
  hostSpaceId: string;
}
export interface BotsPageSyncState {
  target: BotsPageSyncTarget | null;
  status: "paused" | "offline" | "loading" | "ready" | "error";
  result: BotsPageRefreshResult | null;
  code: string | null;
  refreshedAt: number | null;
}
export interface BotsPageSyncPorts {
  reconcileSpace(spaceId: string, isCurrent: () => boolean): Promise<BotsPageRefreshResult | null>;
  intervalMs?: number;
  now?(): number;
}
const targetKey = (target: BotsPageSyncTarget | null) =>
  target ? JSON.stringify([target.spaceId, target.serverId, target.hostSpaceId]) : "";
/** Read-only host reconciliation; local autosave and explicit reviewed Share keep their owners. */
export function createBotsPageSync(ports: BotsPageSyncPorts) {
  let state: BotsPageSyncState = {
    target: null,
    status: "paused",
    result: null,
    code: null,
    refreshedAt: null,
  };
  let active = false;
  let available = false;
  let disposed = false;
  let epoch = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { epoch: number; promise: Promise<void> } | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<BotsPageSyncState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const canRead = () => !disposed && active && available && !!state.target;
  const clearTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const refresh = (): Promise<void> => {
    clearTimer();
    if (!canRead()) return Promise.resolve();
    if (pending?.epoch === epoch) return pending.promise;
    const ticket = epoch;
    const target = state.target!;
    const current = () =>
      canRead() && epoch === ticket && targetKey(state.target) === targetKey(target);
    publish({ status: "loading", code: null });
    const promise = (async () => {
      try {
        const result = await ports.reconcileSpace(target.spaceId, current);
        if (!current()) return;
        if (
          !result ||
          result.spaceId !== target.spaceId ||
          result.serverId !== target.serverId ||
          result.hostSpaceId !== target.hostSpaceId
        ) {
          publish({ status: "error", code: "DOTS_HOST_SCOPE_CHANGED" });
          return;
        }
        publish({ status: "ready", result, code: null, refreshedAt: (ports.now ?? Date.now)() });
      } catch (error) {
        if (!current()) return;
        const code =
          error instanceof Error && /^(?:DOTS|SONG_PAGES)_[A-Z_]+$/.test(error.message)
            ? error.message
            : "DOTS_HOST_REFRESH_FAILED";
        publish({ status: "error", code });
      } finally {
        if (pending?.epoch === ticket) pending = null;
        if (current())
          timer = setTimeout(
            () => {
              void refresh();
            },
            Math.max(1000, ports.intervalMs ?? 5000),
          );
      }
    })();
    pending = { epoch: ticket, promise };
    return promise;
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => state,
    refresh,
    update(target: BotsPageSyncTarget | null, visible: boolean, connected: boolean) {
      if (disposed) return;
      const changed = targetKey(target) !== targetKey(state.target);
      if (!changed && active === visible && available === connected) return;
      epoch++;
      clearTimer();
      active = visible;
      available = connected;
      let status: BotsPageSyncState["status"] = "paused";
      if (visible && target) status = connected ? "loading" : "offline";
      publish({
        target,
        status,
        ...(changed ? { result: null, refreshedAt: null, code: null } : {}),
      });
      if (canRead()) void refresh();
    },
    dispose() {
      disposed = true;
      epoch++;
      clearTimer();
      pending = null;
      listeners.clear();
    },
  };
}
