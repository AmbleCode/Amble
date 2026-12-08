import type {
  WorkspaceCleanupHostClient,
  WorkspaceCleanupBridge,
  WorkspaceCleanupRequestOptions,
} from "./contracts.js";

const DEFAULT_TIMEOUT_MS = 120_000;

/**
 * Adapter from the public `DaemonClient` methods to this feature's narrow
 * bridge. It returns null until the shared client owner adds the methods, so a
 * host that advertises cleanup without a matching app build shows an explicit
 * unavailable state instead of throwing.
 */
export function createDaemonWorkspaceCleanupBridge(
  client: WorkspaceCleanupHostClient | null,
): WorkspaceCleanupBridge | null {
  const host = client as Partial<WorkspaceCleanupHostClient> | null;
  if (
    !host ||
    typeof host.scanWorkspaceCleanup !== "function" ||
    typeof host.removeWorkspaceCleanup !== "function"
  ) {
    return null;
  }

  const progressListeners = new Map<
    string,
    NonNullable<WorkspaceCleanupRequestOptions["onProgress"]>
  >();
  let unsubscribe: (() => void) | null = null;

  const ensureProgressSubscription = (): void => {
    if (unsubscribe || typeof host.onWorkspaceCleanupProgress !== "function") return;
    unsubscribe = host.onWorkspaceCleanupProgress((message) => {
      const listener = progressListeners.get(message.payload.requestId);
      listener?.(message.payload);
    });
  };

  const withAbort = <T>(
    requestId: string,
    signal: AbortSignal | undefined,
    run: () => Promise<T>,
  ): Promise<T> => {
    const cancel = () => {
      if (typeof host.cancelWorkspaceCleanup !== "function") return;
      void host.cancelWorkspaceCleanup(requestId).catch(() => undefined);
    };
    if (signal?.aborted) {
      // A pre-aborted request must not dispatch a host effect or a cancel for a
      // request that was never sent.
      const error = new Error("Workspace cleanup request was cancelled");
      error.name = "AbortError";
      return Promise.reject(error);
    }
    signal?.addEventListener("abort", cancel, { once: true });
    return run().finally(() => signal?.removeEventListener("abort", cancel));
  };

  return {
    async scan(input, options) {
      ensureProgressSubscription();
      if (options?.onProgress) progressListeners.set(input.requestId, options.onProgress);
      try {
        return await withAbort(input.requestId, options?.signal, () =>
          host.scanWorkspaceCleanup!(input, { timeoutMs: DEFAULT_TIMEOUT_MS }),
        );
      } finally {
        progressListeners.delete(input.requestId);
      }
    },
    async remove(input, options) {
      ensureProgressSubscription();
      if (options?.onProgress) progressListeners.set(input.requestId, options.onProgress);
      try {
        return await withAbort(input.requestId, options?.signal, () =>
          host.removeWorkspaceCleanup!(input, { timeoutMs: DEFAULT_TIMEOUT_MS }),
        );
      } finally {
        progressListeners.delete(input.requestId);
      }
    },
    ...(typeof host.cancelWorkspaceCleanup === "function"
      ? { cancel: (requestId: string) => host.cancelWorkspaceCleanup!(requestId) }
      : {}),
    dispose() {
      unsubscribe?.();
      unsubscribe = null;
      progressListeners.clear();
    },
  };
}
