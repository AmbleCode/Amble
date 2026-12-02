/**
 * Viewer recovery classification. It maps the diagnostic code a viewer already
 * surfaced to the state the recovery notice should present, so a temporary transport
 * interruption, a confirmed revocation, an expiry and an unknown failure are not
 * collapsed into one message. It performs no I/O and owns no reconnect loop.
 */
export type ViewerRecoveryKind =
  | "interrupted"
  | "revoked"
  | "expired"
  | "access"
  | "unsupported"
  | "unavailable"
  | "launchFailed"
  | "updateRequired"
  | "unknown";

export interface ViewerRecoveryState {
  kind: ViewerRecoveryKind;
  code: string | null;
  /** A real, target-scoped reopen may be offered. */
  canReconnect: boolean;
  /** The existing invitation/enrollment path is the applicable next step. */
  showInvitation: boolean;
}

const PREVIEW_CODE_PATTERN = /\b(?:PREVIEW|E2EE|RUNTIME)_[A-Z_]+\b/;

export function extractPreviewCode(text: string | null | undefined): string | null {
  if (!text) return null;
  return text.match(PREVIEW_CODE_PATTERN)?.[0] ?? null;
}

const CLASSIFICATIONS: ReadonlyArray<
  readonly [ReadonlySet<string>, Omit<ViewerRecoveryState, "code">]
> = [
  [
    new Set([
      "PREVIEW_DISCONNECTED",
      "PREVIEW_CONNECTION_TIMEOUT",
      "PREVIEW_CLIENT_FAILED",
      "E2EE_PROTOCOL_ERROR",
      "E2EE_HANDSHAKE_TIMEOUT",
    ]),
    { kind: "interrupted", canReconnect: true, showInvitation: false },
  ],
  [
    // Update-required is update guidance, not a temporary interruption to reconnect.
    new Set(["E2EE_UPDATE_REQUIRED"]),
    { kind: "updateRequired", canReconnect: false, showInvitation: false },
  ],
  [
    new Set(["PREVIEW_ACCESS_REVOKED"]),
    { kind: "revoked", canReconnect: false, showInvitation: true },
  ],
  [
    new Set(["PREVIEW_SESSION_EXPIRED"]),
    { kind: "expired", canReconnect: false, showInvitation: true },
  ],
  [
    new Set(["PREVIEW_ACCESS_DENIED", "PREVIEW_INVITATION_INVALID"]),
    { kind: "access", canReconnect: false, showInvitation: true },
  ],
  [
    new Set(["RUNTIME_PROFILE_UNSUPPORTED"]),
    { kind: "unsupported", canReconnect: false, showInvitation: false },
  ],
  [
    new Set(["PREVIEW_HOST_UNAVAILABLE"]),
    { kind: "unavailable", canReconnect: true, showInvitation: false },
  ],
  [
    new Set([
      "PREVIEW_CLIENT_UNAVAILABLE",
      "PREVIEW_SECURE_STORAGE_UNAVAILABLE",
      "PREVIEW_PAID_REQUIRED",
    ]),
    { kind: "unavailable", canReconnect: false, showInvitation: false },
  ],
  [
    new Set([
      "PREVIEW_LAUNCH_FAILED",
      "PREVIEW_APP_STOPPED",
      "PREVIEW_STOP_FAILED",
      "PREVIEW_START_FAILED",
      "PREVIEW_BUILD_TIMEOUT",
      "PREVIEW_MISSING_ASSET",
      "PREVIEW_DEPENDENCIES_MISSING",
      "PREVIEW_ENTRY_MISSING",
      "PREVIEW_RENDER_FAILED",
    ]),
    { kind: "launchFailed", canReconnect: true, showInvitation: false },
  ],
];

const UNKNOWN_CLASSIFICATION: Omit<ViewerRecoveryState, "code"> = {
  kind: "unknown",
  canReconnect: true,
  showInvitation: false,
};

function classifyCode(code: string): Omit<ViewerRecoveryState, "code"> {
  for (const [codes, state] of CLASSIFICATIONS) {
    if (codes.has(code)) return state;
  }
  return UNKNOWN_CLASSIFICATION;
}

export interface ClassifyViewerRecoveryInput {
  /** The model's user-facing error text, e.g. "PREVIEW_DISCONNECTED · ...". */
  error?: string | null;
  /** The viewer state code when the model exposed one. */
  viewerStateCode?: string | null;
  /** The viewer state name ("loading" | "ready" | "disconnected" | "revoked" | "error"). */
  viewerState?: string | null;
}

export function classifyViewerRecovery(
  input: ClassifyViewerRecoveryInput,
): ViewerRecoveryState | null {
  // The viewer closed on purpose; that is not a recovery state.
  if (input.viewerStateCode === "PREVIEW_VIEWER_CLOSED") return null;

  const stateCode =
    extractPreviewCode(input.viewerStateCode) ?? (input.viewerStateCode?.trim() || null);
  const errorCode = extractPreviewCode(input.error);

  // The current viewer state is authoritative. A confirmed revocation or expiry from the
  // live viewer beats a stale generic error text left over from an earlier open attempt, so
  // a generic "request failed" can never be presented as a temporary interruption instead.
  if (input.viewerState === "revoked" || stateCode === "PREVIEW_ACCESS_REVOKED") {
    return { code: stateCode, ...classifyCode("PREVIEW_ACCESS_REVOKED") };
  }
  if (stateCode === "PREVIEW_SESSION_EXPIRED") {
    return { code: stateCode, ...classifyCode("PREVIEW_SESSION_EXPIRED") };
  }
  if (stateCode) return { code: stateCode, ...classifyCode(stateCode) };
  if (errorCode) return { code: errorCode, ...classifyCode(errorCode) };

  // No code: fall back to the bridge state name. A disconnected transport is an
  // interruption, never proof that access was removed.
  switch (input.viewerState) {
    case "revoked":
      return { kind: "revoked", code: null, canReconnect: false, showInvitation: true };
    case "disconnected":
      return { kind: "interrupted", code: null, canReconnect: true, showInvitation: false };
    case "error":
      return { kind: "unknown", code: null, canReconnect: true, showInvitation: false };
    default:
      return input.error
        ? { kind: "unknown", code: null, canReconnect: true, showInvitation: false }
        : null;
  }
}
