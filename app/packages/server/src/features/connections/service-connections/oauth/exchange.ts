import { z } from "zod";
import type { OAuthServiceDefinition } from "../catalog.js";
import { OAuthClientRejectedError, ServiceConnectionError } from "../errors.js";
import { OAUTH_ENDPOINTS, type OAuthClients } from "./clients.js";
import type { OAuthCredential } from "./storage.js";

const TokenSchema = z.object({
  access_token: z
    .string()
    .min(1)
    .max(16384)
    .regex(/^[\x21-\x7e]+$/),
  token_type: z.string().regex(/^Bearer$/i),
  refresh_token: z.string().min(1).max(16384).optional(),
  expires_in: z.number().positive().max(31536000),
  scope: z.string().max(8192).optional(),
});

/**
 * Whether an error response says the client registration itself is unusable. Only the
 * standard code and a fixed phrase are read, from a bounded body; nothing is kept.
 */
async function isClientRejection(response: Response): Promise<boolean> {
  const reader = response.body?.getReader();
  if (!reader) return false;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 4096) return false;
      chunks.push(part.value);
    }
    const body = z
      .object({ error: z.string(), error_description: z.string().optional() })
      .parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    return (
      body.error === "invalid_client" ||
      body.error === "unauthorized_client" ||
      (body.error === "invalid_request" && /client_secret/i.test(body.error_description ?? ""))
    );
  } catch {
    return false;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function exchangeOAuthToken(input: {
  service: OAuthServiceDefinition;
  client: NonNullable<OAuthClients["google"]>;
  grant: { code: string; verifier: string; redirectUri: string } | { refreshToken: string };
  signal: AbortSignal;
  fetchImpl: typeof fetch;
  now: number;
}): Promise<OAuthCredential> {
  const params = new URLSearchParams({ client_id: input.client.clientId });
  if (input.client.clientSecret) params.set("client_secret", input.client.clientSecret);
  if ("code" in input.grant) {
    params.set("grant_type", "authorization_code");
    params.set("code", input.grant.code);
    params.set("code_verifier", input.grant.verifier);
    params.set("redirect_uri", input.grant.redirectUri);
  } else {
    params.set("grant_type", "refresh_token");
    params.set("refresh_token", input.grant.refreshToken);
  }
  const signal = AbortSignal.any([input.signal, AbortSignal.timeout(15000)]);
  try {
    signal.throwIfAborted();
    const response = await input.fetchImpl(OAUTH_ENDPOINTS[input.service.family].token, {
      method: "POST",
      body: params,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      redirect: "error",
      signal,
    });
    if (!response.ok || !response.body) {
      if (!response.ok && (await isClientRejection(response))) throw new OAuthClientRejectedError();
      await response.body?.cancel().catch(() => {});
      throw new Error();
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        signal.throwIfAborted();
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 65536) throw new Error();
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    const token = TokenSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    const scopes = token.scope?.split(/\s+/).filter(Boolean) ?? [...input.service.scopes];
    const normalizeScope = (scope: string) =>
      input.service.family === "microsoft"
        ? scope.replace(/^https:\/\/graph\.microsoft\.com\//i, "").toLowerCase()
        : scope;
    if (
      !input.service.scopes.every((scope) =>
        scopes.map(normalizeScope).includes(normalizeScope(scope)),
      )
    )
      throw new Error();
    return {
      accessToken: token.access_token,
      ...(token.refresh_token ? { refreshToken: token.refresh_token } : {}),
      expiresAt: input.now + token.expires_in * 1000,
      scopes,
      connectedAt: new Date(input.now).toISOString(),
    };
  } catch (error) {
    if (error instanceof OAuthClientRejectedError) throw error;
    throw new ServiceConnectionError("CONNECTIONS_OAUTH_FAILED");
  }
}
