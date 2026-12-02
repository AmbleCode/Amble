import type { PreviewRatingOutcome } from "@/features/navigation/product-help/rating-prompt/use-preview-rating";

/** What the rating prompt may count: only a viewer that reported the app ready. */
export function viewerRatingOutcome(state: {
  error: unknown;
  viewerState: { state: string } | null;
}): PreviewRatingOutcome {
  if (state.error) return "failed";
  if (!state.viewerState) return "closed";
  if (state.viewerState.state === "ready") return "live";
  return state.viewerState.state === "loading" ? "pending" : "failed";
}

/** A connected simulator counts only once it has shown a picture. */
export function simulatorRatingOutcome(status: string, hasPicture: boolean): PreviewRatingOutcome {
  if (status === "failed" || status === "disconnected") return "failed";
  if (status === "stopped") return "closed";
  return status === "connected" && hasPicture ? "live" : "pending";
}
