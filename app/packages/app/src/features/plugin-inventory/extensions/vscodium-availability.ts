import { useEffect, useSyncExternalStore } from "react";
import { getDesktopHost } from "@/desktop/host";

let installed = false;
let checked = false;
let inFlight: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function publish(next: boolean): void {
  installed = next;
  checked = true;
  for (const listener of listeners) listener();
}

export function isVscodiumIdeInstalled(): boolean {
  return installed;
}

/**
 * Reads the desktop IDE's installed state once per session. The embedded page
 * never starts an engine for this check. Call again after an install or removal.
 */
export function refreshVscodiumIdeAvailability(force = false): Promise<boolean> {
  if (!force && checked) return Promise.resolve(installed);
  if (inFlight) return inFlight;
  const bridge = getDesktopHost()?.extensions?.vscodiumView;
  if (!bridge) {
    publish(false);
    return Promise.resolve(false);
  }
  inFlight = (async () => {
    try {
      const snapshot = await bridge({ action: "get" });
      publish(snapshot.installed);
      return snapshot.installed;
    } catch {
      publish(false);
      return false;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useVscodiumIdeInstalled(): boolean {
  useEffect(() => {
    void refreshVscodiumIdeAvailability();
  }, []);
  return useSyncExternalStore(subscribe, isVscodiumIdeInstalled, isVscodiumIdeInstalled);
}
