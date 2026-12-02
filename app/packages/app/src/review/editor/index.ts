// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble, 2026-10-16: compose Apache-2.0 Paseito review suggestions.
import type { ReviewableDiffTarget } from "@/utils/diff-layout";
import type { InlineReviewEditorState } from "../geometry";
import type { ReviewDraftComment } from "../state";
import {
  captureReplacementSuggestion,
  formatSuggestionBody,
  getSuggestionStatus,
  MAX_REPLACEMENT_LENGTH,
  type StructuredReviewSnapshot,
} from "@/features/review/structured-review";

export interface ReviewCommentWriter {
  saveComment: (input: {
    key: string;
    id: string | null;
    comment: Pick<ReviewDraftComment, "filePath" | "side" | "lineNumber" | "body" | "suggestion">;
  }) => void;
  deleteComment: (input: { key: string; id: string }) => void;
}

/** One editor belongs to one review draft; replacing the draft creates a fresh editor. */
export function createReviewEditor(key: string, writer: ReviewCommentWriter) {
  return buildReviewEditor(key, writer, () => {});
}

function buildReviewEditor(key: string, writer: ReviewCommentWriter, onUnused: () => void) {
  let editor: InlineReviewEditorState | null = null;
  const listeners = new Set<() => void>();
  function publish(next: InlineReviewEditorState | null) {
    editor = next;
    listeners.forEach((listener) => listener());
    if (!editor && listeners.size === 0) onUnused();
  }
  return {
    getState: () => editor,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        queueMicrotask(() => {
          if (!editor && listeners.size === 0) onUnused();
        });
      };
    },
    start: (target: ReviewableDiffTarget, snapshot?: StructuredReviewSnapshot | null) =>
      publish({
        target,
        commentId: null,
        body: "",
        ...(snapshot
          ? { reviewBinding: { scopeKey: snapshot.scopeKey, revision: snapshot.revision } }
          : {}),
      }),
    edit: (
      target: ReviewableDiffTarget,
      comment: ReviewDraftComment,
      snapshot?: StructuredReviewSnapshot | null,
    ) =>
      publish({
        target,
        commentId: comment.id,
        body: comment.suggestion?.note ?? comment.body,
        ...(snapshot
          ? { reviewBinding: { scopeKey: snapshot.scopeKey, revision: snapshot.revision } }
          : {}),
        ...(comment.suggestion
          ? {
              suggestion: {
                artifact: comment.suggestion,
                endLineInput: String(comment.suggestion.endLine),
                rangeValid: true,
              },
            }
          : {}),
      }),
    setBody: (body: string) => {
      if (editor) publish({ ...editor, body });
    },
    cancel: () => publish(null),
    suggest: (snapshot: StructuredReviewSnapshot | null) => {
      if (
        !editor ||
        editor.suggestion ||
        !snapshot ||
        editor.reviewBinding?.scopeKey !== snapshot.scopeKey ||
        editor.reviewBinding.revision !== snapshot.revision
      )
        return;
      const artifact = captureReplacementSuggestion({
        snapshot,
        filePath: editor.target.filePath,
        side: editor.target.side,
        startLine: editor.target.lineNumber,
        endLine: editor.target.lineNumber,
        replacement: editor.target.content,
        note: editor.body,
      });
      if (artifact && artifact.originalLines[0] === editor.target.content)
        publish({
          ...editor,
          suggestion: {
            artifact,
            endLineInput: String(artifact.endLine),
            rangeValid: true,
          },
        });
    },
    setReplacement: (replacement: string) => {
      if (editor?.suggestion)
        publish({
          ...editor,
          suggestion: {
            ...editor.suggestion,
            artifact: { ...editor.suggestion.artifact, replacement },
          },
        });
    },
    setEndLine: (endLineInput: string, snapshot: StructuredReviewSnapshot | null) => {
      if (!editor?.suggestion) return;
      const { artifact } = editor.suggestion;
      const endLine = /^\d+$/.test(endLineInput) ? Number(endLineInput) : NaN;
      const updated =
        getSuggestionStatus(artifact, snapshot) === "current"
          ? captureReplacementSuggestion({
              snapshot,
              filePath: artifact.filePath,
              side: artifact.side,
              startLine: artifact.startLine,
              endLine,
              replacement: artifact.replacement,
              note: editor.body,
            })
          : null;
      publish({
        ...editor,
        suggestion: { artifact: updated ?? artifact, endLineInput, rangeValid: Boolean(updated) },
      });
    },
    saveSuggestion: (snapshot: StructuredReviewSnapshot | null) => {
      if (!editor?.suggestion || !editor.suggestion.rangeValid) return;
      const artifact = { ...editor.suggestion.artifact, note: editor.body.trim() };
      if (
        artifact.replacement.length > MAX_REPLACEMENT_LENGTH ||
        (!editor.commentId && getSuggestionStatus(artifact, snapshot) !== "current")
      )
        return;
      writer.saveComment({
        key,
        id: editor.commentId,
        comment: {
          filePath: artifact.filePath,
          side: artifact.side,
          lineNumber: artifact.startLine,
          body: formatSuggestionBody(artifact.note, artifact),
          suggestion: artifact,
        },
      });
      publish(null);
    },
    save: (body: string) => {
      const trimmedBody = body.trim();
      if (!editor || editor.suggestion || !trimmedBody) return;
      writer.saveComment({
        key,
        id: editor.commentId,
        comment: {
          filePath: editor.target.filePath,
          side: editor.target.side,
          lineNumber: editor.target.lineNumber,
          body: trimmedBody,
        },
      });
      publish(null);
    },
    delete: (id: string) => {
      writer.deleteComment({ key, id });
      if (editor?.commentId === id) publish(null);
    },
  };
}

/** An open draft survives presentation remounts; each presentation owns its editor for that draft. */
export function createReviewEditorScope(writer: ReviewCommentWriter) {
  const editors = new Map<string, ReturnType<typeof createReviewEditor>>();
  return {
    forDraft(key: string, presentation: string) {
      const owner = JSON.stringify([key, presentation]);
      let model = editors.get(owner);
      if (!model) {
        const created = buildReviewEditor(key, writer, () => {
          if (editors.get(owner) === created) editors.delete(owner);
        });
        model = created;
        editors.set(owner, model);
      }
      return model;
    },
  };
}
