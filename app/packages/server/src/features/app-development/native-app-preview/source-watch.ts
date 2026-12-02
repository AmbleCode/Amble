import {
  classifyNativePreviewChange,
  nativeChangePriority,
  type NativeChangeBatch,
  type NativeChangeSelection,
  type NativeSourceChange,
  type NativeChangeAction,
} from "./change-classification.js";

const DEFAULT_DEBOUNCE_MS = 250;
const MAX_DEBOUNCE_MS = 2_000;
export type NativeSourceWatchErrorCode = "NATIVE_WATCH_INVALID" | "NATIVE_WATCH_CANCELED";

export class NativeSourceWatchError extends Error {
  constructor(readonly code: NativeSourceWatchErrorCode) {
    super(code);
    this.name = "NativeSourceWatchError";
  }
}

export interface NativeSourceWatchDependencies extends NativeChangeSelection {
  subscribe(listener: (change: string | NativeSourceChange) => void): () => void | Promise<void>;
  authorize(): boolean;
  leaseSignal: AbortSignal;
  rebuild(signal: AbortSignal, batch?: NativeChangeBatch): Promise<void>;
  beforeRebuild?(signal: AbortSignal): Promise<void>;
  debounceMs?: number;
  classifyChange?(change: NativeSourceChange): NativeChangeAction | undefined;
}

function authorized(deps: NativeSourceWatchDependencies, disposed: boolean): boolean {
  if (disposed || deps.leaseSignal.aborted) return false;
  try {
    return deps.authorize();
  } catch {
    return false;
  }
}

export function createNativeSourceWatch(deps: NativeSourceWatchDependencies): {
  dispose(): Promise<void>;
} {
  const debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  if (!Number.isSafeInteger(debounceMs) || debounceMs < 100 || debounceMs > MAX_DEBOUNCE_MS)
    throw new NativeSourceWatchError("NATIVE_WATCH_INVALID");
  const authorize = deps.authorize.bind(deps);
  const subscribe = deps.subscribe.bind(deps);
  const rebuild = deps.rebuild.bind(deps);
  const leaseSignal = deps.leaseSignal;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let action: NativeChangeBatch["action"] | undefined;
  let truncated = false;
  const changes = new Map<string, NativeSourceChange>();
  let running: Promise<void> | undefined;
  let controller: AbortController | undefined;
  let unsubscribe: (() => void | Promise<void>) | undefined;
  let cleanup: Promise<void> | undefined;
  const closeSubscription = (): Promise<void> => {
    if (!unsubscribe) return Promise.resolve();
    if (!cleanup)
      cleanup = Promise.resolve()
        .then(unsubscribe)
        .then(() => {
          unsubscribe = undefined;
          return undefined;
        })
        .finally(() => {
          cleanup = undefined;
        });
    return cleanup;
  };
  const stop = () => {
    disposed = true;
    leaseSignal.removeEventListener("abort", revoke);
    if (timer) clearTimeout(timer);
    timer = undefined;
    controller?.abort();
    void closeSubscription().catch(() => {});
  };
  const authority = { leaseSignal, authorize, subscribe, rebuild };
  const isAllowed = () => {
    const allowed = authorized(authority, disposed);
    if (!allowed) stop();
    return allowed;
  };
  const schedule = (input: string | NativeSourceChange) => {
    if (!isAllowed()) {
      stop();
      return;
    }
    const change: NativeSourceChange =
      typeof input === "string" ? { path: input, type: "update" } : input;
    const next = deps.classifyChange?.(change) ?? classifyNativePreviewChange(change, deps);
    if (next === "none" || next === "refresh") return;
    if (!action || nativeChangePriority(next) > nativeChangePriority(action)) action = next;
    if (changes.size < 256 || changes.has(change.path)) changes.set(change.path, change);
    else truncated = true;
    dirty = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void drain();
    }, debounceMs);
    timer.unref?.();
  };
  const drain = async (): Promise<void> => {
    if (running || !dirty || !isAllowed()) return;
    controller = new AbortController();
    const signal = controller.signal;
    let admitted = false;
    const work = Promise.resolve()
      .then(async () => {
        await deps.beforeRebuild?.(signal);
        if (!isAllowed() || signal.aborted) return;
        if (!action) return;
        const batch: NativeChangeBatch = { action, changes: [...changes.values()], truncated };
        admitted = true;
        dirty = false;
        action = undefined;
        truncated = false;
        changes.clear();
        if (timer) clearTimeout(timer);
        timer = undefined;
        return rebuild(signal, batch);
      })
      .catch(() => {
        if (!admitted) {
          dirty = false;
          action = undefined;
          changes.clear();
        }
      })
      .finally(() => {
        if (running === work) running = undefined;
        controller = undefined;
        if (dirty && isAllowed() && !timer) void drain();
      });
    running = work;
    await work;
  };
  const revoke = () => {
    stop();
  };
  if (!leaseSignal.aborted && isAllowed()) {
    unsubscribe = subscribe(schedule);
    if (disposed || leaseSignal.aborted) stop();
    else leaseSignal.addEventListener("abort", revoke, { once: true });
  } else stop();
  return {
    async dispose() {
      if (!disposed) {
        leaseSignal.removeEventListener("abort", revoke);
        stop();
      }
      await running?.catch(() => undefined);
      await closeSubscription();
    },
  };
}
