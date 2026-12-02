import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
export type ProviderHistoryClient = Pick<
  DaemonClient,
  "fetchRecentProviderSessions" | "importAgent"
>;
type HistoryPage = Awaited<ReturnType<ProviderHistoryClient["fetchRecentProviderSessions"]>>;
export interface ProviderHistoryState {
  provider: string | null;
  status: "idle" | "discovering" | "adding" | "complete" | "stopped" | "failed";
  added: number;
  failed: number;
  error: "discovery" | "import" | "incomplete" | "unsupported" | null;
}
const initialState: ProviderHistoryState = {
  provider: null,
  status: "idle",
  added: 0,
  failed: 0,
  error: null,
};
function pageError(page: HistoryPage, provider: string): ProviderHistoryState["error"] {
  if (page.providerErrors?.length)
    return page.providerErrors.some((error) =>
      error.message.startsWith("provider_history_unavailable:"),
    )
      ? "unsupported"
      : "discovery";
  if (
    page.entries.some(
      (entry) => entry.providerId !== provider || !entry.cwd || !entry.providerHandleId,
    )
  )
    return "discovery";
  return null;
}
/** One explicit provider choice, one serial queue, no prompt creation or background sync. */
export function createProviderHistoryModel(client: ProviderHistoryClient | null) {
  let state = initialState;
  let disposed = false;
  let generation = 0;
  let running = false;
  let stopRequested = false;
  const listeners = new Set<() => void>();
  const update = (patch: Partial<ProviderHistoryState>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const readPage = async (provider: string, current: () => boolean) => {
    if (!client) return null;
    try {
      return await client.fetchRecentProviderSessions({
        providers: [provider],
        limit: 200,
        preserveArchived: true,
      });
    } catch {
      if (current()) update({ status: "failed", error: "discovery" });
      return null;
    }
  };
  const addOne = async (entry: HistoryPage["entries"][number], current: () => boolean) => {
    if (!client) return;
    update({ status: "adding" });
    try {
      // Original folders, native handles and accounts stay with the host's import owner.
      await client.importAgent({
        providerId: entry.providerId,
        providerHandleId: entry.providerHandleId,
        cwd: entry.cwd,
        preserveArchived: true,
      });
      if (current()) update({ added: state.added + 1 });
    } catch {
      if (current()) update({ failed: state.failed + 1, error: "import" });
    }
  };
  const importPage = async (page: HistoryPage, current: () => boolean, attempted: Set<string>) => {
    let progressed = false;
    for (const entry of page.entries) {
      if (!current() || stopRequested) break;
      if (attempted.has(entry.providerHandleId)) continue;
      attempted.add(entry.providerHandleId);
      progressed = true;
      await addOne(entry, current);
    }
    return progressed;
  };
  const start = async (provider: string) => {
    if (disposed || running || !client || !provider.trim()) return;
    running = true;
    stopRequested = false;
    const run = ++generation;
    const current = () => !disposed && run === generation;
    const canContinue = () => current() && !stopRequested;
    const attempted = new Set<string>();
    update({
      provider,
      status: "discovering",
      added: state.provider === provider ? state.added : 0,
      failed: 0,
      error: null,
    });
    try {
      while (canContinue()) {
        update({ status: "discovering" });
        const page = await readPage(provider, current);
        if (!page || !current()) return;
        if (stopRequested) break;
        const error = pageError(page, provider);
        if (error) {
          update({ status: "failed", error });
          return;
        }
        if (page.entries.length === 0) {
          update({
            status: state.failed ? "failed" : "complete",
            error: state.failed ? "import" : null,
          });
          return;
        }
        const progressed = await importPage(page, current, attempted);
        if (!current()) return;
        if (!progressed) {
          update({ status: "failed", error: state.failed ? "import" : "incomplete" });
          return;
        }
        // Imported handles drop out at the host. Read even after a short page to
        // reach older work and confirm exhaustion; stale repeated pages fail closed.
      }
      if (current()) update({ status: "stopped" });
    } finally {
      if (current()) running = false;
    }
  };
  return {
    activate: () => {
      disposed = false;
    },
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start,
    stop: () => {
      stopRequested = true;
    },
    dispose: () => {
      disposed = true;
      generation++;
      running = false;
      stopRequested = true;
      listeners.clear();
    },
  };
}
