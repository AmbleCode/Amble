import { createHash, randomBytes } from "node:crypto";

const PROJECT = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MAX_RESPONSE = 65_536;
const MAX_FAILURE = 2048;
export type AuthProvider = "apple" | "google" | "github";
export type AuthFailureCode =
  | "ACCOUNT_SETUP_REQUIRED"
  | "ACCOUNT_AUTH_FAILED"
  | "ACCOUNT_PASSWORD_INCORRECT"
  | "ACCOUNT_EMAIL_UNCONFIRMED"
  | "ACCOUNT_PASSWORD_NOT_SET"
  | "ACCOUNT_PASSWORD_INVALID"
  | "ACCOUNT_RATE_LIMITED"
  | "ACCOUNT_SERVER_CONFLICT"
  | "ACCOUNT_UNAVAILABLE";
export class AuthClientError extends Error {
  constructor(readonly code: AuthFailureCode = "ACCOUNT_AUTH_FAILED") {
    super(`${code}: Account request could not be completed.`);
    this.name = "AuthClientError";
  }
}
export interface AuthSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: number;
  readonly user: Readonly<{
    id: string;
    email: string | null;
    provider?: AuthProvider | "email" | null;
  }>;
}

const METHODS = ["apple", "google", "github", "email"] as const;
const EMAIL_AMR = new Set<unknown>(["password", "otp", "magiclink", "email/signup"]);

/** How this session signed in, from its access token's `amr` claim. Display only, never authority. */
function sessionAmr(accessToken: string): "email" | "oauth" | null {
  try {
    const payload = Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8");
    const { amr } = JSON.parse(payload) as { amr?: Array<{ method?: unknown }> };
    if (amr?.some((entry) => EMAIL_AMR.has(entry?.method))) return "email";
    return amr?.some((entry) => entry?.method === "oauth") ? "oauth" : null;
  } catch {
    return null;
  }
}

/** The method of a restored session; the same rules as the app's `linkedSignInMethod`. */
function restoredProvider(
  metadata: { provider?: unknown; providers?: unknown } | null,
  accessToken: string,
) {
  const amr = sessionAmr(accessToken);
  if (amr === "email") return "email" as const;
  let method = metadata?.provider;
  const providers = Array.isArray(metadata?.providers) ? metadata.providers : null;
  if (providers && providers.length !== 1) {
    const oauth = providers.filter((provider) => provider !== "email");
    method = amr === "oauth" && oauth.length === 1 ? oauth[0] : null;
  }
  return METHODS.find((known) => known === method) ?? null;
}
export interface SupabaseAuthClient {
  hostOwnership(
    hostIds: string[],
    accessToken: string,
    signal: AbortSignal,
  ): Promise<Array<{ hostId: string; ownership: "owned" | "foreign" | "unclaimed" }>>;
  claimHost?(hostId: string, accessToken: string, signal: AbortSignal): Promise<unknown>;
  /** Existing account-scoped Apple status reconciliation; never an entitlement lease. */
  reconcileAppleSubscription?(
    accessToken: string,
    signal: AbortSignal,
  ): Promise<{
    scope: "account";
    status: "free" | "active" | "ending" | "expired";
    verified: boolean;
    expiresAt: number | null;
  }>;
  readonly projectUrl: string;
  requestEmail(
    email: string,
    signal: AbortSignal,
    pkce?: { redirectUrl: string; challenge: string },
  ): Promise<void>;
  signInWithPassword(
    email: string,
    password: string,
    signal: AbortSignal,
    onIssuedToken?: (token: string) => Promise<void>,
  ): Promise<AuthSession>;
  verifyEmail(
    email: string,
    token: string,
    signal: AbortSignal,
    onIssuedToken?: (token: string) => Promise<void>,
  ): Promise<AuthSession>;
  authorizeUrl(provider: AuthProvider, redirectUrl: string, challenge: string): string;
  exchange(
    code: string,
    verifier: string,
    signal: AbortSignal,
    onIssuedToken?: (token: string) => Promise<void>,
  ): Promise<AuthSession>;
  refresh(
    token: string,
    signal: AbortSignal,
    onIssuedToken?: (token: string) => Promise<void>,
  ): Promise<AuthSession>;
  logout(accessToken: string, signal: AbortSignal): Promise<void>;
}

