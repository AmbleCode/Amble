import { parseGitRemoteLocation } from "@getpaseo/protocol/git-remote";
import type { PeerRepoKey } from "@getpaseo/protocol/peer-coordination";

/**
 * Canonical peer repo key from a git remote.
 *
 * A key is only produced for a complete, two-segment remote (`host/owner/name`).
 * Shorthand like `owner/repo` and any other shape return null — "cannot match"
 * is always safer than guessing, because a wrong match would let two unrelated
 * projects coordinate. Host comes from the shared git-remote parser (already
 * lowercased and default-port agnostic); owner/name are lowercased here so
 * case-only differences do not create a false mismatch.
 */
export function computePeerRepoKey(remoteUrl: string): PeerRepoKey | null {
  const location = parseGitRemoteLocation(remoteUrl);
  if (!location) return null;

  const segments = location.path.split("/").filter(Boolean);
  if (segments.length !== 2) return null;
  const [owner, name] = segments;
  if (!owner || !name) return null;

  return {
    host: location.host,
    owner: owner.toLowerCase(),
    name: name.toLowerCase(),
  };
}

export function peerRepoKeysMatch(left: PeerRepoKey, right: PeerRepoKey): boolean {
  return left.host === right.host && left.owner === right.owner && left.name === right.name;
}
