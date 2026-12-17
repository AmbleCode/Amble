import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hostWakeFor } from "./host-wake-registry";
import type { HostWakeStatus } from "./trigger";

/**
 * Binds one host's cached wake composition to a UI action. The trigger only
 * reads caches (sign-in snapshot plus the last synced grant), so the action
 * works while the host is offline; nothing here opens a connection.
 */
export function useHostWakeAction(
  serverId: string,
  isConnected?: boolean,
): {
  status: HostWakeStatus;
  wake: () => Promise<HostWakeStatus>;
} {
  const trigger = useMemo(() => hostWakeFor(serverId).trigger, [serverId]);
  const [status, setStatus] = useState<HostWakeStatus>(() => trigger.get());
  const connectedRef = useRef(isConnected);
  connectedRef.current = isConnected;
  useEffect(() => {
    setStatus(trigger.get());
    return trigger.subscribe(() => setStatus(trigger.get()));
  }, [trigger]);
  const wake = useCallback(
    () =>
      trigger.wake(
        connectedRef.current === undefined
          ? {}
          : { isConnected: () => connectedRef.current === true },
      ),
    [trigger],
  );
  return { status, wake };
}
