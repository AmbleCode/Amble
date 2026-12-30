import {
  PeerClaimBlockedError,
  findConflicts,
  type PeerClaimTable,
} from "../../../server/peer/claims.js";
import { isPeerCoordinationEnabled } from "../../../server/peer/feature-gate.js";
import { computePeerRepoKey } from "../../../server/peer/repo-key.js";

export interface PeerClaimGuardDeps {
  claims: Pick<PeerClaimTable, "list">;
  /** Host config switch (`features.peerCoordination`). */
  configEnabled(): boolean;
  /** Remote URL and current branch of a workspace; rejects or returns null when not determinable. */
  resolveRepoIdentity(
    cwd: string,
  ): Promise<{ remoteUrl?: string | null; branch?: string | null } | null>;
  /** This host's id: its own claims never block its own writes. */
  serverId?: string;
}

/**
 * File-write claim guard. A mutation whose workspace path is covered by another peer's live claim
 * fails closed, whatever the run-level acknowledgement: `acknowledgePeerConflicts` only suppresses
 * the run-level warning. Off with the feature gate; an undeterminable repo is not blocked.
 */
export async function assertNoPeerClaimOnFileMutation(
  deps: PeerClaimGuardDeps,
  // Without a path the changed files are unknown, so any claim on the branch blocks.
  request: { cwd: string; path?: string },
): Promise<void> {
  if (!isPeerCoordinationEnabled({ configEnabled: deps.configEnabled() })) return;
  if (deps.claims.list().length === 0) return;
  let identity: Awaited<ReturnType<PeerClaimGuardDeps["resolveRepoIdentity"]>>;
  try {
    identity = await deps.resolveRepoIdentity(request.cwd);
  } catch {
    return;
  }
  if (!identity?.remoteUrl || !identity.branch) return;
  const repoKey = computePeerRepoKey(identity.remoteUrl);
  if (!repoKey) return;
  const conflict = findConflicts(deps.claims as PeerClaimTable, {
    repoKey,
    branch: identity.branch,
    ...(request.path === undefined ? {} : { paths: [request.path] }),
    ...(deps.serverId ? { excludeOwnerServerId: deps.serverId } : {}),
  })[0];
  if (conflict) throw new PeerClaimBlockedError(conflict);
}
