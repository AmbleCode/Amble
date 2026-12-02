import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { createStorePublishModel, type PublishTarget } from "./publish-model";
import { loadSavedPublishSource, savePublishSource } from "./saved-source";

export type { StorePlatform, StoreInstallRecipeId } from "./publish-model";

export function useStorePublish({
  serverId,
  cwd,
  visible,
  forceTarget,
  sourceLock,
  enabled = true,
}: {
  serverId: string;
  cwd: string;
  visible: boolean;
  forceTarget?: PublishTarget;
  sourceLock?: "current-tree";
  enabled?: boolean;
}) {
  const client = useHostRuntimeClient(serverId);
  const staticInspectionSupported = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.features?.storePublishStaticInspection === true,
  );
  const configConsentSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.storePublishConfigConsent === true,
  );
  const sourceWrite = useRef(Promise.resolve());
  const [model] = useState(() =>
    createStorePublishModel({
      serverId,
      cwd,
      forceTarget,
      sourceLock,
      onSourceChange: (source) => {
        if (sourceLock) return;
        sourceWrite.current = sourceWrite.current.then(() =>
          savePublishSource(serverId, cwd, source),
        );
      },
    }),
  );
  const [sourceLoaded, setSourceLoaded] = useState(false);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  useEffect(() => {
    model.connect(client, staticInspectionSupported, configConsentSupported);
    return () => model.connect(null);
  }, [client, model, staticInspectionSupported, configConsentSupported]);
  useEffect(() => {
    if (sourceLock) {
      setSourceLoaded(true);
      return;
    }
    let active = true;
    void (async () => {
      const source = await loadSavedPublishSource(serverId, cwd);
      if (!active) return;
      model.restoreSource(source);
      setSourceLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [serverId, cwd, model, sourceLock]);
  useEffect(() => {
    if (!enabled || !sourceLoaded || !client) {
      model.close();
      return;
    }
    if (visible) model.open();
    else {
      model.close();
      model.prefetch();
    }
  }, [
    model,
    visible,
    client,
    sourceLoaded,
    enabled,
    staticInspectionSupported,
    configConsentSupported,
  ]);
  return { ...state, ...model };
}
