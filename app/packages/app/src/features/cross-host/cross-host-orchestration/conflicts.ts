import { parseGitRemoteLocation } from "@getpaseo/protocol/git-remote";
import type {
  PeerClaim,
  PeerClaimConflict,
  PeerRepoKey,
} from "@getpaseo/protocol/peer-coordination";

/** Canonicalize a git remote the same way the daemon does, or null when unmatchable. */
export function buildPeerRepoKey(remoteUrl: string | null | undefined): PeerRepoKey | null {
  if (!remoteUrl) return null;
  const location = parseGitRemoteLocation(remoteUrl);
  if (!location) return null;
  const segments = location.path.split("/").filter(Boolean);
  if (segments.length !== 2) return null;
  const [owner, name] = segments;
  if (!owner || !name) return null;
  return { host: location.host, owner: owner.toLowerCase(), name: name.toLowerCase() };
}

/** What a target host's workspace exposes for the conflict preflight. */
export interface CrossHostConflictWorkspace {
  cwd: string;
  remoteUrl: string | null;
  branch: string | null;
}

export interface CrossHostConflict {
  serverId: string;
  conflicts: PeerClaimConflict[];
  /** Full claims (branch + paths) for the read-only conflict view. */
  claims: PeerClaim[];
}

/** The narrow client surface the preflight needs. */
export interface CrossHostConflictClient {
  checkPeerClaimConflicts(input: {
    repoKey: PeerRepoKey;
    branch: string;
  }): Promise<{ conflicts: PeerClaimConflict[]; claims?: PeerClaim[] }>;
}

/**
 * Ask each target host, before dispatch, whether another peer holds a live claim
 * on the target workspace's repo and branch. This is advisory: a host that is
 * offline, has no remote, or fails the check is skipped so a preflight problem
 * never blocks a run by itself. Callers warn and require confirmation on a hit.
 */
export async function preflightCrossHostConflicts(input: {
  serverIds: readonly string[];
  workspaceByServer: ReadonlyMap<string, CrossHostConflictWorkspace | undefined>;
  resolveClient: (serverId: string) => CrossHostConflictClient | null;
}): Promise<CrossHostConflict[]> {
  const outcomes = await Promise.all(
    input.serverIds.map(async (serverId): Promise<CrossHostConflict | null> => {
      const workspace = input.workspaceByServer.get(serverId);
      const repoKey = buildPeerRepoKey(workspace?.remoteUrl);
      const branch = workspace?.branch?.trim();
      if (!repoKey || !branch) return null;
      const client = input.resolveClient(serverId);
      if (!client) return null;
      try {
        const result = await client.checkPeerClaimConflicts({ repoKey, branch });
        return result.conflicts.length > 0
          ? { serverId, conflicts: result.conflicts, claims: result.claims ?? [] }
          : null;
      } catch {
        return null;
      }
    }),
  );
  return outcomes.filter((outcome): outcome is CrossHostConflict => outcome !== null);
}