function fail(): never {
  throw new AuthClientError();
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail();
  return value as Record<string, unknown>;
}
function credential(value: unknown, max: number): string {
  if (
    typeof value !== "string" ||
    !value.length ||
    value.length > max ||
    !/^[\x21-\x7e]+$/.test(value)
  )
    fail();
  return value;
}
function emailAddress(value: unknown): string {
  if (typeof value !== "string" || value.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    fail();
  return value;
}
function publicKey(value: string): boolean {
  if (typeof value !== "string") return false;
  if (/^sb_publishable_[a-zA-Z0-9_-]{16,256}$/.test(value)) return true;
  if (value.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value)) return false;
  try {
    return (
      object(JSON.parse(Buffer.from(value.split(".")[1]!, "base64url").toString("utf8"))).role ===
      "anon"
    );
  } catch {
    return false;
  }
}

/** Only trusted HTTPS or literal-loopback callback receivers are supported by this prerequisite. */
export function validateAuthRedirect(value: string): string {
  try {
    if (typeof value !== "string" || value.length > 2048) fail();
    const url = new URL(value);
    if (
      url.username ||
      url.password ||
      url.hash ||
      !(
        url.protocol === "https:" ||
        (url.protocol === "http:" && ["127.0.0.1", "[::1]"].includes(url.hostname))
      )
    )
      fail();
    return url.href;
  } catch {
    throw new AuthClientError();
  }
}
export function createAuthPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

async function discardResponse(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}
/** Read only the bounded machine refusal code from a rejected response body. */
async function readFailureCode(response: Response): Promise<string | null> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_FAILURE) return null;
      chunks.push(value);
    }
    const payload = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      error_code?: unknown;
      message?: unknown;
    } | null;
    // GoTrue reports a lowercase `error_code`; a PostgREST RPC `raise exception`
    // arrives as an uppercase machine `message`. Read either, never free text.
    const errorCode = payload?.error_code;
    if (typeof errorCode === "string" && /^[a-z][a-z0-9_]{2,63}$/.test(errorCode)) return errorCode;
    const message = payload?.message;
    return typeof message === "string" && /^[A-Z][A-Z0-9_]{2,63}$/.test(message) ? message : null;
  } catch {
    return null;
  } finally {
    await reader?.cancel().catch(() => undefined);
  }
}
interface ResponseFailure {
  status: number;
  errorCode: string | null;
}
async function readResponse(
  response: Response,
  signal: AbortSignal,
  onFailure?: (failure: ResponseFailure) => never,
): Promise<unknown> {
  if (response.redirected || !response.ok || signal.aborted) {
    // Only callers that map a server refusal read the error body; every other
    // caller keeps the original fail-fast path. The callback runs outside the
    // body-read catch so its own bounded error survives, and the body is always
    // released before the refusal leaves this function.
    try {
      if (onFailure && !response.redirected && !signal.aborted)
        onFailure({ status: response.status, errorCode: await readFailureCode(response) });
    } finally {
      await discardResponse(response);
    }
    fail();
  }
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const abort = () => {
    void reader?.cancel().catch(() => undefined);
  };
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (response.status === 204) return null;
    if (!/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) fail();
    reader = response.body?.getReader();
    if (!reader) fail();
    signal.addEventListener("abort", abort, { once: true });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) fail();
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return fail();
  } finally {
    signal.removeEventListener("abort", abort);
    if (reader) await reader.cancel().catch(() => undefined);
    else await discardResponse(response);
  }
}

