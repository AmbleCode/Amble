import type { RepositorySettingKey, RepositorySettingProblem } from "./settings-selection";

export const repositorySettingLabels: Record<RepositorySettingKey, string> = {
  "user.name": "Commit author name",
  "user.email": "Commit author email",
  "core.autocrlf": "Line ending conversion",
  "core.safecrlf": "Line ending safety",
  "init.defaultBranch": "Default branch for new repositories",
};
export const settingsInspectAgain = "Inspect fresh repository settings before another change.";
export function repositorySettingProblemLabel(problem: RepositorySettingProblem | null) {
  if (!problem) return null;
  const labels: Record<RepositorySettingProblem, string> = {
    stale: "Repository settings changed. Refresh and review this change again.",
    expired: "This settings observation expired. Refresh before reviewing a change.",
    unavailable: "This repository-local value is ambiguous or invalid and cannot be changed here.",
    "worktree-unavailable":
      "Worktree settings could not be observed safely. Editing is unavailable.",
    invalid:
      "Enter a valid value for this setting, or explicitly remove the repository-local value.",
    unchanged: "Choose a different value or remove the repository-local setting.",
  };
  return labels[problem];
}
