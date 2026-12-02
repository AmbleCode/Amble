import { createHash, randomBytes } from "node:crypto";

/**
 * OAuth token endpoints. Portions Copyright (c) 2025 Nous Research (MIT; see
 * legal/third-party-notices.txt). Network access is injected so
 * tests never reach a provider.
 */
export type FetchLike = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export const ANTHROPIC_OAUTH_CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e";
/** platform.claude.com is the live token host; console.anthropic.com is kept as a fallback. */
export const ANTHROPIC_OAUTH_TOKEN_URLS = [
  "https://platform.claude.com/v1/oauth/token",
  "https://console.anthropic.com/v1/oauth/token",
] as const;
/** Anthropic 429s token requests whose user agent starts with `claude-code/`; the CLI uses axios. */
export const ANTHROPIC_OAUTH_USER_AGENT = "axios/1.7.9";
export const ANTHROPIC_OAUTH_REDIRECT_URI = "https://console.anthropic.com/oauth/code/callback";
export const ANTHROPIC_OAUTH_SCOPES = "org:create_api_key user:profile user:inference";
export const ANTHROPIC_AUTHORIZE_URL = "https://claude.ai/oauth/authorize";

export const CODEX_OAUTH_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
export const CODEX_OAUTH_TOKEN_URL = "https://auth.openai.com/oauth/token";
export const CODEX_ISSUER = "https://auth.openai.com";

/** OAuth `error` codes after which replaying the same refresh token can never succeed. */
const GRANT_DEAD_CODES = new Set(["invalid_grant", "invalid_token", "refresh_token_reused"]);
const CODEX_RELOGIN_CODES = new Set([
  "invalid_grant",
  "invalid_token",
  "invalid_request",
  "refresh_token_reused",
]);

export class OAuthRefreshError extends Error {
  constructor(
    readonly provider: "anthropic" | "openai-codex",
    readonly status: number,
    readonly code: string,
    message: string,
    /** The grant is dead: only a fresh login recovers. */
    readonly reloginRequired: boolean,
    /** Token-endpoint quota exhaustion: the grant is fine, retry later. */
    readonly quotaExhausted = false,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "OAuthRefreshError";
  }
}

export interface RefreshedTokens {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  /** Codex only. */
  idToken?: string;
}

function parseBody(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text || "{}");
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function formBody(values: Record<string, string>): string {
  return new URLSearchParams(values).toString();
}

/** Endpoints in order, stop on a dead grant. */
export async function refreshAnthropicOAuth(
  refreshToken: string,
  deps: { fetch: FetchLike; now?: () => number; timeoutMs?: number },
): Promise<RefreshedTokens> {
  if (!refreshToken) throw new Error("refresh_token is required");
  const now = deps.now ?? Date.now;
  const body = formBody({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: ANTHROPIC_OAUTH_CLIENT_ID,
  });
  let last: unknown;
  for (const endpoint of ANTHROPIC_OAUTH_TOKEN_URLS) {
    try {
      // Lifetimes count from the request : the computer may sleep in flight.
      const requestedAt = now();
      const response = await deps.fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": ANTHROPIC_OAUTH_USER_AGENT,
        },
        body,
        signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
      });
      const payload = parseBody(await response.text());
      if (response.status >= 200 && response.status < 300) {
        const accessToken = String(payload.access_token ?? "");
        if (!accessToken) throw new Error("Anthropic refresh response was missing access_token");
        const expiresIn = Number(payload.expires_in ?? 3600);
        return {
          accessToken,
          refreshToken: String(payload.refresh_token ?? refreshToken),
          expiresAtMs: requestedAt + expiresIn * 1000,
        };
      }
      const code = String(payload.error ?? "");
      const description = String(payload.error_description ?? "");
      const error = new OAuthRefreshError(
        "anthropic",
        response.status,
        code,
        `Anthropic token refresh failed: HTTP ${response.status} ${code || "error"}${
          description ? ` (${description})` : ""
        }`,
        (response.status === 400 || response.status === 401) && GRANT_DEAD_CODES.has(code),
      );
      last = error;
      // A dead grant is dead at every endpoint; do not replay it.
      if (error.reloginRequired) break;
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("Anthropic token refresh failed");
}

