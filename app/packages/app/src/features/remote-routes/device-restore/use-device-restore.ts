import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountBridge } from "@/desktop/host";
import { restoreAccountHosts } from "./account-device-restore";
import type { DeviceRestoreRun } from "./restore";

export interface DeviceRestoreController {
  run: DeviceRestoreRun | null;
  restoring: boolean;
  /** Retry the restore, e.g. after the host publishes again. */
  restore(): void;
}

/**
 * Mountable composition for a second-device surface. It restores once when the
 * signed-in account is known, then leaves the run available for an honest
 * status message. It is explicit and idempotent per account generation: a late
 * response for a previous account never replaces the current run.
 */
export function useDeviceRestore(options: {
  accountUserId: string | null;
  bridge?: AccountBridge | null;
  auto?: boolean;
}): DeviceRestoreController {
  const { accountUserId, bridge, auto = true } = options;
  const [run, setRun] = useState<DeviceRestoreRun | null>(null);
  const [restoring, setRestoring] = useState(false);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const restore = useCallback(async () => {
    if (accountUserId === null || inFlight.current) return;
    const current = generation.current;
    inFlight.current = true;
    setRestoring(true);
    try {
      const next = await restoreAccountHosts({ accountUserId, bridge });
      if (generation.current === current) setRun(next);
    } catch {
      // restoreAccountHosts reports its own bounded codes; an unexpected throw
      // must not surface raw text or clear the last honest run.
    } finally {
      if (generation.current === current) {
        inFlight.current = false;
        setRestoring(false);
      }
    }
  }, [accountUserId, bridge]);
  useEffect(() => {
    generation.current += 1;
    inFlight.current = false;
    setRun(null);
    setRestoring(false);
    if (!auto || accountUserId === null) return;
    void restore();
    return () => {
      generation.current += 1;
    };
  }, [accountUserId, auto, restore]);
  const retry = useCallback(() => void restore(), [restore]);
  return { run, restoring, restore: retry };
}
