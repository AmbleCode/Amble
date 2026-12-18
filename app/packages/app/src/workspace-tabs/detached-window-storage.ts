import type { StateStorage } from "zustand/middleware";

export const DETACHED_RECOVERY_PREFIX = "paseo.detached-window-recovery.v1:";

function readMirrored(recordKey: string, name: string): string | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(recordKey) ?? "null")?.stores?.[name];
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/** Isolated live state, with a durable copy for return after the window disappears. */
export function getDetachedWindowStorage(): StateStorage | null {
  if (
    typeof window === "undefined" ||
    !(window.ambleDesktop ?? window.paseoDesktop)?.window?.detachedTabToken
  ) {
    return null;
  }
  const token = (window.ambleDesktop ?? window.paseoDesktop)!.window!.detachedTabToken!;
  const recordKey = `${DETACHED_RECOVERY_PREFIX}${token}`;
  const mirror = (name: string, value: string | null) => {
    if (name !== "workspace-layout-state" && name !== "workspace-browser-store") return;
    const raw = window.localStorage.getItem(recordKey);
    let stores: Record<string, string> = {};
    try {
      const saved = raw ? JSON.parse(raw).stores : null;
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        stores = Object.fromEntries(
          Object.entries(saved).filter(([, entry]) => typeof entry === "string"),
        ) as Record<string, string>;
      }
    } catch {
      // The current window's validated state replaces an unreadable older copy.
    }
    if (value === null) delete stores[name];
    else stores[name] = value;
    window.localStorage.setItem(
      recordKey,
      JSON.stringify({
        version: 1,
        route: window.location.pathname,
        stores,
      }),
    );
  };
  return {
    // A window reopened after a restart has no session yet; its durable copy is the state.
    getItem: (name) => window.sessionStorage.getItem(name) ?? readMirrored(recordKey, name),
    setItem: (name, value) => {
      mirror(name, value);
      window.sessionStorage.setItem(name, value);
    },
    removeItem: (name) => {
      mirror(name, null);
      window.sessionStorage.removeItem(name);
    },
  };
}
