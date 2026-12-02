/**
 * Foundation diagnostic-code names for the app's display layer.
 *
 * The daemon, desktop and app emit stable string codes; a code is never renamed once it
 * has crossed the wire. Some predate the descriptive standard in `docs/error-codes.md`.
 * This maps each legacy code to a descriptive successor so user-facing copy and logs can
 * name the same condition fully without changing what is emitted.
 *
 * Emit the successor in new code. `diagnosticCodeFor` normalizes an older code for
 * display, so a legacy `PREVIEW_DISCONNECTED` and a new `PREVIEW_TRANSPORT_DISCONNECTED`
 * read the same. Deliberately additive: the wire strings stay stable.
 */
export const DIAGNOSTIC_CODE_SUCCESSORS: Readonly<Record<string, string>> = {
  ACCOUNT_SUSPENDED: "ACCOUNT_STATUS_SUSPENDED",
  ACCOUNT_UNAVAILABLE: "ACCOUNT_SERVICE_UNAVAILABLE",
  BILLING_BUSY: "BILLING_OPERATION_BUSY",
  BILLING_UNAVAILABLE: "BILLING_SERVICE_UNAVAILABLE",
  BUILD_FAILED: "PROJECT_BUILD_FAILED",
  PREVIEW_DISCONNECTED: "PREVIEW_TRANSPORT_DISCONNECTED",
  STORE_UNAVAILABLE: "STORE_SERVICE_UNAVAILABLE",
  STORE_UNVERIFIED: "STORE_PURCHASE_UNVERIFIED",
  UPDATE_FAILED: "UPDATE_INSTALL_FAILED",
};

/** Normalize a code to its descriptive successor; an unknown code passes through. */
export function diagnosticCodeFor(code: string): string {
  return DIAGNOSTIC_CODE_SUCCESSORS[code] ?? code;
}
