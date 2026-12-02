import { describeConnectionFailure, type ConnectionFailure } from "@/utils/connection-failure";

/**
 * A pairing refusal reduced to a bounded code and its actionable sentence. The
 * admission chain wraps codes in IPC and validation messages, so the code is read
 * from the message text. A failure with no bounded code becomes the generic
 * pairing code rather than raw error text.
 */
export function describePairingFailure(error: unknown): ConnectionFailure {
  const failure = describeConnectionFailure(error instanceof Error ? error.message : String(error));
  const code =
    failure && failure.code !== "CONNECTION_FAILED" ? failure.code : "PAIRING_REQUEST_FAILED";
  return describeConnectionFailure(code) ?? { code, message: "The computer could not be paired." };
}
