import { useEffect, useRef } from "react";
import { recordPreviewFailureForRating, recordPreviewSuccessForRating } from "./record";

/** `pending` covers connecting and reconnecting; `closed` is a preview that was ended. */
export type PreviewRatingOutcome = "pending" | "live" | "failed" | "closed";

/**
 * Counts a preview once it has shown a live app and is then left without failing,
 * so the rating sheet never covers the app someone is using.
 */
export function usePreviewRating(outcome: PreviewRatingOutcome): void {
  const wasLive = useRef(false);
  useEffect(() => {
    if (outcome === "live") wasLive.current = true;
    // Leaving while it is reloading or reconnecting is not leaving a working preview.
    if (outcome === "pending") wasLive.current = false;
    if (outcome === "failed") {
      wasLive.current = false;
      recordPreviewFailureForRating();
    }
    if (outcome === "closed" && wasLive.current) {
      wasLive.current = false;
      recordPreviewSuccessForRating();
    }
  }, [outcome]);
  useEffect(
    () => () => {
      if (wasLive.current) recordPreviewSuccessForRating();
      wasLive.current = false;
    },
    [],
  );
}
