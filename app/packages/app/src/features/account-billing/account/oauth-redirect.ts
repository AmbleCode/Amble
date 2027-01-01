import { Buffer } from "buffer";

export type OAuthProvider = "github" | "google" | "apple";

/** Deep-link callback registered for the app scheme (see app.config.js `scheme`). */
export const NATIVE_OAUTH_SCHEMES = [
  "lyre",
  "amble",
  "amble-foundation",
  "lyre-foundation",
] as const;
export const NATIVE_OAUTH_REDIRECT_BASE = "amble://account/callback";
export const OAUTH_FLOW_TIMEOUT_MS = 180_000;

const STATE = /^[A-Za-z0-9_-]{16,256}$/;
const CHALLENGE = /^[\w-]{43}$/;
// The authorization code is opaque. Supabase issues a UUID today, but the app
// must not break if the server changes the encoding; the state parameter is the
// binding that prevents a forged callback from signing anyone in.
// Any printable ASCII token: the value is opaque and validated by the token
// exchange. State remains the security binding.
const AUTH_CODE = /^[!-~]{8,512}$/;
const CALLBACK_EXTRA_LIMIT = 16;

export type NativeCallback = { kind: "code"; code: string } | { kind: "denied" };

export interface OAuthCallbackInput {
  state?: string;
  code?: string;
  error?: string;
}

/**
 * The native runtime's single in-flight deep-link attempt. Kept module-level so
 * the router route (`/account/callback`) and the Linking listener share one
 * settlement point. `generation` is the account epoch the waiter belongs to.
 */
export interface PendingOAuthAttempt {
  expectedState: string;
  generation: number;
  resolve(code: string): void;
  reject(error: Error): void;
  /** Provider refusal (access_denied): settle as a deliberate cancellation. */
  cancel?(): void;
  /** Any other provider error: settle as a provider failure. */
  fail?(code: string): void;
}

let pendingOAuthAttempt: PendingOAuthAttempt | null = null;

/** Register or clear the native runtime's in-flight deep-link attempt. */
export function setPendingOAuthAttempt(attempt: PendingOAuthAttempt | null): void {
  pendingOAuthAttempt = attempt;
}

/**
 * Settle a pending native OAuth attempt from the `/account/callback` route or a
 * Linking URL. With no pending attempt, a different `state`, or a code that is
 * not a plausible authorization code this is a no-op, so a forged or stale
 * callback cannot sign anyone in. Returns nothing and never echoes the input.
 */
export function submitOAuthCallback(input: OAuthCallbackInput | null | undefined): void {
  const attempt = pendingOAuthAttempt;
  if (!attempt || !input) return;
  if (typeof input.state !== "string" || input.state !== attempt.expectedState) return;
  if (typeof input.error === "string" && input.error.length > 0) {
    // Only a callback carrying our state may settle the attempt; a refusal is a
    // cancellation, any other provider error a failure.
    pendingOAuthAttempt = null;
    if (input.error === "access_denied" || input.error === "user_cancelled") attempt.cancel?.();
    else attempt.fail?.("ACCOUNT_OAUTH_PROVIDER_FAILED");
    return;
  }
  if (typeof input.code !== "string" || !AUTH_CODE.test(input.code)) return;
  pendingOAuthAttempt = null;
  attempt.resolve(input.code);
}

export function toBase64Url(bytes: Uint8Array): string {
  // The bundled `buffer` polyfill has no "base64url" encoding; derive it from base64.
  return Buffer.from(bytes)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** `redirect_to` sent to Supabase. State travels as its single query parameter. */
export function nativeRedirectUrl(state: string): string {
  if (!STATE.test(state)) throw new Error("ACCOUNT_REQUEST_INVALID");
  return `${NATIVE_OAUTH_REDIRECT_BASE}?state=${state}`;
}

export function buildAuthorizeUrl(
  projectUrl: string,
  provider: OAuthProvider,
  redirectUrl: string,
  challenge: string,
): string {
  if (!["github", "google", "apple"].includes(provider)) throw new Error("ACCOUNT_REQUEST_INVALID");
  if (!CHALLENGE.test(challenge)) throw new Error("ACCOUNT_REQUEST_INVALID");
  if (typeof redirectUrl !== "string" || redirectUrl.length > 2048)
    throw new Error("ACCOUNT_REQUEST_INVALID");
  // Build the query by hand: React Native's URL polyfill has no `search` setter,
  // so `url.search = ...` throws before the browser can open.
  const query = [
    `provider=${encodeURIComponent(provider)}`,
    `redirect_to=${encodeURIComponent(redirectUrl)}`,
    `code_challenge=${encodeURIComponent(challenge)}`,
    "code_challenge_method=s256",
  ].join("&");
  return `${projectUrl}/auth/v1/authorize?${query}`;
}

function decodeCallbackValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    // A stray percent is legal in an opaque code; keep the raw value instead of
    // rejecting an otherwise well-formed callback.
    return value;
  }
}

