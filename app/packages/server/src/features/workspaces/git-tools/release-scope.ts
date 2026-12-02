/** Current stabilization boundary. Deferred implementation/evidence is retained for v0.1.8. */
const deferred = new Set<string>([
  "repositorySettings",
  "repositorySettingSet",
  "remotePublicationPreview",
  "tagPublish",
  "remoteBranchDelete",
  "remoteTagDelete",
  "remoteTagProtectionPreview",
  "remoteTagProtectionSet",
  "remoteTagDeletionPreview",
  "remoteTagDeleteReviewed",
  "projectGitPolicy",
  "projectGitPolicySet",
  "remoteProtectionPreview",
  "remoteProtectionSet",
  "remoteBranchDeletionPreview",
  "remoteBranchDeleteReviewed",
  "remoteBranchCleanupPreview",
  "remoteBranchCleanupDelete",
  "replayStart",
  "replayContinue",
  "replaySkip",
  "replayKeepEmpty",
  "replayEditCommit",
]);

/** Trusted composition input. No client request or negotiated flag can grant this. */
export interface GitToolsQualification {
  readonly worktreeArchiveManagement?: boolean;
  readonly repositorySettings?: boolean;
  readonly projectGitPolicy?: boolean;
  readonly tagPublication?: boolean;
  readonly remoteProtection?: boolean;
  readonly remoteBranchDeletion?: boolean;
  readonly remoteBranchCleanup?: boolean;
  readonly remoteTagProtection?: boolean;
  readonly remoteTagDeletion?: boolean;
}

export function freezeGitToolsQualification(value?: GitToolsQualification): GitToolsQualification {
  return Object.freeze({
    worktreeArchiveManagement: value?.worktreeArchiveManagement === true,
    repositorySettings: value?.repositorySettings === true,
    projectGitPolicy: value?.projectGitPolicy === true,
    tagPublication: value?.tagPublication === true,
    remoteProtection: value?.remoteProtection === true,
    remoteBranchDeletion: value?.remoteBranchDeletion === true,
    remoteBranchCleanup: value?.remoteBranchCleanup === true,
    remoteTagProtection: value?.remoteTagProtection === true,
    remoteTagDeletion: value?.remoteTagDeletion === true,
  });
}

export function gitToolsReleaseAllows(
  kind: string,
  qualification?: GitToolsQualification,
  action?: unknown,
): boolean {
  const family = qualifiedOperations.get(kind);
  if (family && qualification?.[family] === true) return true;
  if (qualification?.tagPublication === true) {
    if (kind === "tagPublish") return true;
    if (kind === "remotePublicationPreview" && action === "tagPublish") return true;
  }
  return !deferred.has(kind);
}
const qualifiedOperations = new Map<string, keyof GitToolsQualification>([
  ["remoteTagProtectionPreview", "remoteTagProtection"],
  ["remoteTagProtectionSet", "remoteTagProtection"],
  ["remoteTagDeletionPreview", "remoteTagDeletion"],
  ["remoteTagDeleteReviewed", "remoteTagDeletion"],
  ["repositorySettings", "repositorySettings"],
  ["repositorySettingSet", "repositorySettings"],
  ["projectGitPolicy", "projectGitPolicy"],
  ["projectGitPolicySet", "projectGitPolicy"],
  ["remoteBranchCleanupPreview", "remoteBranchCleanup"],
  ["remoteBranchCleanupDelete", "remoteBranchCleanup"],
  ["remoteBranchDeletionPreview", "remoteBranchDeletion"],
  ["remoteBranchDeleteReviewed", "remoteBranchDeletion"],
  ["remoteProtectionPreview", "remoteProtection"],
  ["remoteProtectionSet", "remoteProtection"],
]);
