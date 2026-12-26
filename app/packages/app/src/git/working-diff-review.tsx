import { ReplacementSuggestionSheet } from "@/features/review/structured-review/ui";
import type { useInlineReviewController } from "@/review";
import type { StructuredReview } from "@/git/use-structured-review";

/** The editor for a suggested replacement in the working diff. */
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
  const editor = reviewActions.suggestionEditor;
  const enabled = isGit && panelEnabled !== false;
  return (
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
  );
}
