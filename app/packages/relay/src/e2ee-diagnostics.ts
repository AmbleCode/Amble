/** Local diagnostic metadata only; never serialized into encrypted protocol messages. */
export type E2eeDiagnosticReason =
  | "version_mismatch"
  | "handshake_mismatch"
  | "decrypt_auth_failure"
  | "malformed_frame"
  | "closed_during_handshake"
  | "handshake_timeout"
  | "transport_failure"
  | "protocol_error";

export function withE2eeDiagnostic(error: unknown, reason: E2eeDiagnosticReason): Error {
  const failure = error instanceof Error ? error : new Error("E2EE_PROTOCOL_ERROR");
  return Object.assign(failure, { e2eeReason: reason });
}

export function e2eeDiagnosticReason(error: unknown): E2eeDiagnosticReason {
  if (error instanceof Error && error.message === "E2EE_UPDATE_REQUIRED") return "version_mismatch";
  if (error instanceof Error && error.message === "E2EE_HANDSHAKE_TIMEOUT")
    return "handshake_timeout";
  const reason = (error as { e2eeReason?: unknown } | null)?.e2eeReason;
  switch (reason) {
    case "version_mismatch":
    case "handshake_mismatch":
    case "decrypt_auth_failure":
    case "malformed_frame":
    case "closed_during_handshake":
    case "handshake_timeout":
    case "transport_failure":
      return reason;
    default:
      return "protocol_error";
  }
}
