export interface StoreReviewPort {
  isAvailable(): Promise<boolean>;
  request(): Promise<void>;
}

/** Web and desktop have no store rating sheet. */
export const storeReview: StoreReviewPort | null = null;
