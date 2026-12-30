export const COMPUTER_USE_ERROR_CODES = [
  "COMPUTER_USE_DISABLED",
  "COMPUTER_USE_UNSUPPORTED_OS",
  "COMPUTER_USE_AGENT_NOT_ALLOWED",
  "COMPUTER_USE_APP_NOT_ALLOWED",
  "COMPUTER_USE_APP_NOT_RUNNING",
  "COMPUTER_USE_APP_PROTECTED",
  "COMPUTER_USE_APP_IDENTITY_UNAVAILABLE",
  "COMPUTER_USE_INPUT_INVALID",
  "COMPUTER_USE_HELPER_UNAVAILABLE",
  "COMPUTER_USE_CALL_FAILED",
  "COMPUTER_USE_TIMEOUT",
  "COMPUTER_USE_STOPPED",
  "COMPUTER_USE_APPROVAL_PENDING",
] as const;

export type ComputerUseErrorCode = (typeof COMPUTER_USE_ERROR_CODES)[number];

/**
 * A refusal or failure the model may act on. `code` is stable; `message` is
 * redacted before it crosses back to the provider.
 */
export class ComputerUseError extends Error {
  constructor(
    readonly code: ComputerUseErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ComputerUseError";
  }
}

export function isComputerUseError(value: unknown): value is ComputerUseError {
  return value instanceof ComputerUseError;
}
