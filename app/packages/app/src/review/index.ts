// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export {
  buildReviewAttachmentSnapshot,
  buildReviewDraftKey,
  getReviewDraftComments,
  resetReviewDraftStore,
  useClearReviewDraft,
  useReviewAttachmentSnapshot,
  useReviewDraftComments,
  useReviewDraftStore,
  addReviewDraftComment,
  type BuildReviewDraftKeyInput,
  type ReviewDraftCommentInput,
  type ReviewDraftComment,
  type ReviewDraftMode,
  type ReviewDraftSide,
} from "./store";

export {
  getInlineReviewThreadState,
  getSplitInlineReviewThreadState,
  isInlineReviewEditorForTarget,
  type InlineReviewActions,
  type InlineReviewEditorState,
} from "./geometry";

export {
  getInlineReviewThreadViewportStyle,
  groupInlineReviewCommentsByTarget,
  InlineReviewAddButton,
  InlineReviewEditor,
  InlineReviewGutterCell,
  InlineReviewThread,
  SMALL_ACTION_HIT_SLOP,
  useInlineReviewController,
} from "./surface";

export { ReviewCommentSheet } from "./comment-sheet";

export { useReviewFeedback } from "./feedback/use-feedback";
export { ReviewFeedbackAction } from "./feedback/surface";
