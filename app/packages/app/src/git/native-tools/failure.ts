import type { GitToolsOperation } from "@getpaseo/protocol/git-tools";

const reasons: Record<string, string> = {
  GIT_TOOLS_METADATA_LIMIT:
    "Git metadata is too large to scan safely. On the selected computer, run `git maintenance run` in this repository (or move large tool data out of its .git folder), then retry.",
  GIT_TOOLS_BRANCH_PROTECTED:
    "This local branch is protected. Ask the Owner to review its protection before deleting or renaming it.",
  GIT_TOOLS_BRANCH_PROTECTION_UNKNOWN:
    "This local branch needs an explicit unprotected decision from the Owner before deletion or renaming.",
  GIT_TOOLS_PROJECT_POLICY_STALE:
    "Local branch protection changed. Inspect it again before another change.",
  GIT_TOOLS_PROJECT_POLICY_UNAVAILABLE:
    "Local branch protection is unavailable. Verify the selected computer and project, then inspect again.",
  GIT_TOOLS_SETTINGS_DENIED:
    "Repository settings are not available with this project's current access.",
  GIT_TOOLS_SETTINGS_METADATA_DENIED:
    "Repository settings are not available with this project's current access.",
  GIT_TOOLS_SETTINGS_STALE: "Repository settings changed. Refresh and review this change again.",
  GIT_TOOLS_SETTINGS_VALUE_UNAVAILABLE:
    "This repository-local value is ambiguous or invalid and cannot be changed here.",
  GIT_TOOLS_SUBMODULE_STALE_SELECTION:
    "Submodule details changed. Refresh and review this checkout again.",
  GIT_TOOLS_SUBMODULE_NOT_INITIALIZED:
    "This submodule is not initialized. Local checkout cannot initialize it.",
  GIT_TOOLS_SUBMODULE_DIRTY:
    "Preserve the submodule's uncommitted changes and resolve index conflicts before checking out a commit.",
  GIT_TOOLS_SUBMODULE_TARGET_UNAVAILABLE:
    "The selected commit is not available locally in this submodule.",
  GIT_TOOLS_SUBMODULE_RECURSION_UNAVAILABLE: "Recursive submodule checkout is unavailable here.",
  GIT_TOOLS_SUBMODULE_METADATA_DENIED:
    "Submodule metadata is not available with this project's current access.",
  GIT_TOOLS_SUBMODULE_INVALID_OBSERVATION:
    "Submodule details are inconsistent. Refresh before reviewing a checkout.",
  GIT_TOOLS_SUBMODULE_INVALID_CONFIG:
    "The submodule configuration cannot be read safely. Inspect it before continuing.",
  GIT_TOOLS_STALE_WORKTREES: "Worktree details changed. Refresh and review this lock change again.",
  GIT_TOOLS_INVALID_WORKTREE_METADATA:
    "Worktree registration metadata is unavailable or inconsistent. Inspect it through workspace management.",
  GIT_TOOLS_WORKTREE_NOT_LINKED: "Only registered linked worktrees support lock changes here.",
  GIT_TOOLS_WORKTREE_ALREADY_LOCKED:
    "Worktree details changed. Refresh and review this lock change again.",
  GIT_TOOLS_WORKTREE_NOT_LOCKED:
    "Worktree details changed. Refresh and review this lock change again.",
  GIT_TOOLS_STASH_PROJECTION_UNAVAILABLE:
    "The current stash entries cannot be represented safely. Refresh and review explicit entries before continuing.",
  GIT_TOOLS_OBJECT_UNAVAILABLE:
    "This stash object is no longer available. Refresh the stash list or inspect a new recovery scan.",
  GIT_TOOLS_NOT_STASH_SHAPED: "This object is not a supported stash. Choose another object.",
  GIT_TOOLS_STASH_COMPONENT_ABSENT: "This stash does not contain that component.",
  GIT_TOOLS_STALE_STASH_SCAN:
    "This recovery scan changed or expired. Inspect a fresh scan before recovering.",
  GIT_TOOLS_INVALID_CURSOR: "This page cursor is no longer valid. Start a fresh scan.",
  GIT_TOOLS_INVALID_STASH_CANDIDATE:
    "This candidate is not eligible in the current scan. Inspect a fresh scan.",
  GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED:
    "The recovery result is unknown. Refresh and inspect stash membership before trying again.",
  GIT_TOOLS_STALE_DIFF: "This diff changed. Refresh and review it before selecting lines again.",
  GIT_TOOLS_INVALID_LINE:
    "The selected lines no longer match this diff. Refresh and select them again.",
  GIT_TOOLS_PATCH_TOO_LARGE: "This selection is too large to apply. Select fewer changed lines.",
  GIT_TOOLS_LINE_UNSUPPORTED:
    "Line operations are unavailable for this diff. Use a supported file-level action.",
  GIT_TOOLS_UNMERGED_PATH:
    "Line selection and discard are unavailable for conflicted files. Open the file to resolve it.",
  GIT_TOOLS_CONFIRM_REQUIRED: "Review and confirm this destructive operation before retrying.",
  GIT_TOOLS_OWNER_REQUIRED:
    "Only people with Full Access can manage remotes or fetch with native Git tools.",
  GIT_TOOLS_DENIED:
    "Access to this repository is denied. Check the selected computer's project access.",
  DEVELOPER_ACCESS_DENIED:
    "Access to this repository is denied. Check the selected computer's project access.",
  PERMISSION_DENIED:
    "Access to this repository is denied. Check the selected computer's project access.",
  GIT_TOOLS_STALE_STATE:
    "The repository changed. Refresh and review the current state before retrying.",
  GIT_TOOLS_REPOSITORY_CHANGED:
    "The repository changed during the read. Refresh to load a consistent snapshot.",
  GIT_TOOLS_WORKSPACE_CHANGED:
    "This workspace changed. Refresh and verify the selected workspace before retrying.",
  GIT_TOOLS_CLEAN_TREE_REQUIRED:
    "Commit or stash unfinished changes before starting this operation.",
  GIT_TOOLS_UNRESOLVED_CONFLICTS: "Resolve and stage every conflict before continuing.",
  GIT_TOOLS_CONTINUE_REQUIRED:
    "Use Continue for the current Git operation instead of creating an ordinary commit.",
  GIT_TOOLS_NOTHING_STAGED: "Stage at least one file before committing.",
  GIT_TOOLS_OUTPUT_LIMIT:
    "The repository output is too large for this view. Use a smaller file selection or the existing Changes view.",
  GIT_TOOLS_NO_MATCHING_OPERATION:
    "The Git operation has changed or already finished. Refresh before continuing.",
  GIT_TOOLS_ROOT_REQUIRED:
    "This workspace must use the approved repository root to run native Git tools.",
  GIT_TOOLS_HOST_UPDATE_REQUIRED: "This computer's Amble needs an update to use native Git tools.",
  GIT_TOOLS_MAINLINE_REQUIRED: "Select a mainline parent before replaying this merge commit.",
  GIT_TOOLS_INVALID_MAINLINE: "Choose one of this merge commit's actual parents.",
  GIT_TOOLS_PATH_DENIED:
    "This file cannot be viewed or staged with this project's current access. Choose another file or check the computer's project access.",
};
function localPolicyReason(
  code: string | undefined,
  operationKind: GitToolsOperation["kind"] | undefined,
) {
  if (code === "GIT_TOOLS_OWNER_REQUIRED" && operationKind === "projectGitPolicySet")
    return "Only people with Full Access can manage local branch protection.";
  if (
    code === "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" &&
    operationKind === "projectGitPolicySet"
  )
    return "The protection change result is unknown. Inspect local protection before another change.";
  if (
    code === "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" &&
    (operationKind === "branchDelete" || operationKind === "branchRename")
  )
    return "The branch change result is unknown. Refresh and inspect local branches before another change.";
  return code ? reasons[code] : undefined;
}
export function gitToolsFailure(
  error: unknown,
  read = false,
  operationKind?: GitToolsOperation["kind"],
) {
  let code: string | undefined;
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string")
    code = error.code;
  else if (error instanceof Error)
    code = error.message.match(
      /\b(?:GIT_TOOLS_[A-Z_]{1,80}|DEVELOPER_ACCESS_DENIED|PERMISSION_DENIED)\b/u,
    )?.[0];
  let reason = localPolicyReason(code, operationKind);
  if (code === "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" && operationKind === "submoduleCheckout")
    reason = "The checkout result is unknown. Inspect the submodule before trying again.";
  if (
    code === "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" &&
    operationKind === "remoteBranchDeleteReviewed"
  )
    reason = "Inspect this remote branch again before another deletion.";
  if (
    code === "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" &&
    operationKind === "repositorySettingSet"
  )
    reason =
      "The setting change result is unknown. Inspect fresh repository settings before another change.";
  let message =
    "GIT_TOOLS_OPERATION_FAILED: The operation failed or its result is unknown. Refresh and inspect the repository before retrying.";
  if (read)
    message =
      "GIT_TOOLS_READ_FAILED: Repository data could not be refreshed. Retry when connected.";
  if (reason) message = `${code}: ${reason}`;
  return {
    code,
    submoduleMetadataDenied: code === "GIT_TOOLS_SUBMODULE_METADATA_DENIED",
    settingsMetadataDenied:
      code === "GIT_TOOLS_SETTINGS_METADATA_DENIED" || code === "GIT_TOOLS_SETTINGS_DENIED",
    staleSelection: code === "GIT_TOOLS_STALE_DIFF" || code === "GIT_TOOLS_INVALID_LINE",
    lineUnsupported: code === "GIT_TOOLS_LINE_UNSUPPORTED",
    denied: ["GIT_TOOLS_DENIED", "DEVELOPER_ACCESS_DENIED", "PERMISSION_DENIED"].includes(
      code ?? "",
    ),
    deniedFile: code === "GIT_TOOLS_PATH_DENIED",
    message,
  };
}
