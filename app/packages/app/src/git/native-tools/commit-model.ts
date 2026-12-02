/** Manual commits never stage files; the host commits the existing index only. */
export interface CommitDraft {
  summary: string;
  body: string;
  amend: boolean;
}

export interface CommitContext {
  head: string | null;
  stagedCount: number;
  conflictCount: number;
  operation: string | null;
  available: boolean;
  pending: boolean;
}

export const emptyCommitDraft: CommitDraft = { summary: "", body: "", amend: false };

export function commitDraftError(draft: CommitDraft, context: CommitContext): string | null {
  if (!context.available) return "Connect to a computer that supports native Git tools.";
  if (context.pending) return "A repository operation is running.";
  if (context.conflictCount) return "Resolve and stage all conflicts before committing.";
  if (context.operation) return "Finish or abort the current Git operation first.";
  if (!draft.summary.trim()) return "Enter a commit summary.";
  if (/[\r\n]/u.test(draft.summary) || draft.summary.includes("\u0000"))
    return "The summary must be one line without null characters.";
  if (draft.summary.length > 500 || draft.body.length > 20000 || draft.body.includes("\u0000"))
    return "The commit message is too long or contains null characters.";
  if (draft.amend && !context.head) return "There is no commit to amend.";
  if (!draft.amend && !context.stagedCount) return "Stage at least one file before committing.";
  return null;
}

/** Preserve the exact edited message; validation must not submit a prior valid value. */
export function manualCommitMessage(draft: CommitDraft): string {
  return draft.body ? `${draft.summary}\n\n${draft.body}` : draft.summary;
}

export function commitScopeKey(serverId: string, workspaceId: string): string {
  return JSON.stringify([serverId, workspaceId]);
}
