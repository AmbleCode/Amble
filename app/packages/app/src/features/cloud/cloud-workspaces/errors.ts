import { isAmbleCloudPurchaseAvailable } from "@/features/cloud/amble-cloud";

export type CloudClientCode =
  | "WEB_ACCESS_UNAVAILABLE"
  | "CLOUD_SETUP_REQUIRED"
  | "CLOUD_AUTH_REQUIRED"
  | "CLOUD_ACCESS_DENIED"
  | "CLOUD_REQUEST_INVALID"
  | "CLOUD_CONFLICT"
  | "CLOUD_QUOTA_EXCEEDED"
  | "CLOUD_SUBSCRIPTION_REQUIRED"
  | "CLOUD_UNAVAILABLE"
  | "CLOUD_RESPONSE_INVALID"
  | "CLOUD_RESULT_UNKNOWN"
  | "CLOUD_SESSION_CHANGED";

/** Only bounded client copy reaches the UI, never provider responses or URLs. */
export class CloudClientError extends Error {
  constructor(readonly code: CloudClientCode) {
    super(code);
    this.name = "CloudClientError";
  }
}

export function cloudErrorCode(error: unknown): CloudClientCode {
  return error instanceof CloudClientError ? error.code : "CLOUD_UNAVAILABLE";
}

export function cloudErrorMessage(code: CloudClientCode): string {
  const messages: Record<CloudClientCode, string> = {
    WEB_ACCESS_UNAVAILABLE:
      "Turn on Web Access in this computer's Permissions settings to use Amble Cloud",
    CLOUD_SETUP_REQUIRED: "Cloud Computers are not configured for this installation",
    CLOUD_AUTH_REQUIRED: "Sign in to your Amble account to manage cloud computers",
    CLOUD_ACCESS_DENIED: "This account cannot manage these cloud computers",
    CLOUD_REQUEST_INVALID: "Check the cloud computer settings before continuing",
    CLOUD_CONFLICT: "The cloud computer changed. Refresh and review it again",
    CLOUD_QUOTA_EXCEEDED: "The account's cloud allowance or spending limit was reached",
    CLOUD_SUBSCRIPTION_REQUIRED: isAmbleCloudPurchaseAvailable()
      ? "Add Amble Cloud to this account to create or start cloud computers. Your existing computers and data are kept"
      : "An active Amble Cloud plan is needed to create or start cloud computers. Your existing computers and data are kept",
    CLOUD_UNAVAILABLE: "Cloud service unavailable. Check your connection and refresh",
    CLOUD_RESPONSE_INVALID: "The cloud service returned an unsupported response",
    CLOUD_RESULT_UNKNOWN: "The result is unknown. Refresh the cloud computer before trying again",
    CLOUD_SESSION_CHANGED: "Your account changed. Refresh to continue",
  };
  return `${messages[code]} (${code})`;
}

/** Wake failures name the next action, not only the failed operation. */
export function cloudWakeFailureMessage(code: CloudClientCode): string {
  const messages: Record<CloudClientCode, string> = {
    WEB_ACCESS_UNAVAILABLE:
      "Turn on Web Access in this computer's Permissions settings, then try again.",
    CLOUD_SETUP_REQUIRED: "Cloud computers are not available on this installation.",
    CLOUD_AUTH_REQUIRED: "Sign in to your Amble account, then try again.",
    CLOUD_ACCESS_DENIED:
      "This account cannot start this cloud computer. Sign in with the account that owns it, or ask the owner for access.",
    CLOUD_REQUEST_INVALID:
      "The cloud service rejected this start request. Refresh cloud computers, then try again.",
    CLOUD_CONFLICT:
      "The cloud computer changed since it was listed. Refresh cloud computers, then try again.",
    CLOUD_QUOTA_EXCEEDED:
      "The account's cloud allowance or monthly spending limit was reached. Review Cloud usage and limits below, raise the limit if needed, then try again.",
    CLOUD_SUBSCRIPTION_REQUIRED: isAmbleCloudPurchaseAvailable()
      ? "Amble Cloud is not active on this account. Add Amble Cloud in the Cloud subscription section above, then try again. Your computer and its data are kept."
      : "Amble Cloud is not active on this account, so this computer cannot start. Your computer and its data are kept.",
    CLOUD_UNAVAILABLE: "The cloud computer could not start. Check your connection, then try again.",
    CLOUD_RESPONSE_INVALID:
      "The cloud service returned an unsupported response. Refresh cloud computers, then try again.",
    CLOUD_RESULT_UNKNOWN:
      "The start result is unknown. Refresh cloud computers to see the current state, then try again.",
    CLOUD_SESSION_CHANGED: "Your account changed. Refresh cloud computers, then try again.",
  };
  return messages[code];
}
