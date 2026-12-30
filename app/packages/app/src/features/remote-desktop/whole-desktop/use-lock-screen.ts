import { useCallback, useEffect, useReducer } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { INITIAL_LOCK_SCREEN, nextLockScreenState } from "./lock-screen-state";

const POLL_MS = 2_000;

/**
 * Whether to cover an open session with the lock screen of a Windows computer. Only
 * Windows needs it: there ordinary input cannot reach the lock screen, so the viewer
 * switches to the elevated service. On other systems ordinary input keeps working
 * when locked and nothing is switched. `lock-screen-state.ts` decides.
 */
export function useLockScreen(input: {
  client: Pick<DaemonClient, "getDesktopStatus"> | null | undefined;
  enabled: boolean;
}) {
  const { client, enabled } = input;
  const [state, dispatch] = useReducer(nextLockScreenState, INITIAL_LOCK_SCREEN);
  useEffect(() => {
    if (!client || !enabled) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const status = await client.getDesktopStatus().catch(() => null);
      if (disposed) return;
      // No answer changes nothing: a locked screen is not forgotten because one reply was lost.
      if (status) {
        const screen = status.availability.hostScreen;
        const locked = screen === "locked" || screen === "locked-allowed";
        dispatch({ type: "status", client, locked });
      }
      timer = setTimeout(() => void ask(), POLL_MS);
    };
    void ask();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [client, enabled]);
  const covered = state.client === client && state.covered;
  return {
    covered,
    canReturn: covered && !state.reported,
    serviceReported: useCallback(
      (unlocked: boolean) => dispatch({ type: "service", unlocked }),
      [],
    ),
    returnToScreen: useCallback(() => dispatch({ type: "return" }), []),
  };
}
