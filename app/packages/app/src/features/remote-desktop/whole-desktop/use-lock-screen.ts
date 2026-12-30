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
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!client || !enabled) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const status = await client.getDesktopStatus().catch(() => null);
      if (disposed) return;
      // No answer changes nothing: a locked screen is not forgotten because one reply was lost.
      if (status) setLocked(status.availability.hostScreen === "locked");
      timer = setTimeout(() => void ask(), POLL_MS);
    };
    void ask();
    return () => {
      disposed = true;
      clearTimeout(timer);
      setLocked(false);
    };
  }, [client, enabled]);
  return locked;
}
