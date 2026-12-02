import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  createBotsConnectionsModel,
  type BotsConnectionsClient,
  type BotsConnectionsTarget,
} from "./model";

/** Visited target identity is retained; activity changes pause work without reconstructing its model. */
export function useBotsConnectionsModel(
  target: BotsConnectionsTarget,
  ports: BotsConnectionsClient,
  active = true,
) {
  const latest = useRef(ports);
  latest.current = ports;
  const alive = useRef(false);
  const activity = useRef(active);
  activity.current = active;
  const [model] = useState(() =>
    createBotsConnectionsModel(target, {
      request: (serverId, request) => latest.current.request(serverId, request),
      isCurrent: () => alive.current && activity.current && latest.current.isCurrent(),
    }),
  );
  useEffect(() => {
    alive.current = true;
    model.setActive(active);
    return () => {
      alive.current = false;
      model.setActive(false);
    };
  }, [model, active]);
  return {
    model,
    state: useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot),
  };
}
