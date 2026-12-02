/**
 * Failures from the saved/paired Studio connection service.
 *
 * Every message is fixed text chosen here. Raw transport text, exception
 * messages, socket close reasons, credentials, credential hashes, pairing codes
 * and absolute paths never reach a message, a log, metadata or a webview. The
 * host's own diagnostic token is preserved in `details.hostCode` when it is a
 * bare uppercase token, and the person's own saved label and host id are allowed
 * because those are values they chose and typed.
 */
export type StudioConnectionErrorCode =
  /** The person-supplied pairing text or grant was not a usable owner offer. */
  | "AMBLE_STUDIO_CONNECTION_INVALID_INPUT"
  /** Saved metadata was unreadable, of an unknown version, or not ours. */
  | "AMBLE_STUDIO_CONNECTION_METADATA_INVALID"
  /** The VS Code workspace is untrusted. Opening a panel grants nothing. */
  | "AMBLE_STUDIO_CONNECTION_UNTRUSTED"
  /** No saved record with that id. */
  | "AMBLE_STUDIO_CONNECTION_NOT_FOUND"
  /** SecretStorage held no credential for this record. */
  | "AMBLE_STUDIO_CONNECTION_CREDENTIAL_MISSING"
  /** A learned or supplied route did not match the saved host id and public key. */
  | "AMBLE_STUDIO_CONNECTION_IDENTITY_DENIED"
  /** The operation needs a permission this record was never granted. */
  | "AMBLE_STUDIO_CONNECTION_SCOPE_DENIED"
  /** The host refused admission for this credential. */
  | "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED"
  /** The saved record described a host that is no longer reachable. */
  | "AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE"
  /** Another open for this record is already in flight. */
  | "AMBLE_STUDIO_CONNECTION_BUSY"
  /** The service was disposed; a disposed service opens and saves nothing. */
  | "AMBLE_STUDIO_CONNECTION_DISPOSED";

export interface StudioConnectionErrorDetails {
  readonly operation?: "save" | "open" | "probe" | "learn" | "forget";
  /** Saved record id, when one was resolved. */
  readonly recordId?: string;
  /** Bare uppercase diagnostic token from the host or owner router. */
  readonly hostCode?: string;
  /** Permissions this record was actually granted, for a scope denial. */
  readonly grantedPermissions?: readonly string[];
  /** Permission the operation required. */
  readonly requiredPermission?: string;
}

/** Accepts only a bare uppercase diagnostic token. Anything else is dropped. */
export function sanitizeHostCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^[A-Z][A-Z0-9_]{1,63}$/.test(trimmed) ? trimmed : undefined;
}

/** Last-resort extraction of a bare token from unstructured owner-router text. */
export function sanitizeHostCodeFromText(text: string): string | undefined {
  const match = /\b([A-Z][A-Z0-9_]{3,63})\b/.exec(text);
  return match?.[1];
}

const MESSAGES: Record<StudioConnectionErrorCode, string> = {
  AMBLE_STUDIO_CONNECTION_INVALID_INPUT:
    "That pairing code or link is not an Amble host invitation.",
  AMBLE_STUDIO_CONNECTION_METADATA_INVALID:
    "The saved Amble host list could not be read. Remove the affected host and add it again.",
  AMBLE_STUDIO_CONNECTION_UNTRUSTED: "Trust this workspace before connecting to an Amble host.",
  AMBLE_STUDIO_CONNECTION_NOT_FOUND: "That Amble host is no longer saved.",
  AMBLE_STUDIO_CONNECTION_CREDENTIAL_MISSING:
    "This Amble host has no saved credential. Connect to it again to save one.",
  AMBLE_STUDIO_CONNECTION_IDENTITY_DENIED:
    "That route does not belong to the saved Amble host. Its host identity did not match.",
  AMBLE_STUDIO_CONNECTION_SCOPE_DENIED:
    "This Amble host was not granted the access that step needs.",
  AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED:
    "The Amble host refused this credential. Pair with the host again or ask its owner to re-approve.",
  AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE:
    "That Amble host could not be reached on any saved route.",
  AMBLE_STUDIO_CONNECTION_BUSY: "A connection to this Amble host is already opening.",
  AMBLE_STUDIO_CONNECTION_DISPOSED: "The saved Amble host service is closed.",
};

export class StudioConnectionError extends Error {
  readonly details: StudioConnectionErrorDetails;

  constructor(
    readonly code: StudioConnectionErrorCode,
    message: string,
    details: StudioConnectionErrorDetails = {},
  ) {
    super(message);
    this.name = "StudioConnectionError";
    this.details = details;
  }
}

export function studioConnectionError(
  code: StudioConnectionErrorCode,
  details: StudioConnectionErrorDetails = {},
): StudioConnectionError {
  return new StudioConnectionError(code, MESSAGES[code], details);
}
