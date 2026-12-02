import { useSyncExternalStore } from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import {
  deriveActivityAvailability,
  deriveActivityHostAvailability,
  type ActivityHostAvailability,
} from "./model";

/** Shared directory availability; navigation visibility is a separate preference. */
export function useActivityAvailability(serverIds: readonly string[], itemCount: number) {
  const runtime = getHostRuntimeStore();
  const read = () =>
    serverIds
      .map((serverId) => {
        const snapshot = runtime.getSnapshot(serverId);
        return deriveActivityHostAvailability({
          connectionStatus: snapshot?.connectionStatus ?? "connecting",
          hasEverLoadedAgentDirectory: Boolean(snapshot?.hasEverLoadedAgentDirectory),
        });
      })
      .join("\n");
  const statuses = useSyncExternalStore((onChange) => runtime.subscribeAll(onChange), read, read);
  return deriveActivityAvailability({
    hosts: statuses ? (statuses.split("\n") as ActivityHostAvailability[]) : [],
    itemCount,
  });
}
