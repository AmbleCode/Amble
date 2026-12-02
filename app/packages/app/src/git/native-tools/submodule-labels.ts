import type { GitSubmoduleSelectionProblem, GitSubmoduleTarget } from "./submodule-selection";

const problems: Record<GitSubmoduleSelectionProblem, string> = {
  "index-conflicted": "Resolve the parent index conflict before checking out this submodule.",
  "checkout-absent": "This submodule is not initialized. Local checkout cannot initialize it.",
  "checkout-unavailable": "This submodule checkout is unavailable for this project.",
  "working-changes": "Preserve the submodule's uncommitted changes before checking out a commit.",
  "current-commit-unavailable": "The submodule's current commit is unavailable.",
  "target-unavailable": "This observation has no eligible commit for that target.",
  "stale-selection": "Submodule details changed. Refresh and review this checkout again.",
};
export function submoduleProblemMessage(problem: GitSubmoduleSelectionProblem | null) {
  return problem ? problems[problem] : null;
}
export function submoduleCheckoutTitle(target: GitSubmoduleTarget) {
  return target === "recorded" ? "Check out recorded commit" : "Check out index commit";
}

export const submoduleInspectAgain =
  "Inspect fresh submodule details before trying this checkout again.";
