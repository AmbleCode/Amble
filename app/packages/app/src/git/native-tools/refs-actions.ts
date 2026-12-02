import { GitToolsRefSchema, type GitToolsRefDetails } from "@getpaseo/protocol/git-tools";

export function legacyGitNameAllowed(name: string) {
  return GitToolsRefSchema.safeParse(name).success;
}
/** A peeled commit is a valid legacy operand; a tag/tree/blob object is not a substitute. */
export function legacyGitCommitRef(row: GitToolsRefDetails) {
  if (!row.commitOid) return null;
  return legacyGitNameAllowed(row.ref) ? row.ref : row.commitOid;
}
export function legacyGitCurrentRef(branch: string | null, head: string | null) {
  if (branch && legacyGitNameAllowed(branch)) return branch;
  return head ?? "HEAD";
}
