export type ExecutionLocation =
  | { kind: "local" }
  | { kind: "remote"; name: string }
  | { kind: "cloud"; name: string };

export interface ExecutionLocationInput {
  serverId: string | null | undefined;
  /** The saved host this id is bound to; null when the id is not a saved host. */
  hostName: string | null;
  /** true/false once the local daemon id is resolved; null while loading or failed. */
  isLocal: boolean | null;
  /** Whether the host's server_info has been received on this session. */
  serverInfoKnown: boolean;
  /** `server_info.cloudComputer`, reported by the host itself. */
  cloudComputer: { id: string; name: string } | null;
  /** Whether this client may name Amble Cloud (browser and Electron only). */
  cloudAvailable: boolean;
}

/**
 * Where commands for a workspace actually run. Returns null whenever the answer is not
 * known, because a missing label is better than a wrong one: an unresolved local id, an
 * unsaved host, or a remote host that has not yet reported whether it is a Cloud VM.
 */
export function deriveExecutionLocation(input: ExecutionLocationInput): ExecutionLocation | null {
  if (!input.serverId?.trim()) return null;
  if (input.isLocal === null) return null;
  if (input.isLocal) return { kind: "local" };
  if (!input.serverInfoKnown) return null;
  if (input.cloudComputer && input.cloudAvailable) {
    const name = input.cloudComputer.name.trim();
    return name ? { kind: "cloud", name } : null;
  }
  const name = input.hostName?.trim();
  return name ? { kind: "remote", name } : null;
}
