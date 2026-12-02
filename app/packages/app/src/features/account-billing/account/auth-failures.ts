/**
 * Bounded diagnostics for password sign-in. Supabase Auth reports a machine
 * `error_code`; password-relevant codes map to distinct account codes so the UI
 * can explain the failure without surfacing backend text. `user_not_found` maps
 * to the same code as `invalid_credentials` to avoid account enumeration.
 */
const PASSWORD_ERROR_CODES: Record<string, string> = {
  invalid_credentials: "ACCOUNT_PASSWORD_INCORRECT",
  user_not_found: "ACCOUNT_PASSWORD_INCORRECT",
  email_not_confirmed: "ACCOUNT_EMAIL_UNCONFIRMED",
  no_password: "ACCOUNT_PASSWORD_NOT_SET",
  password_not_set: "ACCOUNT_PASSWORD_NOT_SET",
  weak_password: "ACCOUNT_PASSWORD_INVALID",
  over_request_rate_limit: "ACCOUNT_RATE_LIMITED",
  over_email_send_rate_limit: "ACCOUNT_RATE_LIMITED",
  too_many_requests: "ACCOUNT_RATE_LIMITED",
};

const BOUNDED_CODE = /^[A-Z][A-Z0-9_]{2,63}$/;
const SERVER_CODE = /^[a-z][a-z0-9_]{2,63}$/;

/** The bounded code already carried by an error, or null. Never reads objects. */
export function boundedAccountCode(error: unknown): string | null {
  const message = error instanceof Error && typeof error.message === "string" ? error.message : "";
  return BOUNDED_CODE.test(message) ? message : null;
}

/**
 * Translate a failed password token request into a distinct bounded error.
 * An error that already carries a bounded code (validation, cancellation,
 * response shape) passes through unchanged.
 */
export function passwordAuthFailure(error: unknown): Error {
  const failure = error as { status?: unknown; errorCode?: unknown } | null;
  const serverCode = typeof failure?.errorCode === "string" ? failure.errorCode : "";
  const mapped = SERVER_CODE.test(serverCode) ? PASSWORD_ERROR_CODES[serverCode] : undefined;
  if (mapped) return new Error(mapped);
  const status = typeof failure?.status === "number" ? failure.status : undefined;
  if (status === 429) return new Error("ACCOUNT_RATE_LIMITED");
  if (status === 400 || status === 401 || status === 403)
    return new Error("ACCOUNT_PASSWORD_INCORRECT");
  // A local validation or response-shape failure must survive unchanged; only the
  // generic auth failure is replaced.
  const bounded = boundedAccountCode(error);
  if (bounded && bounded !== "ACCOUNT_REQUEST_FAILED") return error as Error;
  if (status === undefined) return new Error("ACCOUNT_NETWORK_UNAVAILABLE");
  return new Error("ACCOUNT_REQUEST_FAILED");
}
