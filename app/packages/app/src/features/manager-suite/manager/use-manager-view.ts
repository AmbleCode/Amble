import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ManagerScope } from "@getpaseo/protocol/manager";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { getHostRuntimeStore, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { generateDraftId } from "@/stores/draft-keys";
import { openManagerView, type ManagerAccess } from "./state";

export function useManagerView(serverId: string, scope: ManagerScope, enabled = true) {
  const runtime = useHostRuntimeSnapshot(serverId);
  const serverInfo = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const parentActive = useRetainedPanelActive();
  const active = parentActive && enabled;
  const identity = JSON.stringify([
    serverId,
    runtime?.clientGeneration,
    runtime?.connectionEpoch,
    serverInfo?.serverId,
    serverInfo?.permissions,
  ]);
  const read = useRef<() => ManagerAccess>(() => ({
    client: null,
    identity,
    allowed: false,
    online: false,
  }));
  read.current = () => {
    const current = getHostRuntimeStore().getSnapshot(serverId);
    const info = useSessionStore.getState().sessions[serverId]?.serverInfo;
    return {
      client: current?.client ?? null,
      identity: JSON.stringify([
        serverId,
        current?.clientGeneration,
        current?.connectionEpoch,
        info?.serverId,
        info?.permissions,
      ]),
      allowed: info?.permissions?.includes("workspace.write") === true,
      online: current?.connectionStatus === "online",
    };
  };
  // Identity-only composition: live snapshot churn cannot reconstruct drafts or the view owner.
  const model = useMemo(
    () =>
      openManagerView({ scope, readAccess: () => read.current(), newRequestId: generateDraftId }),
    [scope],
  );
  const state = useSyncExternalStore(model.subscribe, model.getState);
  useEffect(() => {
    model.activate();
    return () => model.close();
  }, [model]);
  useEffect(() => {
    model.observeAccess();
  }, [identity, model, runtime?.connectionStatus]);
  useEffect(() => {
    model.setActive(active);
    if (!active) return;
    void model.refresh();
    const timer = setInterval(() => {
      void model.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [active, identity, model, runtime?.connectionStatus]);
  return { model, state, serverInfo, runtime };
}

export function useManagerDisclosure() {
  const [open, setOpen] = useState(false);
  return { open, setOpen };
}
