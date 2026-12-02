import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { usePathname } from "expo-router";
import { getClientPreviewBridge } from "@/features/mobile-viewer/client-preview";
import { subscribeAccountSession } from "@/features/account-billing/account/session/index";
import { useHostRegistryLoaded, useHosts } from "@/runtime/host-runtime";
import { dotsAccessState, type DotsAccess } from "./access-policy";

/**
 * React Native defines `window` (as the global object) but not its DOM event API,
 * so `typeof window` alone cannot select the browser listeners.
 */
function hasWindowEvents(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function" &&
    typeof window.removeEventListener === "function"
  );
}

/** Resolve the restricted saved-app surface before any Dots data is loaded. */
export function useDotsAccess(attempt = 0): DotsAccess {
  const loaded = useHostRegistryLoaded();
  const hosts = useHosts();
  const bridge = getClientPreviewBridge();
  const pathname = usePathname();
  const [wake, setWake] = useState(0);
  // A transition invalidates the old decision during render, before effects run.
  const scope = useMemo(
    () => ({ loaded, hostCount: hosts.length, bridge, pathname, attempt, wake }),
    [loaded, hosts.length, bridge, pathname, attempt, wake],
  );
  const [saved, setSaved] = useState({
    scope,
    read: "loading" as "loading" | "ready" | "unavailable",
    count: 0,
  });
  useEffect(() => {
    if (!loaded || hosts.length || !bridge) return;
    const invalidate = () => setWake((value) => value + 1);
    const stopConnections = bridge.onConnectionsChanged?.(invalidate);
    const stopSafety = bridge.onSafetyChanged?.(invalidate);
    const stopAccount = subscribeAccountSession(invalidate);
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") invalidate();
    });
    const windowEvents = hasWindowEvents();
    if (windowEvents) {
      window.addEventListener("focus", invalidate);
      window.addEventListener("storage", invalidate);
    }
    return () => {
      stopConnections?.();
      stopSafety?.();
      stopAccount();
      appState.remove();
      if (windowEvents) {
        window.removeEventListener("focus", invalidate);
        window.removeEventListener("storage", invalidate);
      }
    };
  }, [loaded, hosts.length, bridge]);
  useEffect(() => {
    if (!loaded || hosts.length || !bridge) return;
    let active = true;
    void Promise.resolve()
      .then(() => bridge.connections())
      .then(
        (apps) => {
          if (active) setSaved({ scope, read: "ready", count: apps.length });
          return undefined;
        },
        () => {
          if (active) setSaved({ scope, read: "unavailable", count: 0 });
          return undefined;
        },
      );
    return () => {
      active = false;
    };
  }, [scope, loaded, hosts.length, bridge]);
  return dotsAccessState({
    registryLoaded: loaded,
    hostCount: hosts.length,
    bridge: !!bridge,
    read: saved.scope === scope ? saved.read : "loading",
    savedAppCount: saved.scope === scope ? saved.count : 0,
  });
}
