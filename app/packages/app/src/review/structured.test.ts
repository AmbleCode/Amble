import { describe, expect, it, vi } from "vitest";
import {
  buildStructuredReviewSnapshot,
  captureReplacementSuggestion,
  currentReviewProgress,
  formatSuggestionBody,
  getSuggestionStatus,
} from "@/features/review/structured-review";
import { buildNumberedDiffHunks } from "@/utils/diff-layout";
import { createReviewEditor, createReviewEditorScope } from "./editor";
import { normalizePersistedState, serializeReviewDraftState } from "./state";
import {
  addReviewDraftComment,
  buildReviewAttachmentSnapshot,
  clearSentReviewDraftComments,
  getReviewDraftComments,
  resetReviewDraftStore,
  useReviewDraftStore,
} from "./store";

const file = {
  path: "a.ts",
  contentRevision: "b".repeat(64),
  isNew: false,
  isDeleted: false,
  additions: 1,
  deletions: 1,
  hunks: [
    {
      oldStart: 1,
      oldCount: 2,
      newStart: 1,
      newCount: 2,
      lines: [
        { type: "header" as const, content: "@@ -1,2 +1,2 @@" },
        { type: "remove" as const, content: "before();" },
        { type: "add" as const, content: " after(); " },
        { type: "context" as const, content: "done();" },
      ],
    },
  ],
};
const snapshot = buildStructuredReviewSnapshot({
  available: true,
  files: [file],
  scope: {
    serverId: "host",
    workspaceId: "workspace",
    cwd: "/repo",
    mode: "base",
    baseRef: "main",
  },
  context: { branch: "feature", revision: "a".repeat(64) },
})!;
const target = buildNumberedDiffHunks(file)[0]!.lines[2]!.newCell!;
const date = "2026-10-16T12:00:00Z";
const ordinary = {
  id: "ordinary",
  filePath: "a.ts",
  side: "new" as const,
  lineNumber: 1,
  body: "Keep this comment",
  createdAt: date,
  updatedAt: date,
};
const artifact = captureReplacementSuggestion({
  snapshot,
  filePath: "a.ts",
  side: "new",
  startLine: 1,
  endLine: 1,
  replacement: "  replacement();\n",
  note: "A review note",
})!;

