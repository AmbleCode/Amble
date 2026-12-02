import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  RemoteModelFailureSchema,
  type RemoteModelRef,
  type RemoteModelResult,
  type RemoteModelFailureDetails,
} from "@getpaseo/protocol/remote-models";
import { countRemoteModelEvent } from "./debug-counters";

interface BridgeOptions {
  serverId: string;
  client: DaemonClient;
  supported(serverId: string): boolean;
  canHostRoutes(serverId: string): boolean;
  getClient(serverId: string): DaemonClient | null;
  subscribe(listener: () => void): () => void;
  onSourceFailure?(
    sourceServerId: string,
    code: Extract<RemoteModelResult, { error: string }>["error"] | null,
    failure?: RemoteModelFailureDetails,
  ): void;
}

const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 30_000;

/** The app only forwards bounded inference payloads over existing admitted connections. */
export function mountRemoteModelBridge(options: BridgeOptions): () => void {
  const { client } = options;
  let disposed = false;
  let generation = 0;
  let loaded = false;
  let loading = false;
  let selections: RemoteModelRef[] = [];
  const routes = new Map<string, { source: DaemonClient; key: string; dispose(): void }>();

  // The bridge reconciles on every host-runtime and session-store change. A failure
  // that drops a route or a load must not be retried at that rate: each retry is a
  // request to a host plus a JSON comparison of every selected model.
  const retries = new Map<string, { failures: number; notBefore: number }>();
  const retryTimers = new Set<ReturnType<typeof setTimeout>>();
  const LOAD_KEY = "::selections-load";
  const retryBlocked = (key: string) => (retries.get(key)?.notBefore ?? 0) > Date.now();
  const retryFailed = (key: string) => {
    countRemoteModelEvent("bridge.retryFailed");
    const failures = (retries.get(key)?.failures ?? 0) + 1;
    const delay = Math.min(RETRY_BASE_MS * 2 ** (failures - 1), RETRY_MAX_MS);
    retries.set(key, { failures, notBefore: Date.now() + delay });
    if (disposed) return;
    const timer = setTimeout(() => {
      retryTimers.delete(timer);
      reconcile();
    }, delay);
    retryTimers.add(timer);
  };
  const retrySucceeded = (key: string) => {
    retries.delete(key);
  };

  const clear = () => {
    for (const route of routes.values()) route.dispose();
    routes.clear();
  };

  function connect(
    sourceServerId: string,
    source: DaemonClient,
    refs: RemoteModelRef[],
    key: string,
  ) {
    const lifetime = new AbortController();
    const pending = new Map<string, () => void>();
    let admissionEpoch = 0;
    let admittedKey: string | undefined;
    let unsubscribe = () => {};
    let disconnect = () => {};
    let unmountSourceChanges = () => {};
    const dispose = () => {
      lifetime.abort();
      unsubscribe();
      disconnect();
      unmountSourceChanges();
      for (const cancel of pending.values()) cancel();
      pending.clear();
      if (routes.get(sourceServerId)?.dispose === dispose) routes.delete(sourceServerId);
    };
    routes.set(sourceServerId, { source, key, dispose });
    const reply = (
      subscriptionId: string,
      requestId: string,
      result: RemoteModelResult,
      failure?: RemoteModelFailureDetails,
    ) => {
      if (lifetime.signal.aborted) return;
      try {
        client.remoteModels.reply({
          subscriptionId,
          requestId,
          result,
          ...(failure && "error" in result ? { failure } : {}),
        });
      } catch {
        lifetime.abort();
      }
    };
    const start = (admittedRefs: RemoteModelRef[]) => {
      const registration = client.remoteModels.register(
        {
          sourceServerId,
          models: admittedRefs.map(({ provider, model }) => ({ provider, model })),
        },
        { signal: lifetime.signal },
      );
      unsubscribe = registration.subscribe({
        snapshot: () => {},
        update: (message) => {
          if (message.type === "remote.models.cancel") {
            pending.get(message.payload.completionId)?.();
            return;
          }
          if (message.type !== "remote.models.execute" || lifetime.signal.aborted) return;
          const { completionId, subscriptionId, model, input } = message.payload;
          if (
            model.sourceServerId !== sourceServerId ||
            !admittedRefs.some(
              (ref) => ref.provider === model.provider && ref.model === model.model,
            )
          ) {
            reply(subscriptionId, completionId, { error: "REMOTE_MODEL_DENIED" });
            return;
          }
          if (pending.has(completionId) || pending.size >= 8) {
            reply(subscriptionId, completionId, { error: "REMOTE_MODEL_BUSY" });
            return;
          }
          const job = new AbortController();
          const observation = source.remoteModels.complete(
            { provider: model.provider, model: model.model, input },
            { signal: job.signal },
          );
          let settled = false;
          let unsubscribeJob = () => {};
          const finish = (result?: RemoteModelResult, failure?: RemoteModelFailureDetails) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            pending.delete(completionId);
            unsubscribeJob();
            job.abort();
            if (result) {
              if ("error" in result && failure)
                options.onSourceFailure?.(sourceServerId, result.error, failure);
              else
                options.onSourceFailure?.(sourceServerId, "error" in result ? result.error : null);
              reply(subscriptionId, completionId, result, failure);
            }
          };
          const timer = setTimeout(() => finish({ error: "REMOTE_MODEL_TIMEOUT" }), 180_000);
          pending.set(completionId, () => finish());
          unsubscribeJob = observation.subscribe({
            snapshot: () => {},
            update: (update) => {
              if (update.type === "remote.models.completed")
                finish(update.payload.result, update.payload.failure);
            },
            error: (error) => {
              const parsed = RemoteModelFailureSchema.safeParse(
                (error as { code?: unknown })?.code,
              );
              finish({ error: parsed.success ? parsed.data : "REMOTE_MODEL_FAILED" });
            },
          });
          void observation.ready.catch((error: unknown) => {
            const parsed = RemoteModelFailureSchema.safeParse((error as { code?: unknown })?.code);
            finish({ error: parsed.success ? parsed.data : "REMOTE_MODEL_FAILED" });
          });
        },
      });
      void registration.ready.then(
        () => retrySucceeded(sourceServerId),
        () => {
          retryFailed(sourceServerId);
          dispose();
        },
      );
    };
    disconnect = source.subscribeConnectionStatus((state) => {
      if (state.status !== "connected") dispose();
    });
    unmountSourceChanges = source.on("status", (message) => {
      // A config change only matters when it changes what this source admits. Re-reading the
      // admission and diffing it keeps an unchanged route (and its in-flight work) alive;
      // hosts that predate the server_info broadcast announce config changes alone.
      if (
        message.payload.status === "daemon_config_changed" ||
        message.payload.status === "server_info"
      ) {
        refreshAdmission();
      }
    });
    let admissionRunning = false;
    let admissionAgain = false;
    // One admission read in flight per route; announcements that arrive meanwhile share a
    // single trailing read instead of each sending a request over a slow relay.
    function refreshAdmission() {
      countRemoteModelEvent("bridge.refreshAdmission");
      if (admissionRunning) {
        admissionAgain = true;
        return;
      }
      admissionRunning = true;
      const epoch = ++admissionEpoch;
      void source.remoteModels
        .getSelections()
        .then((state) => {
          if (
            epoch !== admissionEpoch ||
            lifetime.signal.aborted ||
            disposed ||
            !canUseExecutionHost() ||
            routes.get(sourceServerId)?.dispose !== dispose ||
            source !== options.getClient(sourceServerId) ||
            source.getConnectionState().status !== "connected"
          )
            return undefined;
          const permitted = new Set(state.sourceProviders);
          const admitted = refs.filter((ref) => permitted.has(ref.provider));
          const nextKey = JSON.stringify(admitted);
          if (admittedKey !== undefined) {
            if (admittedKey === nextKey) return undefined;
            dispose();
            reconcile();
            return undefined;
          }
          admittedKey = nextKey;
          if (admitted.length) start(admitted);
          return undefined;
        })
        .catch(() => {
          if (epoch !== admissionEpoch) return;
          retryFailed(sourceServerId);
          dispose();
        })
        .finally(() => {
          admissionRunning = false;
          if (!admissionAgain) return;
          admissionAgain = false;
          if (!lifetime.signal.aborted) refreshAdmission();
        });
    }
    refreshAdmission();
  }

  let reloadAgain = false;
  function loadSelections(afterInFlight = false) {
    countRemoteModelEvent("bridge.loadSelections");
    if (loading) {
      // Only a config change asks for a second read; store churn must not.
      if (afterInFlight) reloadAgain = true;
      return;
    }
    if (retryBlocked(LOAD_KEY)) {
      // The retry timer reconciles; a loaded bridge would not re-read, so ask it to.
      if (afterInFlight) loaded = false;
      return;
    }
    loading = true;
    const epoch = generation;
    void client.remoteModels
      .getSelections()
      .then((result) => {
        if (disposed || epoch !== generation) return undefined;
        selections = result.selections;
        loaded = true;
        loading = false;
        retrySucceeded(LOAD_KEY);
        reconcile();
        if (reloadAgain) {
          reloadAgain = false;
          loadSelections();
        }
        return undefined;
      })
      .catch(() => {
        if (epoch !== generation) return;
        loading = false;
        reloadAgain = false;
        // Stale selections must not outlive a failed re-read: the retry reconciles and,
        // with loaded cleared, reads them again. Live routes stay until then.
        loaded = false;
        retryFailed(LOAD_KEY);
      });
  }

  function canUseExecutionHost() {
    return (
      client.getConnectionState().status === "connected" &&
      options.supported(options.serverId) &&
      options.canHostRoutes(options.serverId)
    );
  }

  function reconcile() {
    countRemoteModelEvent("bridge.reconcile");
    if (disposed) return;
    if (!canUseExecutionHost()) {
      generation++;
      loaded = false;
      loading = false;
      clear();
      return;
    }
    if (!loaded) {
      loadSelections();
      return;
    }
    const grouped = new Map<string, RemoteModelRef[]>();
    for (const ref of selections) {
      if (ref.sourceServerId === options.serverId) continue;
      grouped.set(ref.sourceServerId, [...(grouped.get(ref.sourceServerId) ?? []), ref]);
    }
    for (const [id, route] of routes) {
      const source = options.getClient(id);
      if (
        !grouped.has(id) ||
        !options.supported(id) ||
        source !== route.source ||
        source?.getConnectionState().status !== "connected" ||
        JSON.stringify(grouped.get(id)) !== route.key
      )
        route.dispose();
    }
    for (const [id, refs] of grouped) {
      const source = options.getClient(id);
      if (
        routes.has(id) ||
        retryBlocked(id) ||
        !source ||
        !options.supported(id) ||
        source.getConnectionState().status !== "connected"
      )
        continue;
      connect(id, source, refs, JSON.stringify(refs));
    }
  }
  const unmountStatus = client.subscribeConnectionStatus(() => reconcile());
  const unmountChanges = client.on("status", (message) => {
    if (message.payload.status !== "daemon_config_changed") return;
    // Re-read the saved selections and let reconcile() replace only the routes whose
    // models changed. Clearing every route here re-registered unchanged lending on each
    // toggle and cancelled the work it had in flight.
    if (!canUseExecutionHost()) {
      reconcile();
      return;
    }
    loadSelections(true);
  });
  const unmountSources = options.subscribe(reconcile);
  reconcile();
  return () => {
    disposed = true;
    for (const timer of retryTimers) clearTimeout(timer);
    retryTimers.clear();
    retries.clear();
    generation++;
    unmountStatus();
    unmountChanges();
    unmountSources();
    clear();
  };
}
