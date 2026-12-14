import { hostSupportsFeature, type HostFeatureName } from "@/runtime/host-features";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

/**
 * Calls `listener` when the set of connected hosts changes, or what one of them offers out of
 * `features`: a host coming online, going away, or saying what it supports.
 */
export function onOnlineHostFeaturesChange(
  features: readonly HostFeatureName[],
  listener: () => void,
): () => void {
  const runtime = getHostRuntimeStore();
  const read = () => {
    const sessions = useSessionStore.getState().sessions;
    return runtime
      .getHosts()
      .filter(({ serverId }) => runtime.getSnapshot(serverId)?.connectionStatus === "online")
      .map(({ serverId }) => {
        const serverInfo = sessions[serverId]?.serverInfo;
        const offered = features.filter((feature) => hostSupportsFeature(serverInfo, feature));
        return `${serverId}:${offered.join(",")}`;
      })
      .join("|");
  };
  let last = read();
  const check = () => {
    const next = read();
    if (next === last) return;
    last = next;
    listener();
  };
  const stopRuntime = runtime.subscribeAll(check);
  const stopSessions = useSessionStore.subscribe(check);
  return () => {
    stopRuntime();
    stopSessions();
  };
}