function fail(): never {
  throw new Error("ACCOUNT_RESPONSE_INVALID");
}

/**
 * Validate a deep-link callback against the expected redirect base and state.
 * Returns the Supabase authorization code. Never echoes the URL in the error.
 * React Native's URL polyfill cannot parse custom schemes, so parse by hand.
 */
export function parseNativeCallbackUrl(
  raw: string,
  expectedRedirectBase: string,
  expectedState: string,
): string {
  const result = readNativeCallback(raw, expectedRedirectBase, expectedState);
  if (result.kind === "denied") throw new Error("ACCOUNT_OAUTH_CANCELLED");
  return result.code;
}

/**
 * Classify a native OAuth return URL. A successful return carries the state we
 * generated and an opaque authorization code. A provider refusal arrives on the
 * same redirect with `error=access_denied`; that is a deliberate cancellation,
 * not a malformed callback. Supabase may add correlation parameters such as
 * `flow_id`, so unknown parameters are tolerated within a bounded count while
 * `state` and `code` must each appear exactly once.
 */
export function readNativeCallback(
  raw: string,
  expectedRedirectBase: string,
  expectedState: string,
): NativeCallback {
  try {
    if (typeof raw !== "string" || raw.length > 4096) fail();
    if (!STATE.test(expectedState)) fail();
    // Some providers append an empty fragment (`...#`). It carries no values, so
    // ignore it; a fragment with content is a different flow and is not accepted.
    const hash = raw.indexOf("#");
    if (hash !== -1 && raw.slice(hash + 1).length > 0) fail();
    const target = hash === -1 ? raw : raw.slice(0, hash);

    const schemeEnd = target.indexOf(":");
    const scheme = schemeEnd === -1 ? "" : target.slice(0, schemeEnd);
    if (!(NATIVE_OAUTH_SCHEMES as readonly string[]).includes(scheme)) fail();

    const afterMarker = target.slice(schemeEnd + 1);
    if (!afterMarker.startsWith("//")) fail();
    const tail = afterMarker.slice(2);

    const slash = tail.indexOf("/");
    const queryAt = tail.indexOf("?");
    if (slash === -1 || (queryAt !== -1 && queryAt < slash)) fail();
    if (tail.slice(0, slash) !== "account") fail();

    const pathAndQuery = tail.slice(slash);
    const mark = pathAndQuery.indexOf("?");
    if (mark === -1 || pathAndQuery.slice(0, mark) !== "/callback") fail();

    let code: string | undefined;
    let error: string | undefined;
    let sawState = false;
    let extras = 0;
    for (const pair of pathAndQuery.slice(mark + 1).split("&")) {
      // An empty pair (trailing or doubled &) carries nothing; a bare key has an
      // empty value. Neither is an error by itself.
      if (pair.length === 0) continue;
      const split = pair.indexOf("=");
      if (split === 0) fail();
      const key = split === -1 ? pair : pair.slice(0, split);
      if (key.length > 64) fail();
      const value = decodeCallbackValue(split === -1 ? "" : pair.slice(split + 1));
      if (value.length > 1024) fail();
      if (key === "state") {
        if (sawState || value !== expectedState) fail();
        sawState = true;
      } else if (key === "code") {
        if (code !== undefined) fail();
        code = value;
      } else if (key === "error") {
        if (error !== undefined) fail();
        error = value;
      } else if (
        key === "error_code" ||
        key === "error_description" ||
        key === "flow_id" ||
        key === "next"
      ) {
        // Provider/Supabase diagnostics and correlation only; never used to
        // settle an attempt on their own.
      } else {
        extras += 1;
        if (extras > CALLBACK_EXTRA_LIMIT) fail();
      }
    }
    // A callback that does not carry our state cannot settle the attempt, even to
    // cancel it; otherwise a forged link could abort an in-flight sign-in.
    if (!sawState) fail();
    if (error !== undefined) {
      if (error === "access_denied" || error === "user_cancelled") return { kind: "denied" };
      throw new Error("ACCOUNT_OAUTH_PROVIDER_FAILED");
    }
    if (!sawState || code === undefined || !AUTH_CODE.test(code)) fail();
    return { kind: "code", code };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "ACCOUNT_RESPONSE_INVALID" ||
        error.message === "ACCOUNT_OAUTH_PROVIDER_FAILED")
    )
      throw error;
    throw new Error("ACCOUNT_RESPONSE_INVALID", { cause: error });
  }
}

