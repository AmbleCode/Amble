/** View identity only. The host owns all authorization and native run lifecycles. */
export interface EvidenceViewScope {
  computerId: string;
  projectId: string;
  workspaceId: string;
  agentId: string;
  runId: string;
}
export interface EvidenceReadContext {
  scope: EvidenceViewScope;
  active: boolean;
  connected: boolean;
  supported: boolean;
  canRead: boolean;
}
export interface EvidenceReadState<T> {
  status: "idle" | "loading" | "ready" | "unavailable" | "denied" | "failed";
  report: T | null;
  pending: boolean;
  error: string | null;
}
const identity = (scope: EvidenceViewScope) =>
  JSON.stringify([
    scope.computerId,
    scope.projectId,
    scope.workspaceId,
    scope.agentId,
    scope.runId,
  ]);
/** One initial read and explicit refreshes. Hidden panels have no owned polling. */
export function openScopedEvidenceModel<T extends { scope: EvidenceViewScope }>(
  read: (scope: EvidenceViewScope, signal: AbortSignal) => Promise<T>,
) {
  let context: EvidenceReadContext | null = null;
  let state: EvidenceReadState<T> = { status: "idle", report: null, pending: false, error: null };
  let generation = 0,
    controller: AbortController | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: EvidenceReadState<T>) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const cancel = () => {
    generation++;
    controller?.abort();
    controller = null;
  };
  const refresh = async (operation = read) => {
    if (
      !context?.active ||
      !context.connected ||
      !context.supported ||
      !context.canRead ||
      state.pending
    )
      return;
    const scope = { ...context.scope },
      key = identity(scope),
      token = generation;
    const request = new AbortController();
    controller = request;
    const current = () =>
      token === generation &&
      !request.signal.aborted &&
      context?.active &&
      context.canRead &&
      context.connected &&
      context.supported &&
      identity(context.scope) === key;
    publish({ ...state, status: "loading", pending: true, error: null });
    try {
      const report = await operation(scope, request.signal);
      if (!current()) return;
      if (identity(report.scope) !== key) {
        publish({
          status: "failed",
          report: null,
          pending: false,
          error: "The selected run changed. Refresh its evidence.",
        });
        return;
      }
      publish({ status: "ready", report, pending: false, error: null });
    } catch {
      if (current())
        publish({
          status: "failed",
          report: null,
          pending: false,
          error: "Evidence is unavailable. Check access and refresh.",
        });
    } finally {
      if (controller === request) controller = null;
    }
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setContext(next: EvidenceReadContext) {
      const previous = context;
      const changed =
        !previous ||
        identity(previous.scope) !== identity(next.scope) ||
        previous.active !== next.active ||
        previous.connected !== next.connected ||
        previous.supported !== next.supported ||
        previous.canRead !== next.canRead;
      context = { ...next, scope: { ...next.scope } };
      if (!changed) return;
      cancel();
      if (!next.canRead) publish({ status: "denied", report: null, pending: false, error: null });
      else if (!next.connected || !next.supported)
        publish({ status: "unavailable", report: null, pending: false, error: null });
      else if (!next.active) publish({ status: "idle", report: null, pending: false, error: null });
      else {
        publish({ status: "idle", report: null, pending: false, error: null });
        void refresh();
      }
    },
    refresh,
    close() {
      cancel();
      context = null;
      publish({ status: "idle", report: null, pending: false, error: null });
    },
  };
}
