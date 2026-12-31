import { isLocalHostConnection } from "@/desktop/browser/proxy/internal/classify";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";

/** A browser sign-in calls back to the signing-in computer, so say when that is another one. */
export function useRemoteSignIn(serverId: string): boolean {
  const connection = useHostRuntimeSnapshot(serverId)?.activeConnection;
  return !(connection && isLocalHostConnection(connection));
}
