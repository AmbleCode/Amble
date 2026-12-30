import { useEffect, useState } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

const POLL_MS = 2_000;

/**
 * Whether a Windows computer reports its screen as locked while a session is
 * open. Only Windows needs it: there ordinary input cannot reach the lock screen,
 * so the viewer switches to the elevated service. On other systems ordinary
 * input keeps working when locked and nothing is switched.
 */
export function useLockScreen(input: {
  client: Pick<DaemonClient, "getDesktopStatus"> | null | undefined;
  enabled: boolean;
}): boolean {
  const { client, enabled } = input;
  // Kept with the client it came from, and kept while polling is paused: the screen is not
  // taken to be unlocked until the same computer says so.
  const [seen, setSeen] = useState<{ client: unknown; locked: boolean } | null>(null);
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
        setSeen({ client, locked: screen === "locked" || screen === "locked-allowed" });
      }
      timer = setTimeout(() => void ask(), POLL_MS);
    };
    void ask();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [client, enabled]);
  return seen !== null && seen.client === client && seen.locked;
}
