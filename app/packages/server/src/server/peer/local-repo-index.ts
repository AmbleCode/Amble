import type { PeerRepoKey } from "@getpaseo/protocol/peer-coordination";
import { computePeerRepoKey } from "./repo-key.js";

export interface LocalRepoIndexInput {
  cwds: readonly string[];
  /** Cached, read-only remote lookup for a cwd; null when unknown or not a repo. */
  peekRemoteUrl(cwd: string): string | null;
}

/**
 * Canonical keys for the host's workspaces, built from cached git remotes only.
 * Read-only: no paths, contents, or prompts leave the host. Duplicate remotes
 * (multiple worktrees of one repo) collapse to one key.
 */
export function buildLocalRepoKeys(input: LocalRepoIndexInput): PeerRepoKey[] {
  const keys = new Map<string, PeerRepoKey>();
  for (const cwd of input.cwds) {
    const repoKey = computePeerRepoKey(input.peekRemoteUrl(cwd) ?? "");
    if (!repoKey) continue;
    keys.set(`${repoKey.host}/${repoKey.owner}/${repoKey.name}`, repoKey);
  }
  return Array.from(keys.values());
}