/** Refresh a Codex login and classify its failures. */
export async function refreshCodexOAuth(
  refreshToken: string,
  deps: { fetch: FetchLike; now?: () => number; timeoutMs?: number },
): Promise<RefreshedTokens & { idToken?: string }> {
  const now = deps.now ?? Date.now;
  if (!refreshToken.trim())
    throw new OAuthRefreshError(
      "openai-codex",
      0,
      "codex_auth_missing_refresh_token",
      "The Codex login has no refresh token. Sign in again.",
      true,
    );
  const requestedAt = now();
  const response = await deps.fetch(CODEX_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: formBody({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: CODEX_OAUTH_CLIENT_ID,
    }),
    signal: AbortSignal.timeout(Math.max(5_000, deps.timeoutMs ?? 20_000)),
  });
  const text = await response.text();
  if (response.status === 429) {
    // Quota on the token endpoint: the refresh token is still valid, so re-auth cannot help.
    const retryAfter = Number(response.headers.get("retry-after"));
    throw new OAuthRefreshError(
      "openai-codex",
      429,
      "codex_refresh_quota_exhausted",
      "The Codex token endpoint is rate limited. Try again later.",
      false,
      true,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    );
  }
  const payload = parseBody(text);
  if (response.status !== 200) {
    let code = "codex_refresh_failed";
    let message = `Codex token refresh failed with status ${response.status}.`;
    const err = payload.error;
    if (err && typeof err === "object") {
      const nested = (err as Record<string, unknown>).code ?? (err as Record<string, unknown>).type;
      if (typeof nested === "string" && nested.trim()) code = nested.trim();
      const nestedMessage = (err as Record<string, unknown>).message;
      if (typeof nestedMessage === "string" && nestedMessage.trim())
        message = `Codex token refresh failed: ${nestedMessage.trim()}`;
    } else if (typeof err === "string" && err.trim()) {
      code = err.trim();
      const description = payload.error_description ?? payload.message;
      if (typeof description === "string" && description.trim())
        message = `Codex token refresh failed: ${description.trim()}`;
    }
    if (code === "refresh_token_reused")
      message =
        "The Codex refresh token was already used by another client (the Codex CLI or an editor extension). Run `codex` to generate fresh tokens, then sign in again.";
    // A 401/403 from the token endpoint always means the refresh token is invalid or expired.
    const relogin =
      CODEX_RELOGIN_CODES.has(code) || response.status === 401 || response.status === 403;
    throw new OAuthRefreshError("openai-codex", response.status, code, message, relogin);
  }
  const accessToken = typeof payload.access_token === "string" ? payload.access_token.trim() : "";
  if (!accessToken)
    throw new OAuthRefreshError(
      "openai-codex",
      200,
      "codex_refresh_missing_access_token",
      "Codex token refresh response was missing access_token.",
      false,
    );
  const next = typeof payload.refresh_token === "string" ? payload.refresh_token.trim() : "";
  const expiresIn = Number(payload.expires_in);
  return {
    accessToken,
    refreshToken: next || refreshToken.trim(),
    expiresAtMs:
      Number.isFinite(expiresIn) && expiresIn > 0
        ? requestedAt + expiresIn * 1000
        : (jwtExpiryMs(accessToken) ?? 0),
    ...(typeof payload.id_token === "string" ? { idToken: payload.id_token } : {}),
  };
}

// ---- PKCE login for `auth add anthropic`  -----------

export interface AnthropicPkceStart {
  url: string;
  verifier: string;
  state: string;
}

function base64Url(buffer: Buffer): string {
  return buffer.toString("base64url");
}

export function startAnthropicPkce(): AnthropicPkceStart {
  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  const state = base64Url(randomBytes(32));
  const params = new URLSearchParams({
    code: "true",
    client_id: ANTHROPIC_OAUTH_CLIENT_ID,
    response_type: "code",
    redirect_uri: ANTHROPIC_OAUTH_REDIRECT_URI,
    scope: ANTHROPIC_OAUTH_SCOPES,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });
  return { url: `${ANTHROPIC_AUTHORIZE_URL}?${params.toString()}`, verifier, state };
}

