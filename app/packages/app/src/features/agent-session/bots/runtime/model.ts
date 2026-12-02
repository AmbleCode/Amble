import type { SongRuntimeRequest, SongRuntimeResult } from "@getpaseo/protocol/song-runtime";

export interface BotsRuntimeHost {
  hostId: string;
  name: string;
  online: boolean;
  supported: boolean;
}
export interface BotsRuntimeHostState extends BotsRuntimeHost {
  status: "unknown" | "loading" | "confirmed" | "pending" | "unsupported" | "failed";
  result: SongRuntimeResult | null;
  error: string | null;
  /** Step that produced `error`; "enroll" aborted before set_paused was sent. */
  failure: "enroll" | "request" | null;
}
interface PendingChange {
  hostId: string;
  paused: boolean;
  requestId: string;
  expectedRevision: number | null;
}
interface SavedIntent {
  version: 1;
  desiredPaused: boolean | null;
  pending: PendingChange[];
}
export interface BotsRuntimeModelPorts {
  request(hostId: string, request: SongRuntimeRequest): Promise<SongRuntimeResult>;
  storage: { load(): unknown | Promise<unknown>; save(value: SavedIntent): void | Promise<void> };
  newId(): string;
}
export interface BotsRuntimeSnapshot {
  desiredPaused: boolean | null;
  hosts: BotsRuntimeHostState[];
  busy: boolean;
  storageError: boolean;
  ready: boolean;
}

function readIntent(raw: unknown): SavedIntent {
  if (raw === null || raw === undefined) return { version: 1, desiredPaused: null, pending: [] };
  if (typeof raw !== "object") throw new Error("SONG_RUNTIME_UNAVAILABLE");
  const value = raw as Partial<SavedIntent>;
  if (
    value.version !== 1 ||
    (value.desiredPaused !== null && typeof value.desiredPaused !== "boolean") ||
    !Array.isArray(value.pending) ||
    value.pending.length > 64 ||
    value.pending.some(
      (entry) =>
        !entry ||
        typeof entry.hostId !== "string" ||
        !entry.hostId ||
        entry.hostId.length > 160 ||
        typeof entry.paused !== "boolean" ||
        typeof entry.requestId !== "string" ||
        !/^[A-Za-z0-9_.:-]{1,160}$/.test(entry.requestId) ||
        (entry.expectedRevision !== null &&
          (!Number.isSafeInteger(entry.expectedRevision) || entry.expectedRevision < 0)),
    )
  )
    throw new Error("SONG_RUNTIME_UNAVAILABLE");
  if (new Set(value.pending.map((entry) => entry.hostId)).size !== value.pending.length)
    throw new Error("SONG_RUNTIME_UNAVAILABLE");
  return structuredClone(value as SavedIntent);
}

/**
 * Raised by an adapter when a pre-request step (re-enrolling linked Chords
 * conversations) aborts before `set_paused` is sent. The code is the reason the
 * change never reached the computer, not a generic pause failure.
 */
export class BotsRuntimePreflightError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "SongRuntimePreflightError";
  }
}

export interface BotsRuntimeFailure {
  hostId: string;
  code: string;
  failure: "enroll" | "request";
}

const domainCode = /^SONG_(?:RUNTIME|CAPABILITY)_[A-Z0-9_]+$/;

function runtimeError(error: unknown): string {
  let code = "";
  if (error instanceof BotsRuntimePreflightError) code = error.code;
  else if (error instanceof Error) code = error.message;
  return domainCode.test(code) ? code : "SONG_RUNTIME_UNAVAILABLE";
}

/** Uncertain outcomes stay retryable; a definite rejection must not look pending. */
const retryable = (code: string) =>
  code === "SONG_RUNTIME_UNAVAILABLE" || code === "SONG_RUNTIME_CANCELLED";

