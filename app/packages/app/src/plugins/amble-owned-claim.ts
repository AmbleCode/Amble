import { normalizeLoopbackToLocalhost } from "@getpaseo/protocol/daemon-endpoints";
import type { LocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import type { ActiveConnection } from "@/runtime/host-runtime";

/**
 * Whether to believe a computer that says a plugin is Amble's own, which runs it without asking.
 * Only the computer this desktop app runs itself is believed, and only over a connection that
 * stays on this machine. `null` while the desktop app is still finding out which computer that is.
 */
export function trustsAmbleOwnedClaim({
  serverId,
  local,
  connection,
}: {
  serverId: string;
  local: LocalDaemonServerIdState;
  connection: ActiveConnection | null;
}): boolean | null {
  if (local.status === "loading") return null;
  if (local.status !== "resolved" || local.serverId !== serverId) return false;
  if (connection?.type === "directSocket" || connection?.type === "directPipe") return true;
  return (
    connection?.type === "directTcp" &&
    normalizeLoopbackToLocalhost(connection.endpoint).startsWith("localhost:")
  );
}