/** Exchange the pasted `code#state` for tokens (`authorization_code` grant). */
export async function finishAnthropicPkce(
  pasted: string,
  start: AnthropicPkceStart,
  deps: { fetch: FetchLike; now?: () => number },
): Promise<RefreshedTokens & { email?: string }> {
  const [code, receivedState = start.state] = pasted.trim().split("#");
  if (!code) throw new Error("Paste the code shown after you approve the sign-in.");
  if (receivedState !== start.state)
    throw new Error("The sign-in state did not match. Start again.");
  const now = deps.now ?? Date.now;
  let last: unknown;
  for (const endpoint of ANTHROPIC_OAUTH_TOKEN_URLS) {
    try {
      const requestedAt = now();
      const response = await deps.fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": ANTHROPIC_OAUTH_USER_AGENT },
        body: JSON.stringify({
          grant_type: "authorization_code",
          client_id: ANTHROPIC_OAUTH_CLIENT_ID,
          code,
          state: receivedState,
          redirect_uri: ANTHROPIC_OAUTH_REDIRECT_URI,
          code_verifier: start.verifier,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const payload = parseBody(await response.text());
      if (response.status >= 200 && response.status < 300 && payload.access_token) {
        const email = accountEmail(payload);
        return {
          accessToken: String(payload.access_token),
          refreshToken: String(payload.refresh_token ?? ""),
          expiresAtMs: requestedAt + Number(payload.expires_in ?? 3600) * 1000,
          ...(email ? { email } : {}),
        };
      }
      last = new Error(`Anthropic sign-in failed: HTTP ${response.status}`);
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("Anthropic sign-in failed");
}

// ---- Anthropic account email -------------------------------------------------------------------

/** A GET with no body, injected like `FetchLike` so tests never reach a provider. */
export type GetLike = (
  url: string,
  init: { method: "GET"; headers: Record<string, string>; signal?: AbortSignal },
) => Promise<{ status: number; text(): Promise<string> }>;

/** Claude Code reads the signed-in account from here with the login's own access token. */
export const ANTHROPIC_PROFILE_URL = "https://api.anthropic.com/api/oauth/profile";

/**
 * The email in an Anthropic OAuth answer. Claude Code takes it from `account.email_address` in
 * the token exchange and from `account.email` in the profile.
 */
function accountEmail(payload: Record<string, unknown>): string | undefined {
  const account = payload.account;
  if (!account || typeof account !== "object") return undefined;
  for (const key of ["email_address", "email"]) {
    const value = (account as Record<string, unknown>)[key];
    if (typeof value === "string" && value.includes("@") && value.length <= 320)
      return value.trim();
  }
  return undefined;
}

/** The login's account email, or undefined when the profile cannot be read. Never throws. */
export async function fetchAnthropicAccountEmail(
  accessToken: string,
  deps: { fetch: GetLike; timeoutMs?: number },
): Promise<string | undefined> {
  try {
    const response = await deps.fetch(ANTHROPIC_PROFILE_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "anthropic-beta": "oauth-2025-04-20",
        "User-Agent": ANTHROPIC_OAUTH_USER_AGENT,
      },
      signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
    });
    if (response.status < 200 || response.status >= 300) return undefined;
    return accountEmail(parseBody(await response.text()));
  } catch {
    return undefined;
  }
}

/** The generic names the pool gives a login it could not name by email. */
export const DEFAULT_LOGIN_LABELS = {
  anthropic: "Claude login",
  "openai-codex": "Codex login",
} as const;

/** Matches a generic login name, numbered or not, so it can still be replaced by the email. */
export function defaultLoginLabelPattern(provider: keyof typeof DEFAULT_LOGIN_LABELS): RegExp {
  return new RegExp(`^${DEFAULT_LOGIN_LABELS[provider]}(?: \\d+)?$`);
}

/** `Claude login`, then `Claude login 2`, `Claude login 3`: the first name no entry uses. */
export function numberedLoginLabel(
  provider: keyof typeof DEFAULT_LOGIN_LABELS,
  taken: readonly string[],
): string {
  const base = DEFAULT_LOGIN_LABELS[provider];
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) if (!used.has(`${base} ${n}`)) return `${base} ${n}`;
}

// ---- Codex device-code login for `auth add openai-codex` ---------------------------------------

export interface CodexDeviceStart {
  deviceAuthId: string;
  userCode: string;
  verificationUrl: string;
  intervalSeconds: number;
}

export async function startCodexDeviceLogin(deps: { fetch: FetchLike }): Promise<CodexDeviceStart> {
  const response = await deps.fetch(`${CODEX_ISSUER}/api/accounts/deviceauth/usercode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: CODEX_OAUTH_CLIENT_ID }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = parseBody(await response.text());
  const userCode = String(payload.user_code ?? "");
  const deviceAuthId = String(payload.device_auth_id ?? "");
  if (response.status !== 200 || !userCode || !deviceAuthId)
    throw new Error("The Codex device sign-in could not start.");
  return {
    deviceAuthId,
    userCode,
    verificationUrl: `${CODEX_ISSUER}/codex/device`,
    intervalSeconds: Math.max(3, Number(payload.interval ?? 5) || 5),
  };
}

/** One poll. `null` while the person has not approved yet. */
export async function pollCodexDeviceLogin(
  start: CodexDeviceStart,
  deps: { fetch: FetchLike; now?: () => number },
): Promise<(RefreshedTokens & { idToken?: string }) | null> {
  const now = deps.now ?? Date.now;
  const poll = await deps.fetch(`${CODEX_ISSUER}/api/accounts/deviceauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ device_auth_id: start.deviceAuthId, user_code: start.userCode }),
    signal: AbortSignal.timeout(15_000),
  });
  if (poll.status === 403 || poll.status === 404) return null;
  const grant = parseBody(await poll.text());
  if (poll.status !== 200) throw new Error(`The Codex device sign-in failed: HTTP ${poll.status}`);
  const requestedAt = now();
  const exchange = await deps.fetch(CODEX_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formBody({
      grant_type: "authorization_code",
      code: String(grant.authorization_code ?? ""),
      redirect_uri: `${CODEX_ISSUER}/deviceauth/callback`,
      client_id: CODEX_OAUTH_CLIENT_ID,
      code_verifier: String(grant.code_verifier ?? ""),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const tokens = parseBody(await exchange.text());
  if (exchange.status !== 200 || !tokens.access_token)
    throw new Error(`The Codex token exchange failed: HTTP ${exchange.status}`);
  const expiresIn = Number(tokens.expires_in);
  const accessToken = String(tokens.access_token);
  return {
    accessToken,
    refreshToken: String(tokens.refresh_token ?? ""),
    expiresAtMs:
      Number.isFinite(expiresIn) && expiresIn > 0
        ? requestedAt + expiresIn * 1000
        : (jwtExpiryMs(accessToken) ?? 0),
    ...(typeof tokens.id_token === "string" ? { idToken: tokens.id_token } : {}),
  };
}

// ---- JWT helpers -------------------------------------------------------------------------------

export function jwtClaims(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function jwtExpiryMs(token: string): number | undefined {
  const exp = jwtClaims(token)?.exp;
  return typeof exp === "number" ? exp * 1000 : undefined;
}

/** Decoded `(chatgpt_account_id, sub)` as a non-secret identity. */
export function codexAccountFingerprint(tokens: {
  idToken?: string;
  accessToken?: string;
}): string | undefined {
  for (const token of [tokens.idToken, tokens.accessToken]) {
    if (!token) continue;
    const claims = jwtClaims(token);
    if (!claims) continue;
    const auth = (claims["https://api.openai.com/auth"] ?? {}) as Record<string, unknown>;
    const account = String(auth.chatgpt_account_id ?? claims.chatgpt_account_id ?? "");
    const subject = String(claims.sub ?? "");
    if (account || subject)
      return createHash("sha256").update(`${account}\n${subject}`).digest("hex").slice(0, 32);
  }
  return undefined;
}

/** Display label from a token: the login's email or UPN. */
export function labelFromToken(token: string): string | undefined {
  const claims = jwtClaims(token);
  if (!claims) return undefined;
  for (const key of ["email", "upn", "preferred_username"]) {
    const value = claims[key];
    if (typeof value === "string" && value.includes("@")) return value;
  }
  const profile = (claims["https://api.openai.com/profile"] ?? {}) as Record<string, unknown>;
  return typeof profile.email === "string" ? profile.email : undefined;
}
