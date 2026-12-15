import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { resolveAppVersion } from "@/utils/app-version";
import { createRatingPrompt } from "./policy";
import { storeReview } from "./store-review";

const STORAGE_KEY = "@amble:rating-prompt";

const prompt = storeReview
  ? createRatingPrompt({
      version: resolveAppVersion,
      now: Date.now,
      isAppActive: () => AppState.currentState === "active",
      read: () => AsyncStorage.getItem(STORAGE_KEY),
      write: (value) => AsyncStorage.setItem(STORAGE_KEY, value),
      isAvailable: storeReview.isAvailable,
      request: storeReview.request,
    })
  : null;

void prompt?.start();

/** A failed agent turn holds the next ask back. Agent turns never ask for a rating. */
export function recordAgentAttentionForRating(reason: "finished" | "error" | "permission"): void {
  if (reason === "error") prompt?.failed();
}

export function recordPreviewSuccessForRating(): void {
  void prompt?.previewSucceeded();
}

export function recordPreviewFailureForRating(): void {
  prompt?.failed();
}
