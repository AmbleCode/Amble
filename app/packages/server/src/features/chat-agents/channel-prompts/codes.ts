/**
 * Diagnostic codes for in-chat prompts. The same strings live in
 * `packages/protocol/src/errors.ts` (checked by `codes.test.ts`). A code is the whole record of a
 * failure: it never carries the typed code, a token, a user id or platform text.
 */
export const CHANNEL_CODE_DIAGNOSTICS = {
  approvalDenied: "CHANNEL_CODE_APPROVAL_DENIED",
  approvalDetailFailed: "CHANNEL_CODE_APPROVAL_DETAIL_FAILED",
  authorMismatch: "CHANNEL_CODE_AUTHOR_MISMATCH",
  fillFailed: "CHANNEL_CODE_FILL_FAILED",
  inputRejected: "CHANNEL_CODE_INPUT_REJECTED",
  messageDeleteFailed: "CHANNEL_CODE_MESSAGE_DELETE_FAILED",
  platformFailed: "CHANNEL_CODE_PLATFORM_FAILED",
  promptBusy: "CHANNEL_CODE_PROMPT_BUSY",
  promptCancelled: "CHANNEL_CODE_PROMPT_CANCELLED",
  promptExpired: "CHANNEL_CODE_PROMPT_EXPIRED",
  promptSendFailed: "CHANNEL_CODE_PROMPT_SEND_FAILED",
  promptUnavailable: "CHANNEL_CODE_PROMPT_UNAVAILABLE",
  requestEnded: "CHANNEL_CODE_REQUEST_ENDED",
  senderNotAllowed: "CHANNEL_CODE_SENDER_NOT_ALLOWED",
} as const;

export type ChannelCodeDiagnostic =
  (typeof CHANNEL_CODE_DIAGNOSTICS)[keyof typeof CHANNEL_CODE_DIAGNOSTICS];
