import { z } from "zod";
import { findOAuthService } from "../catalog.js";
import { OAUTH_ENDPOINTS, type OAuthClients } from "./clients.js";
import type { OAuthCredential, OAuthCredentialStore } from "./storage.js";

/** Access tokens are refreshed this far before the recorded expiry. */
const REFRESH_SKEW_MS = 60_000;
const MAX_RESPONSE_BYTES = 65536;
const REQUEST_TIMEOUT_MS = 15000;

/**
 * Token endpoint errors that mean this grant will not work again without the person.
 * Anything else (offline, timeout, 429, 5xx, a proxy's own page) may pass by itself.
 */
const REJECTED_GRANT_ERRORS: ReadonlySet<string> = new Set([
  "invalid_grant",
  "invalid_client",
  "unauthorized_client",
  "deleted_client",
  "interaction_required",
  "consent_required",
  "login_required",
]);

const RefreshErrorSchema = z.object({ error: z.string() });

const RefreshResponseSchema = z.object({
  access_token: z.string().min(1).max(16384),
  expires_in: z.number().finite().positive().max(86400),
  refresh_token: z.string().min(1).max(16384).optional(),
  scope: z.string().max(4096).optional(),
});

export type AccessTokenResult =
  | { status: "ok"; accessToken: string }
  | { status: "error"; code: "not_connected" | "needs_reauth" | "rate_limited" | "failed" };

export interface AccessTokenProvider {
  getAccessToken(providerId: string): Promise<AccessTokenResult>;
}

async function failureFor(response: Response): Promise<AccessTokenResult> {
  if (response.status === 401) return { status: "error", code: "needs_reauth" };
  if (response.status === 429) return { status: "error", code: "rate_limited" };
  if (response.status >= 400 && response.status < 500) {
    try {
      const parsed = RefreshErrorSchema.safeParse(JSON.parse(await boundedText(response)));
      if (parsed.success && REJECTED_GRANT_ERRORS.has(parsed.data.error))
        return { status: "error", code: "needs_reauth" };
    } catch {
      // Not an OAuth error document, so not a verdict on the grant.
    }
  }
  return { status: "error", code: "failed" };
}

async function boundedText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Exchange a stored refresh token for a new access token. Provider error bodies
 * are discarded; only the credential store and the token endpoint see the secret.
 */
async function refresh(
  options: {
    store: OAuthCredentialStore;
    clients: () => OAuthClients;
    fetchImpl: typeof fetch;
    now: () => number;
  },
  providerId: string,
  credential: OAuthCredential,
): Promise<AccessTokenResult> {
  const service = findOAuthService(providerId);
  if (!service || !credential.refreshToken) return { status: "error", code: "needs_reauth" };
  const client = options.clients()[service.family];
  if (!client) return { status: "error", code: "needs_reauth" };

  const body = new URLSearchParams({
    client_id: client.clientId,
    grant_type: "refresh_token",
    refresh_token: credential.refreshToken,
  });
  if (client.clientSecret) body.set("client_secret", client.clientSecret);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const revision = options.store.revision(providerId);
    const response = await options.fetchImpl(OAUTH_ENDPOINTS[service.family].token, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: body.toString(),
      signal: controller.signal,
    });
    if (!response.ok) return await failureFor(response);
    const parsed = RefreshResponseSchema.safeParse(
      JSON.parse(await boundedText(response)) as unknown,
    );
    if (!parsed.success) return { status: "error", code: "failed" };

    const scopes = parsed.data.scope
      ? parsed.data.scope.split(/\s+/).filter((scope) => scope.length > 0)
      : credential.scopes;
    // Disconnect or a new sign-in landed while the provider was answering; never write over it.
    if (options.store.revision(providerId) !== revision) {
      const current = options.store.read(providerId);
      if (!current) return { status: "error", code: "not_connected" };
      if (current.expiresAt - REFRESH_SKEW_MS > options.now())
        return { status: "ok", accessToken: current.accessToken };
      return { status: "error", code: "needs_reauth" };
    }
    options.store.write(providerId, {
      ...credential,
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token ?? credential.refreshToken,
      expiresAt: options.now() + parsed.data.expires_in * 1000,
      scopes,
    });
    return { status: "ok", accessToken: parsed.data.access_token };
  } catch {
    return { status: "error", code: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

export function createAccessTokenProvider(options: {
  store: OAuthCredentialStore;
  clients: () => OAuthClients;
  fetchImpl: typeof fetch;
  now: () => number;
}): AccessTokenProvider {
  return {
    async getAccessToken(providerId: string): Promise<AccessTokenResult> {
      let credential: OAuthCredential | null;
      try {
        credential = options.store.read(providerId);
      } catch {
        return { status: "error", code: "needs_reauth" };
      }
      if (!credential) return { status: "error", code: "not_connected" };
      if (credential.expiresAt - REFRESH_SKEW_MS > options.now()) {
        return { status: "ok", accessToken: credential.accessToken };
      }
      return refresh(options, providerId, credential);
    },
  };
}
