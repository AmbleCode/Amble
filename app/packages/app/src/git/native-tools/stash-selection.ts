import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";

/** Uncomposed presentation intent; future read admission remains with the host. */
export interface GitStashSelection {
  oid: string | null;
  side: "index" | "working" | "untracked";
  path: string | null;
  reviewOpen: boolean;
}
export const emptyGitStashSelection: GitStashSelection = {
  oid: null,
  side: "index",
  path: null,
  reviewOpen: false,
};

export function selectGitStash(selection: GitStashSelection, oid: string): GitStashSelection {
  if (selection.oid === oid) return { ...selection, reviewOpen: true };
  return { oid, side: "index", path: null, reviewOpen: true };
}

/** Never guess which current list entry a missing or duplicated OID denotes. */
export function currentGitStashIdentity(
  oid: string | null,
  stashes: GitToolsSnapshot["stashes"],
): { oid: string; index: number } | null {
  const matches = stashes.filter((stash) => stash.oid === oid);
  if (matches.length !== 1) return null;
  return { oid: matches[0].oid, index: matches[0].index };
}

export function gitStashReadKey(scopeKey: string, selection: GitStashSelection) {
  return JSON.stringify(["stash", scopeKey, selection.oid, selection.side, selection.path]);
}
