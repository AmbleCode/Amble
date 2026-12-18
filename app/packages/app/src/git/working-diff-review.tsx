import { useCallback } from "react";
import {
  ReplacementSuggestionSheet,
  StructuredReviewProgress,
} from "@/features/review/structured-review/ui";
import {
  useReviewDraftComments,
  useReviewDraftStore,
  type useInlineReviewController,
} from "@/review";
import type { StructuredReview } from "@/git/use-structured-review";

/** Review progress above the working diff, and the editor for a suggested replacement. */
export function WorkingDiffReview({
  isGit,
  enabled: panelEnabled,
  reviewDraftKey,
  review,
  reviewActions,
}: {
  isGit: boolean;
  enabled: boolean | undefined;
  reviewDraftKey: string;
  review: StructuredReview;
  reviewActions: ReturnType<typeof useInlineReviewController>;
}) {
  const { snapshot, unavailableReason } = review;
  const comments = useReviewDraftComments(reviewDraftKey);
  const records = useReviewDraftStore((state) =>
    snapshot ? state.progress?.[snapshot.scopeKey] : undefined,
  );
  const setFileReviewed = useReviewDraftStore((state) => state.setFileReviewed);
  const markFile = useCallback(
    (filePath: string, reviewed: boolean) => setFileReviewed({ snapshot, filePath, reviewed }),
    [setFileReviewed, snapshot],
  );
  const editor = reviewActions.suggestionEditor;
  const enabled = isGit && panelEnabled !== false;
  return (
    <>
      <StructuredReviewProgress
        key={reviewDraftKey}
        enabled={enabled}
        snapshot={snapshot}
        records={records}
        unavailableReason={unavailableReason}
        comments={comments}
        onMark={markFile}
        onEdit={reviewActions.onEditSuggestion}
        onDelete={reviewActions.onDeleteComment}
      />
      <ReplacementSuggestionSheet
        key={editor?.commentId ?? `${editor?.target.key ?? "new"}:${reviewDraftKey}`}
        enabled={enabled}
        editor={editor}
        snapshot={snapshot}
        unavailableReason={unavailableReason}
        onChangeBody={reviewActions.onChangeEditorBody}
        onChangeReplacement={reviewActions.onChangeReplacement}
        onChangeEndLine={reviewActions.onChangeSuggestionEndLine}
        onSave={reviewActions.onSaveSuggestion}
        onCancel={reviewActions.onCancelEditor}
      />
    </>
  );
}
