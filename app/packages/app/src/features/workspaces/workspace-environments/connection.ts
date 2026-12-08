import type { EnvironmentConnectTarget } from "@getpaseo/protocol/workspace-environments";
import { parseSshTransportUri } from "@getpaseo/protocol/ssh-transport";
import type { HostProfile } from "@/types/host-connection";

/** Resolve a saved connection on this client. Never treat an arbitrary descriptor as new pairing authority. */
export function findEnvironmentSavedHost(
  target: EnvironmentConnectTarget,
  hosts: readonly HostProfile[],
): HostProfile | null {
  if (target.connection.type !== "lyre") return null;
  const id = target.connection.connectionId;
  const matches = hosts.filter((host) =>
    host.connections.some((connection) => connection.id === id),
  );
  return matches.length === 1 ? matches[0] : null;
}

/** Prefill only. The existing SSH owner validates again and keeps its explicit Save/authentication action. */
export function environmentSshTargetUri(target: EnvironmentConnectTarget): string {
  if (target.connection.type !== "ssh") throw new Error("ENVIRONMENT_CONNECTION_FAILED");
  const { username, host, port } = target.connection;
  const hostname = host.includes(":") ? `[${host}]` : host;
  const uri = `ssh://${encodeURIComponent(username)}@${hostname}:${port}`;
  parseSshTransportUri(uri);
  return uri;
}
