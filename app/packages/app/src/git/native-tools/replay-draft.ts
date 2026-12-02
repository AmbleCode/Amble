import {
  GitToolsOperationSchema,
  type GitReplayPreview,
  type GitReplayStep,
  type GitToolsOperation,
} from "@getpaseo/protocol/git-tools";
import type { GitReplayRememberedRow } from "./replay-drafts";
export interface GitReplayDraftRow {
  commitId: string;
  kind: GitReplayStep["kind"];
  summary: string;
  body: string;
}
export interface GitReplayDraftState {
  rows: readonly GitReplayDraftRow[];
  error: string | null;
  rewritten: number;
  dropped: number;
  edited: number;
}
function submittedStep(row: GitReplayDraftRow): GitReplayStep {
  if (row.kind === "reword" || row.kind === "squash")
    return { kind: row.kind, commitId: row.commitId, summary: row.summary, body: row.body };
  return { kind: row.kind, commitId: row.commitId };
}
export function replayDraftError(preview: GitReplayPreview, rows: readonly GitReplayDraftRow[]) {
  const eligible = new Set(preview.commits.map((commit) => commit.commitId));
  const selected = new Set(rows.map((row) => row.commitId));
  if (
    !rows.length ||
    rows.length !== eligible.size ||
    selected.size !== rows.length ||
    rows.some((row) => !eligible.has(row.commitId))
  )
    return "Every previewed commit must appear exactly once, including dropped commits.";
  let foldTarget = false;
  for (const row of rows) {
    if (row.kind === "drop") continue;
    if (row.kind === "squash" || row.kind === "fixup") {
      if (!foldTarget)
        return "Squash and Fixup need a preceding kept commit and cannot cross an Edit pause.";
    } else foldTarget = row.kind !== "edit";
  }
  const operation = {
    kind: "replayPlanSave",
    previewId: preview.previewId,
    previewToken: preview.previewToken,
    steps: rows.map(submittedStep),
  };
  if (!GitToolsOperationSchema.safeParse(operation).success)
    return "Enter a nonblank, single-line summary of up to 500 characters and a body of up to 20,000 characters.";
  if (
    new TextEncoder().encode(JSON.stringify(operation)).byteLength > preview.limits.maxEditorBytes
  )
    return "The complete plan is too large. Shorten its messages before saving.";
  return null;
}
export function replayFoldReason(rows: readonly GitReplayDraftRow[], commitId: string) {
  const index = rows.findIndex((row) => row.commitId === commitId);
  let target = false;
  for (const row of rows.slice(0, index)) {
    if (row.kind === "drop") continue;
    if (row.kind !== "squash" && row.kind !== "fixup") target = row.kind !== "edit";
  }
  return target
    ? null
    : "Squash and Fixup need a preceding kept commit and cannot cross an Edit pause.";
}
export function openGitReplayDraft(
  preview: GitReplayPreview,
  initial?: readonly GitReplayRememberedRow[],
  saveDraft?: (rows: GitReplayRememberedRow[]) => void,
) {
  let closed = false;
  const listeners = new Set<() => void>();
  let rows: GitReplayDraftRow[] = preview.commits.map((commit) => ({
    commitId: commit.commitId,
    kind: "pick",
    summary: commit.summary,
    body: "",
  }));
  if (
    initial?.length === rows.length &&
    new Set(initial.map((row) => row.oid)).size === rows.length &&
    initial.every((row) => preview.commits.some((commit) => commit.oid === row.oid))
  ) {
    rows = initial.map((row) => ({
      commitId: preview.commits.find((commit) => commit.oid === row.oid)!.commitId,
      kind: row.kind,
      summary: row.summary,
      body: row.body,
    }));
  }
  function evaluate(): GitReplayDraftState {
    const dropped = rows.filter((row) => row.kind === "drop").length;
    return {
      rows,
      error: replayDraftError(preview, rows),
      dropped,
      rewritten: rows.length - dropped,
      edited: rows.filter((row) => row.kind === "edit").length,
    };
  }
  let state = evaluate();
  function publish() {
    state = evaluate();
    saveDraft?.(
      rows.map((row) => ({
        oid: preview.commits.find((commit) => commit.commitId === row.commitId)?.oid ?? "",
        kind: row.kind,
        summary: row.summary,
        body: row.body,
      })),
    );
    for (const listener of listeners) listener();
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    edit(commitId: string, patch: Partial<Pick<GitReplayDraftRow, "kind" | "summary" | "body">>) {
      if (closed || !rows.some((row) => row.commitId === commitId)) return;
      rows = rows.map((row) => (row.commitId === commitId ? { ...row, ...patch } : row));
      publish();
    },
    move(commitId: string, direction: -1 | 1) {
      const index = rows.findIndex((row) => row.commitId === commitId);
      const target = index + direction;
      if (closed || index < 0 || target < 0 || target >= rows.length) return false;
      const next = rows.slice();
      [next[index], next[target]] = [next[target], next[index]];
      rows = next;
      publish();
      return true;
    },
    operation(exactRows: readonly GitReplayDraftRow[] = rows): GitToolsOperation | null {
      if (closed) return null;
      rows = exactRows.map((row) => ({ ...row }));
      publish();
      if (state.error) return null;
      return {
        kind: "replayPlanSave",
        previewId: preview.previewId,
        previewToken: preview.previewToken,
        steps: rows.map(submittedStep),
      };
    },
    close() {
      closed = true;
      listeners.clear();
    },
  };
}
export type GitReplayDraft = ReturnType<typeof openGitReplayDraft>;
