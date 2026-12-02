import Constants from "expo-constants";
import type { StoreReviewPort } from "./store-review";

type StoreReviewModule = typeof import("expo-store-review");

/**
 * Loaded on demand: F-Droid builds leave the module out (it needs Google Play's
 * review library) and binaries built before it was added do not have it.
 */
function load(): StoreReviewModule | null {
  if (Constants.expoConfig?.extra?.fdroidBuild === true) return null;
  try {
    return require("expo-store-review") as StoreReviewModule;
  } catch {
    return null;
  }
}

export const storeReview: StoreReviewPort | null = {
  isAvailable: async () => (await load()?.isAvailableAsync()) === true,
  request: async () => {
    await load()?.requestReview();
  },
};
