import { useEffect, useSyncExternalStore } from "react";
import { randomUUID } from "expo-crypto";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useRetainedPanelActive } from "@/components/retained-panel";
import type { CloudWorkspacesClient } from "./client";
import { openCloudComputersModel } from "./model";
import { useCloudAccountModel } from "./use-account-model";

export function useCloudComputersModel(client: CloudWorkspacesClient | null) {
  const visible = usePanelVisible();
  const retainedActive = useRetainedPanelActive();
  const active = visible && retainedActive;
  const { model, revision } = useCloudAccountModel(() =>
    openCloudComputersModel({ client, requestId: randomUUID }),
  );
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  useEffect(() => () => model.detach(), [model]);
  useEffect(() => {
    model.setActive(active);
    return () => model.setActive(false);
  }, [model, active]);
  const waking = state.wake?.phase === "starting" || state.wake?.phase === "connecting";
  // The switch creates and then starts; keep the read fresh while the provider
  // record is still provisioning instead of waiting for the ordinary poll.
  const provisioning =
    state.data?.computers.some(
      (computer) => computer.status === "creating" || computer.status === "starting",
    ) ?? false;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(
      () => {
        // A poll must not abort a read that is still in flight: slow reads
        // would otherwise never finish and the create form would stay gated.
        const current = model.getState();
        if (!current.busy && current.phase !== "loading") void model.refresh();
      },
      waking || provisioning ? 3_000 : 30_000,
    );
    return () => clearInterval(timer);
  }, [model, active, waking, provisioning]);
  return { model, state, revision };
}
