import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createBotsPageSync, type BotsPageSyncPorts, type BotsPageSyncTarget } from "./controller";

export function useBotsPageSync({
  target,
  active,
  available,
  reconcileSpace,
}: {
  target: BotsPageSyncTarget | null;
  active: boolean;
  available: boolean;
  reconcileSpace: BotsPageSyncPorts["reconcileSpace"];
}) {
  const latest = useRef(reconcileSpace);
  latest.current = reconcileSpace;
  const [controller] = useState(() =>
    createBotsPageSync({ reconcileSpace: (spaceId, current) => latest.current(spaceId, current) }),
  );
  const spaceId = target?.spaceId;
  const serverId = target?.serverId;
  const hostSpaceId = target?.hostSpaceId;
  useEffect(() => {
    const currentTarget =
      spaceId && serverId && hostSpaceId ? { spaceId, serverId, hostSpaceId } : null;
    controller.update(currentTarget, active, available);
    return () => {
      controller.update(currentTarget, false, false);
    };
  }, [controller, spaceId, serverId, hostSpaceId, active, available]);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  return { state, refresh: controller.refresh };
}
