export type PreviewEnrollmentStage =
  | "unknown"
  | "invitation-validate"
  | "transport-open"
  | "host-exchange"
  | "identity-proof"
  | "response-validate"
  | "local-save";

export type PreviewEnrollmentCode =
  | "PAIRING_IDENTITY_DENIED"
  | "PAIRING_IDENTITY_REQUIRED"
  | "PAIRING_IDENTITY_STORAGE_UNAVAILABLE"
  | "PAIRING_LIMIT_REACHED"
  | "PREVIEW_ACCESS_DENIED"
  | "PREVIEW_CLIENT_UNAVAILABLE"
  | "PREVIEW_CONNECTION_TIMEOUT"
  | "PREVIEW_DISCONNECTED"
  | "PREVIEW_INVITATION_INVALID"
  | "PREVIEW_RESPONSE_INVALID"
  | "PREVIEW_STORAGE_WRITE_FAILED"
  | "PREVIEW_PAIRING_FAILED";

const knownCodes = new Set<PreviewEnrollmentCode>([
  "PAIRING_IDENTITY_DENIED",
  "PAIRING_IDENTITY_REQUIRED",
  "PAIRING_IDENTITY_STORAGE_UNAVAILABLE",
  "PAIRING_LIMIT_REACHED",
  "PREVIEW_ACCESS_DENIED",
  "PREVIEW_CLIENT_UNAVAILABLE",
  "PREVIEW_CONNECTION_TIMEOUT",
  "PREVIEW_DISCONNECTED",
  "PREVIEW_INVITATION_INVALID",
  "PREVIEW_RESPONSE_INVALID",
  "PREVIEW_STORAGE_WRITE_FAILED",
]);

/** Carries only locally enumerated facts; never keeps a raw transport error as cause. */
export class PreviewEnrollmentFailure extends Error {
  readonly name = "PreviewEnrollmentFailure";

  constructor(
    readonly stage: PreviewEnrollmentStage,
    readonly code: PreviewEnrollmentCode,
  ) {
    super(code);
  }
}

export function enrollmentFailure(
  stage: PreviewEnrollmentStage,
  error: unknown,
): PreviewEnrollmentFailure {
  if (error instanceof PreviewEnrollmentFailure) return error;
  const message = error instanceof Error ? error.message : "";
  const code = knownCodes.has(message as PreviewEnrollmentCode)
    ? (message as PreviewEnrollmentCode)
    : "PREVIEW_PAIRING_FAILED";
  return new PreviewEnrollmentFailure(stage, code);
}

export function previewEnrollmentDiagnostic(error: unknown): PreviewEnrollmentFailure {
  return error instanceof PreviewEnrollmentFailure
    ? error
    : new PreviewEnrollmentFailure("unknown", "PREVIEW_PAIRING_FAILED");
}
