import { AppState } from "react-native";
import type { DiscoveryPollEnvironment } from "./discovery-polling";

/** Registers listeners only when the discovery owner starts, and owns their disposal. */
export function createDiscoveryPollEnvironment(): DiscoveryPollEnvironment {
  const browser = typeof window !== "undefined" && typeof document !== "undefined";
  const isForeground = () =>
    browser
      ? document.visibilityState !== "hidden"
      : AppState.currentState !== "background" && AppState.currentState !== "inactive";
  return {
    now: () => performance.now(),
    schedule: (callback, delayMs) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
    isForeground,
    subscribeWake: (callback) => {
      if (browser) {
        const wake = () => {
          if (isForeground()) callback();
        };
        window.addEventListener("focus", wake);
        window.addEventListener("online", wake);
        document.addEventListener("visibilitychange", wake);
        return () => {
          window.removeEventListener("focus", wake);
          window.removeEventListener("online", wake);
          document.removeEventListener("visibilitychange", wake);
        };
      }
      let previous = AppState.currentState;
      const subscription = AppState.addEventListener("change", (state) => {
        const resumed = state === "active" && previous !== "active";
        previous = state;
        if (resumed) callback();
      });
      return () => subscription.remove();
    },
  };
}
