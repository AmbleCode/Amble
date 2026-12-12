import { useEffect } from "react";
import { preloadBotsScreen } from "@/features/agent-session/bots";

const FALLBACK_DELAY_MS = 1500;
const IDLE_DEADLINE_MS = 5000;

/** Loads Bots once startup has settled, so opening it does not wait on its chunk. */
export function usePreloadBots(): void {
  useEffect(() => {
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(() => void preloadBotsScreen(), { timeout: IDLE_DEADLINE_MS });
      return () => cancelIdleCallback(id);
    }
    const timer = setTimeout(() => void preloadBotsScreen(), FALLBACK_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
}