/**
 * Supabase reports a machine `error_code` for a refused password grant. Only the
 * password-relevant codes map, so the controller can name the failure without
 * surfacing backend text. `user_not_found` shares the incorrect-credentials code
 * to avoid account enumeration.
 */
const PASSWORD_FAILURE_CODES: Record<string, AuthFailureCode> = {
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

function passwordFailure(failure: ResponseFailure): never {
  const mapped = failure.errorCode ? PASSWORD_FAILURE_CODES[failure.errorCode] : undefined;
  if (mapped) throw new AuthClientError(mapped);
  if (failure.status === 429) throw new AuthClientError("ACCOUNT_RATE_LIMITED");
  if (failure.status === 400 || failure.status === 401 || failure.status === 403)
    throw new AuthClientError("ACCOUNT_PASSWORD_INCORRECT");
  throw new AuthClientError("ACCOUNT_UNAVAILABLE");
}

/**
 * A host-claim RPC refusal. A capacity refusal is the server's `ACCOUNT_SERVER_CONFLICT`
 * (raised when the account already holds its tier's live host leases); every other
 * refusal keeps the existing sign-in failure so no backend text is surfaced.
 */
function hostClaimFailure(failure: ResponseFailure): never {
  if (failure.errorCode === "ACCOUNT_SERVER_CONFLICT")
    throw new AuthClientError("ACCOUNT_SERVER_CONFLICT");
  fail();
}

export function createSupabaseAuthClient(
  config: { projectUrl: string; publishableKey: string },
  dependencies: { fetch?: typeof fetch; now?: () => number; timeoutMs?: number } = {},
): SupabaseAuthClient {
  if (
    typeof config.projectUrl !== "string" ||
    !PROJECT.test(config.projectUrl) ||
    !publicKey(config.publishableKey)
  )
    throw new AuthClientError("ACCOUNT_SETUP_REQUIRED");
  const projectUrl = config.projectUrl;
  const key = config.publishableKey;
  const request = dependencies.fetch ?? fetch;
  const now = dependencies.now ?? Date.now;
  const timeoutMs = dependencies.timeoutMs ?? 10_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000)
    throw new AuthClientError("ACCOUNT_SETUP_REQUIRED");
  const CLAIM_V2_ABSENT_MS = 30 * 60_000;
  let claimV2AbsentUntil = 0;
  async function call(
    path: string,
    body: unknown,
    signal: AbortSignal,
    accessToken?: string,
    scope: "/auth/v1" | "/rest/v1/rpc" | "/functions/v1" = "/auth/v1",
    onFailure?: (failure: ResponseFailure) => never,
  ): Promise<unknown> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, timeoutMs);
    let onAbort: () => void = () => undefined;
    try {
      if (signal.aborted) controller.abort();
      if (controller.signal.aborted) throw new AuthClientError("ACCOUNT_UNAVAILABLE");
      const interrupted = new Promise<never>((_, reject) => {
        onAbort = () => reject(new AuthClientError("ACCOUNT_UNAVAILABLE"));
        controller.signal.addEventListener("abort", onAbort, { once: true });
        if (controller.signal.aborted) onAbort();
      });
      const operation = async () => {
        const response = await request(`${projectUrl}${scope}${path}`, {
          method: body === undefined ? "GET" : "POST",
          headers: {
            apikey: key,
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: controller.signal,
          redirect: "error",
          credentials: "omit",
          cache: "no-store",
        });
        if (controller.signal.aborted) {
          await discardResponse(response);
          throw new AuthClientError("ACCOUNT_UNAVAILABLE");
        }
        if (response.url && response.url !== `${projectUrl}${scope}${path}`) {
          await discardResponse(response);
          fail();
        }
        return readResponse(response, controller.signal, onFailure);
      };
      return await Promise.race([operation(), interrupted]);
    } catch (error) {
      throw new AuthClientError(
        error instanceof AuthClientError ? error.code : "ACCOUNT_UNAVAILABLE",
      );
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", onAbort);
    }
  }
  async function session(
    path: string,
    body: unknown,
    signal: AbortSignal,
    onFailure?: (failure: ResponseFailure) => never,
    onIssuedToken?: (token: string) => Promise<void>,
  ): Promise<AuthSession> {
    const data = object(await call(path, body, signal, undefined, "/auth/v1", onFailure));
    const accessToken = credential(data.access_token, 16384);
    const refreshToken = credential(data.refresh_token, 8192);
    if (
      data.token_type !== "bearer" ||
      typeof data.expires_in !== "number" ||
      !Number.isSafeInteger(data.expires_in) ||
      data.expires_in < 1 ||
      data.expires_in > 86400
    )
      fail();
    const claimed = object(data.user);
    if (typeof claimed.id !== "string" || !UUID.test(claimed.id)) fail();
    // Save the Auth-issued refresh token before the separate identity request.
    // A temporary /user failure can then retry without another login. This
    // token alone never marks the account connected or grants host authority.
    if (onIssuedToken) await onIssuedToken(refreshToken);
    // Confirm identity at Auth rather than deriving an owner from a decoded JWT or email.
    const user = object(await call("/user", undefined, signal, accessToken));
    if (typeof user.id !== "string" || !UUID.test(user.id) || user.id !== claimed.id) fail();
    const email = user.email == null ? null : emailAddress(user.email);
    const metadata = user.app_metadata as { provider?: unknown; providers?: unknown } | null;
    // A sign-in made now records its own method; this names a restored session that has none.
    const provider = restoredProvider(metadata, accessToken);
    return Object.freeze({
      accessToken,
      refreshToken,
      expiresAt: now() + data.expires_in * 1000,
      user: Object.freeze({ id: user.id, email, ...(provider ? { provider } : {}) }),
    });
  }
  return {
    projectUrl,
    async hostOwnership(hostIds, accessToken, signal) {
      if (
        !Array.isArray(hostIds) ||
        hostIds.length < 1 ||
        hostIds.length > 64 ||
        hostIds.some((id) => typeof id !== "string" || !UUID.test(id)) ||
        new Set(hostIds.map((id) => id.toLowerCase())).size !== hostIds.length
      )
        fail();
      credential(accessToken, 16384);
      const result = await call(
        "/amble_account_host_ownership",
        { p_host_ids: hostIds },
        signal,
        accessToken,
        "/rest/v1/rpc",
      );
      if (!Array.isArray(result) || result.length !== hostIds.length) fail();
      return hostIds.map((hostId, index) => {
        const entry = object(result[index]);
        if (
          Object.keys(entry).some((field) => !["hostId", "ownership"].includes(field)) ||
          entry.hostId !== hostId.toLowerCase() ||
          (entry.ownership !== "owned" &&
            entry.ownership !== "foreign" &&
            entry.ownership !== "unclaimed")
        )
          fail();
        return {
          hostId: entry.hostId as string,
          ownership: entry.ownership as "owned" | "foreign" | "unclaimed",
        };
      });
    },
    async claimHost(hostId, accessToken, signal) {
      if (!UUID.test(hostId)) fail();
      credential(accessToken, 16384);
      const body = { p_host_id: hostId, p_action: "claim" };
      // ADR 0142: the v2 RPC issues the ten-minute account lease; the original name keeps issuing
      // 90 seconds for previous-release clients. A service without v2 (or a refusal other than
      // "function not found") never silently downgrades: only a genuine 404 falls back, and the
      // miss is cached so an old service is not probed on every renewal.
      if (now() >= claimV2AbsentUntil) {
        let absent = false;
        try {
          return await call(
            "/amble_server_connection_v2",
            body,
            signal,
            accessToken,
            "/rest/v1/rpc",
            (failure) => {
              if (failure.status === 404) absent = true;
              return hostClaimFailure(failure);
            },
          );
        } catch (error) {
          if (!absent) throw error;
          // COMPAT(serverConnectionV2): added in 0.2.0, remove after the 90 second lease is retired.
          claimV2AbsentUntil = now() + CLAIM_V2_ABSENT_MS;
        }
      }
      return call(
        "/amble_server_connection",
        body,
        signal,
        accessToken,
        "/rest/v1/rpc",
        hostClaimFailure,
      );
    },
    async reconcileAppleSubscription(accessToken, signal) {
      credential(accessToken, 16384);
      const result = object(
        await call(
          "/amble-mobile-subscriptions",
          { action: "status", store: "apple" },
          signal,
          accessToken,
          "/functions/v1",
        ),
      );
      const status = result.status;
      if (
        result.scope !== "account" ||
        Object.keys(result).some(
          (field) => !["scope", "status", "verified", "expiresAt"].includes(field),
        ) ||
        (status !== "free" && status !== "active" && status !== "ending" && status !== "expired")
      )
        fail();
      if (status === "free") {
        if (result.verified !== undefined || result.expiresAt !== undefined) fail();
        return { scope: "account", status, verified: false, expiresAt: null };
      }
      if (
        typeof result.verified !== "boolean" ||
        typeof result.expiresAt !== "number" ||
        !Number.isSafeInteger(result.expiresAt) ||
        result.expiresAt <= 0
      )
        fail();
      return { scope: "account", status, verified: result.verified, expiresAt: result.expiresAt };
    },
    async requestEmail(email, signal, pkce) {
      const body: Record<string, unknown> = { email: emailAddress(email), create_user: true };
      let path = "/otp";
      if (pkce) {
        if (typeof pkce.challenge !== "string" || !/^[\w-]{43}$/.test(pkce.challenge)) fail();
        path += `?redirect_to=${encodeURIComponent(validateAuthRedirect(pkce.redirectUrl))}`;
        body.code_challenge = pkce.challenge;
        body.code_challenge_method = "s256";
      }
      await call(path, body, signal);
    },
    async verifyEmail(email, token, signal, onIssuedToken) {
      if (typeof token !== "string" || !/^\d{6,10}$/.test(token)) fail();
      return session(
        "/verify",
        { email: emailAddress(email), token, type: "email" },
        signal,
        undefined,
        onIssuedToken,
      );
    },
    async signInWithPassword(email, password, signal, onIssuedToken) {
      if (typeof password !== "string" || !password.length || password.length > 1024)
        throw new AuthClientError("ACCOUNT_PASSWORD_INVALID");
      return session(
        "/token?grant_type=password",
        { email: emailAddress(email), password },
        signal,
        passwordFailure,
        onIssuedToken,
      );
    },
    authorizeUrl(provider, redirectUrl, challenge) {
      if (
        !["apple", "google", "github"].includes(provider) ||
        typeof challenge !== "string" ||
        !/^[\w-]{43}$/.test(challenge)
      )
        fail();
      const url = new URL(`${projectUrl}/auth/v1/authorize`);
      url.search = new URLSearchParams({
        provider,
        redirect_to: validateAuthRedirect(redirectUrl),
        code_challenge: challenge,
        code_challenge_method: "s256",
      }).toString();
      return url.href;
    },
    async exchange(code, verifier, signal, onIssuedToken) {
      if (
        typeof code !== "string" ||
        !UUID.test(code) ||
        typeof verifier !== "string" ||
        !/^[a-zA-Z0-9._~-]{43,128}$/.test(verifier)
      )
        fail();
      return session(
        "/token?grant_type=pkce",
        { auth_code: code, code_verifier: verifier },
        signal,
        undefined,
        onIssuedToken,
      );
    },
    async refresh(token, signal, onIssuedToken) {
      return session(
        "/token?grant_type=refresh_token",
        { refresh_token: credential(token, 8192) },
        signal,
        undefined,
        onIssuedToken,
      );
    },
    async logout(accessToken, signal) {
      await call("/logout?scope=local", {}, signal, credential(accessToken, 16384));
    },
  };
}
