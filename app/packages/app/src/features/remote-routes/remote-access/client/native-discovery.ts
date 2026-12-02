import { requireOptionalNativeModule } from "expo";

interface NativeDiscoveryModule {
  discoverHosts?: () => Promise<unknown>;
  addListener?: (event: string, listener: (payload: unknown) => void) => { remove(): void };
}

const nativeDiscovery = requireOptionalNativeModule<NativeDiscoveryModule>("AmbleClientPreview");

const DISCOVERY_TTL_MS = 30_000;
const MAX_HOSTS = 32;

export type NativeDiscoveryState = "cached" | "shared" | "new" | "forced" | "expired";
function observeState(
  observer: ((state: NativeDiscoveryState) => void) | undefined,
  state: NativeDiscoveryState,
) {
  try {
    observer?.(state);
  } catch {
    // Measurement cannot affect discovery or its cache.
  }
}

let cached: unknown;
let expires = 0;
let cachedAt = 0;
let pending: Promise<unknown> | undefined;
let generation = 0;
interface DiscoveryUpdates {
  latest?: unknown;
  listeners: Set<(hosts: unknown) => void>;
  cleanups: Set<() => void>;
}
let pendingUpdates: DiscoveryUpdates | undefined;

function publishHosts(updates: DiscoveryUpdates, hosts: unknown): void {
  updates.latest = Array.isArray(hosts) ? hosts.slice(0, MAX_HOSTS) : hosts;
  for (const listener of updates.listeners) {
    try {
      listener(updates.latest);
    } catch {
      /* One subscriber cannot interrupt a shared scan. */
    }
  }
}

function observeHosts(
  updates: DiscoveryUpdates | undefined,
  onUpdate: ((hosts: unknown) => void) | undefined,
  signal: AbortSignal | undefined,
): void {
  if (!updates || !onUpdate || signal?.aborted) return;
  const listener = (hosts: unknown) => onUpdate(hosts);
  const unsubscribe = () => {
    updates.listeners.delete(listener);
    updates.cleanups.delete(unsubscribe);
    signal?.removeEventListener("abort", unsubscribe);
  };
  updates.listeners.add(listener);
  updates.cleanups.add(unsubscribe);
  signal?.addEventListener("abort", unsubscribe, { once: true });
  if (updates.latest !== undefined) {
    try {
      listener(updates.latest);
    } catch {
      /* Match shared-update isolation on replay. */
    }
  }
}

async function scan(updates: DiscoveryUpdates, operation: number): Promise<unknown> {
  if (!nativeDiscovery?.discoverHosts) throw new Error("NET_DISCOVERY_BLOCKED");
  let subscription: { remove(): void } | undefined;
  try {
    // Older native binaries still supply their complete result through the promise.
    subscription = nativeDiscovery.addListener?.("onDiscoveryUpdate", (payload) => {
      if (operation !== generation) return;
      const hosts =
        payload && typeof payload === "object" && "hosts" in payload
          ? (payload as { hosts: unknown }).hosts
          : payload;
      publishHosts(updates, hosts);
    });
  } catch {
    // Streaming is optional; final discovery and saved-route fallback remain usable.
  }
  try {
    const hosts = await nativeDiscovery.discoverHosts();
    return Array.isArray(hosts) ? hosts.slice(0, MAX_HOSTS) : hosts;
  } finally {
    try {
      subscription?.remove();
    } catch {
      /* Optional event cleanup cannot discard the scan result. */
    }
  }
}

/**
 * One 30-second discovery shared by the pairing screen and saved-route
 * reconnection, so a scan started for either purpose serves the other. Results
 * stay untrusted address hints; every handshake still uses the saved host pin.
 * `force` starts a new scan for an explicit refresh, and concurrent callers
 * share whichever scan is in flight.
 */
export function discoverNearbyOwnerHosts(options?: {
  force?: boolean;
  /** Pairing needs fresher hints than reconnecting a saved, pinned route. */
  maxAgeMs?: number;
  onState?: (state: NativeDiscoveryState) => void;
  onUpdate?: (hosts: unknown) => void;
  signal?: AbortSignal;
}): Promise<unknown> {
  if (!options?.force) {
    if (pending) {
      observeState(options?.onState, "shared");
      observeHosts(pendingUpdates, options?.onUpdate, options?.signal);
      return pending;
    }
    if (Date.now() < expires && Date.now() - cachedAt < (options?.maxAgeMs ?? DISCOVERY_TTL_MS)) {
      observeState(options?.onState, "cached");
      return Promise.resolve(cached);
    }
  }
  let state: NativeDiscoveryState = "new";
  if (options?.force) state = "forced";
  else if (expires) state = "expired";
  observeState(options?.onState, state);
  const operation = ++generation;
  const updates: DiscoveryUpdates = { listeners: new Set(), cleanups: new Set() };
  pendingUpdates = updates;
  observeHosts(updates, options?.onUpdate, options?.signal);
  const started = scan(updates, operation)
    .then((hosts) => {
      // A forced scan replaces an in-flight one; the earlier result must not
      // overwrite the cache the newer scan will fill.
      if (operation === generation) {
        cached = hosts;
        cachedAt = Date.now();
        // A search cancelled before resolution or an empty scan must not hide
        // a computer for the next 30 seconds when pairing is opened again.
        expires = Array.isArray(hosts) && hosts.length ? cachedAt + DISCOVERY_TTL_MS : 0;
      }
      return hosts;
    })
    .finally(() => {
      for (const cleanup of updates.cleanups) cleanup();
      if (pending === started) {
        pending = undefined;
        pendingUpdates = undefined;
      }
    });
  pending = started;
  return started;
}

/** Drop results learned on a previous network; the next caller scans again. */
export function forgetNearbyOwnerHosts(): void {
  generation += 1;
  cached = undefined;
  expires = 0;
  cachedAt = 0;
  pending = undefined;
  pendingUpdates = undefined;
}