/**
 * Describe a failed native callback without exposing its secrets.
 *
 * Only structure is returned: scheme, path, parameter names, whether `state`
 * matched, and size buckets. Values (authorization codes, tokens) are never
 * included, so the result is safe to write to a diagnostic file.
 */
export function describeNativeCallback(raw: unknown, expectedState: string): string {
  if (typeof raw !== "string") return "non-string";
  const colon = raw.indexOf(":");
  const scheme =
    colon > 0
      ? raw
          .slice(0, colon)
          .replace(/[^a-z0-9-]/gi, "")
          .slice(0, 16)
      : "none";
  const afterScheme = colon > 0 ? raw.slice(colon + 1) : raw;
  const hasAuthority = afterScheme.startsWith("//");
  const rest = hasAuthority ? afterScheme.slice(2) : afterScheme;
  const queryAt = rest.indexOf("?");
  const fragmentAt = rest.indexOf("#");
  const pathEnd =
    [queryAt, fragmentAt].filter((at) => at >= 0).sort((a, b) => a - b)[0] ?? rest.length;
  const path =
    rest
      .slice(0, pathEnd)
      .replace(/[^a-z0-9/_-]/gi, "")
      .slice(0, 32) || "none";
  const query =
    queryAt >= 0 ? rest.slice(queryAt + 1, fragmentAt >= 0 ? fragmentAt : undefined) : "";
  const fragment = fragmentAt >= 0 ? rest.slice(fragmentAt + 1) : "";
  const names = (section: string) =>
    section
      ? section
          .split("&")
          .map((pair) => pair.split("=")[0] ?? "")
          .filter(Boolean)
          .map((name) => name.replace(/[^a-z0-9_]/gi, "").slice(0, 24))
          .filter(Boolean)
          .sort()
          .slice(0, 12)
          .join(",")
      : "";
  const queryNames = names(query);
  const fragmentNames = names(fragment);
  const stateValues = [...query.split("&"), ...fragment.split("&")]
    .filter((pair) => pair.startsWith("state="))
    .map((pair) => pair.slice("state=".length));
  const codeValues = [...query.split("&"), ...fragment.split("&")]
    .filter((pair) => pair.startsWith("code="))
    .map((pair) => pair.slice("code=".length));
  const charClasses = (value: string | undefined) => {
    if (value === undefined) return "none";
    const classes = new Set<string>();
    for (const char of value) {
      if (/[a-z]/i.test(char)) classes.add("alnum");
      else if (/[0-9]/.test(char)) classes.add("num");
      else if (char === "-" || char === "_") classes.add("dash");
      else if (char === ".") classes.add("dot");
      else if (char === "=" || char === "+" || char === "/") classes.add("b64");
      else if (char === "%") classes.add("percent");
      else if (char === ":") classes.add("colon");
      else if (char === " ") classes.add("space");
      else classes.add("other");
    }
    return [...classes].sort().join(",") || "empty";
  };
  const bucket = (value: string | undefined) => {
    if (value === undefined) return "none";
    if (value.length === 0) return "empty";
    if (value.length < 8) return "short";
    if (value.length <= 64) return "64";
    if (value.length <= 512) return "512";
    return "long";
  };
  return [
    `scheme=${scheme}`,
    `authority=${hasAuthority ? "yes" : "no"}`,
    `path=${path}`,
    `query=[${queryNames}]`,
    `fragment=[${fragmentNames}]`,
    `state=${stateValues.length === 0 ? "none" : stateValues.length > 1 ? "dup" : stateValues[0] === expectedState ? "match" : "mismatch"}`,
    `code=${bucket(codeValues[0])}${codeValues.length > 1 ? "/dup" : ""}`,
    `codeClass=${charClasses(codeValues[0])}`,
    `hash=${fragmentAt >= 0 ? (fragment.length > 0 ? "content" : "empty") : "none"}`,
    `len=${raw.length}`,
  ].join(" ");
}
