import { DaemonConnectionError } from "../../daemon-client-core.js";

/**
 * The client forgets the host's capabilities while disconnected. Call this before a capability
 * gate so that state reads as a lost connection, never as a computer that needs an update.
 */
export function assertHostAnswered(serverInfo: unknown): void {
  if (!serverInfo) {
    throw new DaemonConnectionError("Not connected to this computer.", "DAEMON_CONNECTION_LOST");
  }
}
