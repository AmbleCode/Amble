import { createOrderedUpdateFeeds, type FeedCheckResult, type FeedUpdater } from "./feeds.js";

type Listener = (...args: unknown[]) => void;

/** The electron-updater AppUpdater surface the wrapper relies on. */
export interface WrappableUpdater<R extends FeedCheckResult> extends FeedUpdater<R> {
  readonly currentVersion: { readonly version: string };
  on(event: string, listener: Listener): unknown;
  removeListener(event: string, listener: Listener): unknown;
}

const NOTIFY_REFUSED =
  "checkForUpdatesAndNotify is not available: Amble checks its ordered feeds with checkForUpdates (ADR-0407).";
const ADD = new Set(["on", "addListener", "once", "prependListener", "prependOnceListener"]);
const REMOVE = new Set(["off", "removeListener"]);

/**
 * Wraps electron-updater's autoUpdater for Amble's ordered feeds (ADR-0407). Everything passes
 * through except:
 * - `checkForUpdates()` runs the ordered check (AmbleCode/Amble, then amble-releases);
 * - "error" listeners skip a feed failure that falls through to the next feed;
 * - assigning `isUpdateSupported` keeps the feed guard in front of the new check;
 * - `checkForUpdatesAndNotify()` is refused, because it would skip the feed order.
 * The guard is also re-applied before every check, so even a direct assignment on the
 * unwrapped updater cannot bypass it.
 */
export function withAmbleUpdateFeeds<U extends object>(updater: U): U {
  const raw = updater as unknown as WrappableUpdater<FeedCheckResult>;
  const ordered = createOrderedUpdateFeeds({
    updater: raw,
    currentVersion: () => raw.currentVersion.version,
  });
  // Guarded from the moment the updater exists, not only from the first ordered check.
  raw.isUpdateSupported = ordered.guard(raw.isUpdateSupported) as never;
  const wrappedListeners = new WeakMap<Listener, Listener>();

  function wrapListener(event: unknown, listener: Listener): Listener {
    if (event !== "error" || typeof listener !== "function") return listener;
    let wrapped = wrappedListeners.get(listener);
    if (!wrapped) {
      wrapped = (...args: unknown[]) => {
        if (ordered.isFallThroughError(args[1])) return;
        listener(...args);
      };
      wrappedListeners.set(listener, wrapped);
    }
    return wrapped;
  }

  return new Proxy(updater, {
    get(target, key) {
      if (key === "checkForUpdates") return () => ordered.check();
      // It would call the raw check and skip the feed order; Amble never uses it.
      if (key === "checkForUpdatesAndNotify")
        return () => Promise.reject(new Error(NOTIFY_REFUSED));
      const value = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      if (typeof key === "string" && ADD.has(key)) {
        return (event: unknown, listener: Listener) =>
          value.call(target, event, wrapListener(event, listener));
      }
      if (typeof key === "string" && REMOVE.has(key)) {
        return (event: unknown, listener: Listener) =>
          value.call(target, event, wrappedListeners.get(listener) ?? listener);
      }
      return value.bind(target);
    },
    set(target, key, value) {
      if (key === "isUpdateSupported") value = ordered.guard(value);
      return Reflect.set(target, key, value, target);
    },
  });
}
