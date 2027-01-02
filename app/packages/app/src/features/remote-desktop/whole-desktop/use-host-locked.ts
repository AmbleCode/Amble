import { useEffect, useRef, useState } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

/** Shown in place of the stream's own code: the wire code stays one older viewers know. */
export const HOST_LOCKED_CODE = "STREAM_HOST_LOCKED";

/** A lock report can trail the failure it caused, so the host is asked a few times. */
const ASK_DELAYS_MS = [0, 1_500, 4_000];
const LOCKED_POLL_MS = 3_000;

/**
 * After a desktop session fails, asks the host whether its screen is locked. While it is, the viewer
 * says so; when it unlocks, `recover` runs once. An older host reports nothing and changes nothing.
 */
export function useHostLocked(input: {
  client: Pick<DaemonClient, "getDesktopStatus"> | null | undefined;
  failed: boolean;
  recover: () => void;
}): boolean {
  const { client, failed } = input;
  const [locked, setLocked] = useState(false);
  const recover = useRef(input.recover);
  recover.current = input.recover;
  useEffect(() => {
    if (!client || !failed) return;
    let disposed = false;
    let seen = false;
    let asked = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const status = await client.getDesktopStatus().catch(() => null);
      if (disposed) return;
      const now = status?.availability.hostScreen === "locked";
      if (now) {
        seen = true;
        setLocked(true);
      } else if (seen && status) {
        setLocked(false);
        recover.current();
        return;
      }
      asked += 1;
      const delay = seen ? LOCKED_POLL_MS : ASK_DELAYS_MS[asked];
      if (delay !== undefined) timer = setTimeout(() => void ask(), delay);
    };
    void ask();
    return () => {
      disposed = true;
      clearTimeout(timer);
      setLocked(false);
    };
  }, [client, failed]);
  return locked;
}
