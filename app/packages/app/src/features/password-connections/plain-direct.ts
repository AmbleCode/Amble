import { isLoopbackDirectTcpConnection, type HostConnection } from "@/types/host-connection";

/**
 * Whether a saved address is dialed as it stands, the way Paseo does it. On this computer that
 * needs nothing; to another computer it needs the daemon password. A remote address without one
 * belongs to Amble pairing.
 */
export function dialsDirectly(connection: HostConnection): boolean {
  if (connection.type !== "directTcp") return false;
  return isLoopbackDirectTcpConnection(connection) || Boolean(connection.password);
}
