export const CLOUD_REVIEW_CODES = {
  INVALID: "CLOUD_REVIEW_INVALID",
  DENIED: "CLOUD_REVIEW_DENIED",
  CLOSED: "CLOUD_REVIEW_CLOSED",
  UNAVAILABLE: "CLOUD_REVIEW_UNAVAILABLE",
  TOO_MANY: "CLOUD_REVIEW_TOO_MANY",
} as const;

export type CloudReviewCode = (typeof CLOUD_REVIEW_CODES)[keyof typeof CLOUD_REVIEW_CODES];

const messages: Record<CloudReviewCode, string> = {
  CLOUD_REVIEW_INVALID: "The cloud file review request is invalid.",
  CLOUD_REVIEW_DENIED: "Cloud file review is not authorized for this computer.",
  CLOUD_REVIEW_CLOSED: "The cloud computer was closed or its access was revoked.",
  CLOUD_REVIEW_UNAVAILABLE: "The cloud computer is not running, so its files cannot be reviewed.",
  CLOUD_REVIEW_TOO_MANY: "Too many files were requested. Select fewer files.",
};

/** `reason` is a bounded, non-secret tag the HTTP route may surface to the account owner. */
export class CloudReviewError extends Error {
  constructor(
    readonly code: CloudReviewCode,
    readonly reason?: "stopped" | "pending" | "unreachable" | "no_baseline" | "state_unknown",
  ) {
    super(messages[code]);
    this.name = "CloudReviewError";
  }
}
