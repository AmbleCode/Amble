import type { GitReplayState } from "@getpaseo/protocol/git-tools";
import type { GitReplayAction } from "./replay-actions";

type ReviewedAction = Exclude<GitReplayAction, "start" | "edit-commit" | "continue">;

export function replayConfirmation(action: ReviewedAction, operation: GitReplayState["operation"]) {
  return {
    title: `Replay ${action}`,
    message:
      "Review this saved replay action. Skipping may pause again; abort restores only what the host can verify. The recovery branch is kept.",
    acknowledgement:
      action === "abort" && operation === "rebase"
        ? "I understand commit identities or edits may be changed or abandoned."
        : null,
  };
}
