import { useEffect, useState, useSyncExternalStore } from "react";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { createReleaseToolsModel, type ReleaseToolsModel } from "./release-tools-model";
import { releaseToolsRecovery } from "./release-tools-recovery";

/** The sheet owns the model; navigating away from tools leaves its drafts and guards alive. */
export function useReleaseToolsModel(
  serverId: string,
  cwd: string,
  provided?: ReleaseToolsModel,
  enabled = true,
  visible?: boolean,
) {
  const client = useHostRuntimeClient(serverId);
  const staticInspectionSupported = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.features?.storePublishStaticInspection === true,
  );
  const configConsentSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.storePublishConfigConsent === true,
  );
  const [local] = useState(() =>
    createReleaseToolsModel(cwd, releaseToolsRecovery.scope(serverId, cwd)),
  );
  const model = provided ?? local;
  useEffect(() => {
    if (provided) return;
    model.activate();
    return () => model.dispose();
  }, [model, provided]);
  useEffect(() => {
    if (!provided)
      model.connect(enabled ? client : null, staticInspectionSupported, configConsentSupported);
  }, [client, model, provided, enabled, staticInspectionSupported, configConsentSupported]);
  useEffect(() => {
    if (visible === undefined) return;
    model.setVisible(enabled && visible);
    return () => model.setVisible(false);
  }, [model, enabled, visible]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  return { model, state };
}
