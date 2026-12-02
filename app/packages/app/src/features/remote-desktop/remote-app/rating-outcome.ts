import type { PreviewRatingOutcome } from "@/features/navigation/product-help/rating-prompt/use-preview-rating";
import type { RemoteAppStatus } from "./status";

export function remoteAppRatingOutcome(status: RemoteAppStatus): PreviewRatingOutcome {
  if (status.phase === "ready") return "live";
  return status.phase === "error" ? "failed" : "pending";
}
