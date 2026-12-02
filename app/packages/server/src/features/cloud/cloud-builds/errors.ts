export const CLOUD_BUILD_CODES = {
  INVALID_INPUT: "CLOUD_BUILD_INVALID_INPUT",
  SCOPE_DENIED: "CLOUD_BUILD_SCOPE_DENIED",
  UNAVAILABLE: "CLOUD_BUILD_UNAVAILABLE",
  OUTPUT_CHANGED: "CLOUD_BUILD_OUTPUT_CHANGED",
  OUTPUT_DENIED: "CLOUD_BUILD_OUTPUT_DENIED",
  CAPACITY: "CLOUD_BUILD_CAPACITY",
  REVIEW_EXPIRED: "CLOUD_BUILD_REVIEW_EXPIRED",
  CONFIRMATION_REQUIRED: "CLOUD_BUILD_CONFIRMATION_REQUIRED",
  BUSY: "CLOUD_BUILD_BUSY",
  CANCELED: "CLOUD_BUILD_CANCELED",
  RESULT_UNKNOWN: "CLOUD_BUILD_RESULT_UNKNOWN",
  TRANSPORT_DENIED: "CLOUD_BUILD_TRANSPORT_DENIED",
} as const;
export type CloudBuildCode = (typeof CLOUD_BUILD_CODES)[keyof typeof CLOUD_BUILD_CODES];
const messages: Record<CloudBuildCode, string> = {
  CLOUD_BUILD_INVALID_INPUT: "Check the cloud build settings.",
  CLOUD_BUILD_SCOPE_DENIED: "Publishing access to this project or cloud account is unavailable.",
  CLOUD_BUILD_UNAVAILABLE: "Cloud hosting is unavailable. Your local build is retained.",
  CLOUD_BUILD_OUTPUT_CHANGED: "The saved build changed. Review a checked build before uploading.",
  CLOUD_BUILD_OUTPUT_DENIED:
    "This build contains files or credentials that cannot be uploaded. Create a clean deployment build.",
  CLOUD_BUILD_CAPACITY: "This build exceeds the cloud upload limits.",
  CLOUD_BUILD_REVIEW_EXPIRED: "Review this build again before uploading.",
  CLOUD_BUILD_CONFIRMATION_REQUIRED: "Confirm the reviewed upload and its access setting.",
  CLOUD_BUILD_BUSY: "A cloud upload for this app is already in progress.",
  CLOUD_BUILD_CANCELED: "The cloud upload was canceled. Your local build is retained.",
  CLOUD_BUILD_RESULT_UNKNOWN: "The cloud result is unknown. Check this upload before trying again.",
  CLOUD_BUILD_TRANSPORT_DENIED: "The cloud service response could not be verified.",
};
export class CloudBuildError extends Error {
  constructor(
    readonly code: CloudBuildCode,
    readonly requestId?: string,
  ) {
    super(messages[code]);
    this.name = "CloudBuildError";
  }
}