describe("structured review through existing owners", () => {
  it("migrates v1/v2 drafts without manufacturing completion; invalid legacy marks are discarded", () => {
    const old = { drafts: { key: [ordinary] }, activeModesByScope: { old: "base" } };
    expect(normalizePersistedState(old)).toEqual({ drafts: old.drafts });
    expect(
      normalizePersistedState({ ...old, progress: { legacy: { "a.ts": { reviewed: true } } } }),
    ).toEqual({ drafts: old.drafts });
    const state = { drafts: { key: [{ ...ordinary, suggestion: artifact }] } };
    expect(normalizePersistedState(serializeReviewDraftState(state))).toEqual(state);
    expect(currentReviewProgress(snapshot, {}).reviewed).toBe(0);
  });
  it("exports current artifacts with ordinary comments; stale artifacts stay saved and are excluded", () => {
    const comment = {
      ...ordinary,
      id: "suggestion",
      body: formatSuggestionBody(artifact.note, artifact),
      suggestion: artifact,
    };
    const input = {
      reviewDraftKey: "key",
      cwd: "/repo",
      mode: "base" as const,
      comments: [ordinary, comment],
      diffFiles: [file],
      structuredSnapshot: snapshot,
    };
    const current = buildReviewAttachmentSnapshot(input)!;
    expect(current.commentCount).toBe(2);
    expect(current.attachment.comments[1]!.body).toContain(artifact.replacement);
    expect(current.attachment.comments[1]!.body).toContain(artifact.originalLines[0]);
    const stale = buildReviewAttachmentSnapshot({
      ...input,
      structuredSnapshot: { ...snapshot, revision: "c".repeat(64) },
    })!;
    expect(stale.attachment.comments.map((c) => c.body)).toEqual([ordinary.body]);
    expect(comment.suggestion).toEqual(artifact);
    expect(
      buildReviewAttachmentSnapshot({ ...input, comments: [comment], structuredSnapshot: null }),
    ).toBeNull();
    expect(
      buildReviewAttachmentSnapshot({ ...input, comments: [{ ...comment, lineNumber: 2 }] }),
    ).toBeNull();
  });
  it("uses existing save/edit/delete and explicit progress actions without a file or Git writer", () => {
    const saveComment = vi.fn(),
      deleteComment = vi.fn();
    const editor = createReviewEditor("key", { saveComment, deleteComment });
    editor.start(target, snapshot);
    editor.setBody("  note  ");
    editor.suggest(snapshot);
    editor.setReplacement(" \n  replacement();\n");
    editor.setEndLine("1x", snapshot);
    editor.saveSuggestion(snapshot);
    expect(saveComment).not.toHaveBeenCalled();
    editor.setEndLine("2", snapshot);
    editor.saveSuggestion(snapshot);
    expect(saveComment).toHaveBeenCalledTimes(1);
    const saved = saveComment.mock.calls[0]![0];
    expect(saved.comment.suggestion).toMatchObject({
      startLine: 1,
      endLine: 2,
      replacement: " \n  replacement();\n",
      note: "note",
    });
    expect(saved.comment.suggestion.originalLines).toEqual([" after(); ", "done();"]);
    expect(editor.getState()).toBeNull();
    editor.edit(target, { ...ordinary, id: "saved", ...saved.comment }, snapshot);
    editor.setReplacement("edited");
    editor.saveSuggestion({ ...snapshot, revision: "c".repeat(64) });
    expect(saveComment.mock.calls[1]![0].id).toBe("saved");
    expect(getSuggestionStatus(saveComment.mock.calls[1]![0].comment.suggestion, snapshot)).toBe(
      "current",
    );
    editor.delete("saved");
    expect(deleteComment).toHaveBeenCalledWith({ key: "key", id: "saved" });
  });
  it("retains a draft across presentation remounts and rejects new suggestions after revision changes", () => {
    const saveComment = vi.fn();
    const scope = createReviewEditorScope({ saveComment, deleteComment: vi.fn() });
    const editor = scope.forDraft("key", "diff");
    editor.start(target, snapshot);
    editor.setBody("draft note");
    editor.suggest(snapshot);
    editor.setReplacement("draft replacement");
    expect(scope.forDraft("key", "diff").getState()?.suggestion?.artifact.replacement).toBe(
      "draft replacement",
    );
    expect(scope.forDraft("other", "diff").getState()).toBeNull();
    editor.saveSuggestion({ ...snapshot, revision: "c".repeat(64) });
    expect(saveComment).not.toHaveBeenCalled();
    expect(editor.getState()?.body).toBe("draft note");
    editor.cancel();
    editor.start(target, snapshot);
    editor.suggest({ ...snapshot, revision: "c".repeat(64) });
    expect(editor.getState()?.suggestion).toBeUndefined();
  });
  it("preserves unsent suggestions on feedback acknowledgement and stores progress in the same owner", () => {
    resetReviewDraftStore();
    addReviewDraftComment({ key: "key", comment: ordinary });
    const saved = addReviewDraftComment({
      key: "key",
      comment: {
        ...ordinary,
        id: "suggestion",
        suggestion: artifact,
        body: formatSuggestionBody(artifact.note, artifact),
      },
    });
    const store = useReviewDraftStore.getState();
    store.setFileReviewed({ snapshot, filePath: "a.ts", reviewed: true });
    expect(
      currentReviewProgress(snapshot, useReviewDraftStore.getState().progress![snapshot.scopeKey]!)
        .reviewed,
    ).toBe(1);
    clearSentReviewDraftComments({ key: "key", comments: [ordinary] });
    expect(getReviewDraftComments("key")?.map((c) => c.id)).toEqual([saved.id]);
    store.updateComment({
      key: "key",
      id: saved.id,
      updates: { suggestion: { ...artifact, note: "changed" } },
      updatedAt: saved.updatedAt,
    });
    clearSentReviewDraftComments({ key: "key", comments: [saved] });
    expect(getReviewDraftComments("key")).toHaveLength(1);
    store.setFileReviewed({ snapshot: null, filePath: "a.ts", reviewed: false });
    expect(
      currentReviewProgress(snapshot, useReviewDraftStore.getState().progress![snapshot.scopeKey]!)
        .reviewed,
    ).toBe(1);
    resetReviewDraftStore();
  });
});
