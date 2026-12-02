import { useEffect, useState, useSyncExternalStore } from "react";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { createLocalPublishModel, type LocalPublishModel } from "./local-publish-model";

export function useLocalPublish(
  serverId: string,
  workspaceId: string,
  active: boolean,
  providedModel?: LocalPublishModel,
) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const [model] = useState(() => providedModel ?? createLocalPublishModel(workspaceId));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  useEffect(() => {
    model.connect(connected ? client : null);
    return () => model.connect(null);
  }, [model, client, connected]);
  useEffect(() => {
    if (!active || !connected) return;
    void model.inspect();
    const timer = setInterval(() => void model.inspect(), 3000);
    return () => clearInterval(timer);
  }, [active, connected, model]);
  return { model, state, client };
}
