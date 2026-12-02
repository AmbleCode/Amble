import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";

type RouteSnapshot = Pick<
  HostRuntimeSnapshot,
  "client" | "clientGeneration" | "connectionStatus" | "activeConnection"
>;

/** Use the runtime-owned connection route only while it still belongs to this exact client. */
export function observedExecutionRoute(
  snapshot: RouteSnapshot | null | undefined,
  client: Pick<DaemonClient, "getConnectionRoute"> | null,
  generation: number | undefined,
): "directTcp" | "relay" | null {
  if (
    !client ||
    !snapshot ||
    snapshot.connectionStatus !== "online" ||
    snapshot.client !== client ||
    snapshot.clientGeneration !== generation
  )
    return null;
  const route = client.getConnectionRoute?.()?.type ?? snapshot.activeConnection?.type;
  return route === "directTcp" || route === "relay" ? route : null;
}