/** Aggregates host acknowledgements without turning an offline computer green. */
export function createBotsRuntimeModel(ports: BotsRuntimeModelPorts) {
  let saved: SavedIntent = { version: 1, desiredPaused: null, pending: [] };
  let storageError = false;
  let ready = false;
  let loading: Promise<void> | null = null;
  let hosts: BotsRuntimeHostState[] = [];
  let disposed = false;
  let busy = false;
  let generation = 0;
  const listeners = new Set<() => void>();
  let snapshot: BotsRuntimeSnapshot = {
    desiredPaused: saved.desiredPaused,
    hosts,
    busy,
    storageError,
    ready,
  };
  const publish = () => {
    snapshot = {
      desiredPaused: saved.desiredPaused,
      hosts: hosts.map((host) => ({ ...host })),
      busy,
      storageError,
      ready,
    };
    for (const listener of listeners) listener();
  };
  const persist = async () => {
    try {
      await ports.storage.save(structuredClone(saved));
      storageError = false;
    } catch {
      storageError = true;
    }
  };
  const retainPendingHosts = () => {
    for (const entry of saved.pending)
      if (!hosts.some((host) => host.hostId === entry.hostId))
        hosts.push({
          hostId: entry.hostId,
          name: entry.hostId,
          online: false,
          supported: true,
          status: "pending",
          result: null,
          error: "SONG_RUNTIME_OFFLINE",
          failure: null,
        });
  };
  const load = () => {
    if (ready) return Promise.resolve();
    if (loading) return loading;
    loading = (async () => {
      try {
        saved = readIntent(await ports.storage.load());
        ready = true;
        storageError = false;
        retainPendingHosts();
      } catch {
        storageError = true;
      } finally {
        loading = null;
        publish();
      }
    })();
    return loading;
  };
  const update = (hostId: string, patch: Partial<BotsRuntimeHostState>) => {
    hosts = hosts.map((host) => (host.hostId === hostId ? { ...host, ...patch } : host));
    publish();
  };
  const current = (token: number, hostId: string) =>
    !disposed && token === generation && hosts.some((host) => host.hostId === hostId);
  const failHost = async (
    host: BotsRuntimeHostState,
    pending: PendingChange | undefined,
    error: unknown,
    token: number,
  ): Promise<BotsRuntimeFailure | null> => {
    if (!current(token, host.hostId)) return null;
    const code = runtimeError(error);
    const failure = error instanceof BotsRuntimePreflightError ? "enroll" : "request";
    const retry = !!pending && retryable(code);
    if (pending && !retry) {
      // A definite rejection is not a retryable intent. Keep the confirmed state
      // visible instead of leaving the control "pending" forever.
      saved.pending = saved.pending.filter((row) => row !== pending);
      await persist();
      if (!current(token, host.hostId)) return null;
    }
    update(host.hostId, { status: retry ? "pending" : "failed", error: code, failure });
    return { hostId: host.hostId, code, failure };
  };
  const syncHost = async (
    host: BotsRuntimeHostState,
    token: number,
  ): Promise<BotsRuntimeFailure | null> => {
    const pending = saved.pending.find((row) => row.hostId === host.hostId);
    if (!host.supported) {
      update(host.hostId, {
        status: "unsupported",
        error: "SONG_RUNTIME_UNSUPPORTED",
        failure: null,
      });
      return null;
    }
    if (!host.online) {
      update(host.hostId, {
        status: pending ? "pending" : "unknown",
        error: "SONG_RUNTIME_OFFLINE",
        failure: null,
      });
      return null;
    }
    update(host.hostId, { status: "loading", error: null, failure: null });
    try {
      let result = await ports.request(host.hostId, { action: "status" });
      if (!current(token, host.hostId)) return null;
      if (pending && !(result.paused === pending.paused && result.durability === "confirmed")) {
        if (pending.expectedRevision === null) {
          pending.expectedRevision = result.revision;
          await persist();
          if (storageError) throw new Error("SONG_RUNTIME_UNAVAILABLE");
        }
        result = await ports.request(host.hostId, {
          action: "set_paused",
          paused: pending.paused,
          requestId: pending.requestId,
          expectedRevision: pending.expectedRevision,
        });
        if (!current(token, host.hostId)) return null;
      }
      const confirmed =
        !pending || (result.paused === pending.paused && result.durability === "confirmed");
      if (confirmed && pending) {
        saved.pending = saved.pending.filter((row) => row !== pending);
        await persist();
      }
      update(host.hostId, {
        result,
        status: confirmed ? "confirmed" : "pending",
        error: null,
        failure: null,
      });
      return null;
    } catch (error) {
      return failHost(host, pending, error, token);
    }
  };
  const dispatch = async (token: number) => {
    const results = await Promise.all(hosts.map((host) => syncHost(host, token)));
    return results.filter((row): row is BotsRuntimeFailure => row !== null);
  };
  const refresh = async (): Promise<BotsRuntimeFailure[]> => {
    if (disposed || busy) return [];
    await load();
    if (disposed || busy || !ready) return [];
    busy = true;
    const token = generation;
    publish();
    try {
      return await dispatch(token);
    } finally {
      if (!disposed && token === generation) {
        busy = false;
        publish();
      }
    }
  };
  return {
    getSnapshot: () => snapshot,
    load,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setHosts(next: BotsRuntimeHost[]) {
      if (disposed) return;
      if (next.length > 64 || new Set(next.map((host) => host.hostId)).size !== next.length)
        throw new Error("SONG_RUNTIME_LIMIT");
      generation++;
      busy = false;
      hosts = next.map((host) => {
        const old = hosts.find((row) => row.hostId === host.hostId);
        return {
          ...host,
          result: old?.result ?? null,
          error: null,
          failure: null,
          status: saved.pending.some((row) => row.hostId === host.hostId) ? "pending" : "unknown",
        };
      });
      retainPendingHosts();
      publish();
    },
    refresh,
    async setPaused(paused: boolean) {
      if (disposed || busy) return;
      await load();
      if (storageError || !ready) throw new Error("SONG_RUNTIME_UNAVAILABLE");
      // A change already in flight owns the shared intent; a second click is not a
      // new request and must not duplicate it.
      if (disposed || busy) return;
      busy = true;
      const token = generation;
      publish();
      let failures: BotsRuntimeFailure[] = [];
      try {
        saved.desiredPaused = paused;
        saved.pending = hosts.map((host) => ({
          hostId: host.hostId,
          paused,
          requestId: ports.newId(),
          expectedRevision: null,
        }));
        await persist();
        if (storageError) throw new Error("SONG_RUNTIME_UNAVAILABLE");
        failures = await dispatch(token);
      } finally {
        if (!disposed && token === generation) {
          busy = false;
          publish();
        }
      }
      // Do not report success when a host rejected the change. The loaded result
      // still describes what persisted; the control announces the failure.
      const first = failures[0];
      if (first)
        throw first.failure === "enroll"
          ? new BotsRuntimePreflightError(first.code)
          : new Error(first.code);
    },
    dispose() {
      disposed = true;
      generation++;
      listeners.clear();
    },
  };
}
export type BotsRuntimeModel = ReturnType<typeof createBotsRuntimeModel>;
