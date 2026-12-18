import type { ConnectedBuildPeer } from "@getpaseo/protocol/connected-build";
import {
  createConnectedBuildModel,
  type ConnectedBuildModel,
} from "@/features/native-builds/connected-build/model";
import { createRuntimeConnectedBuildModel } from "@/features/native-builds/connected-build/runtime";

export interface ConnectedNativeDestination {
  serverId: string;
  workspaceId: string;
  projectId: string;
}

/**
 * Reuses connected-build's admitted saved-source transfer so a native target can run on
 * another connected computer. The destination is selected from the user's chosen target
 * rather than a second picker; conflicts and private-file policy keep their normal outcomes.
 */
export function createConnectedNativeSync(source: ConnectedBuildPeer): ConnectedBuildModel {
  return createRuntimeConnectedBuildModel(source, { anyComputer: true });
}

export async function syncConnectedNativeTarget(
  model: ConnectedBuildModel,
  destination: ConnectedNativeDestination,
): Promise<void> {
  const current = model.getState();
  if (current.destination?.workspaceId !== destination.workspaceId) {
    await model.selectComputer(destination.serverId);
    const loaded = model.getState();
    if (loaded.phase === "failed") throw new Error(loaded.code ?? "CONNECTED_BUILD_UNAVAILABLE");
    const match = loaded.destinations.find(
      (entry) => entry.workspaceId === destination.workspaceId,
    );
    if (!match) throw new Error("CONNECTED_BUILD_UNAVAILABLE");
    model.selectDestination(match.workspaceId);
  }
  await model.sync(false);
  if (model.getState().phase === "source-review") await model.sync(true);
  const state = model.getState();
  if (state.phase !== "ready" || !state.receipt)
    throw new Error(state.code ?? "CONNECTED_BUILD_UNAVAILABLE");
}

/** Test seam for the same source-confirmation flow without a runtime transport. */
export function createInjectedConnectedNativeSync(
  options: Parameters<typeof createConnectedBuildModel>[0],
): ConnectedBuildModel {
  return createConnectedBuildModel(options);
}
