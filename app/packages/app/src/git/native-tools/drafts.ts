import { emptyCommitDraft, type CommitDraft } from "./commit-model";
export function sameCommitDraft(left: CommitDraft, right: CommitDraft) {
  return left.summary === right.summary && left.body === right.body && left.amend === right.amend;
}
/** Authored session drafts survive panel movement and compact/desktop adapter remounts. */
export function createGitCommitDrafts() {
  const drafts = new Map<string, CommitDraft>();
  return {
    read(scope: string): CommitDraft {
      return { ...(drafts.get(scope) ?? emptyCommitDraft) };
    },
    save(scope: string, draft: CommitDraft) {
      if (sameCommitDraft(draft, emptyCommitDraft)) drafts.delete(scope);
      else drafts.set(scope, { ...draft });
    },
  };
}
// Local UI state, never an execution or permission service.
export const gitCommitDrafts = createGitCommitDrafts();
