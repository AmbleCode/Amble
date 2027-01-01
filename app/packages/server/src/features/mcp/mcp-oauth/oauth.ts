import { assertPublicHttpsUrl, type GuardedFetch, type GuardedResponse } from "./network.js";
import type { McpOauthRecord } from "./store.js";

export type McpOauthCode =
  | "MCP_OAUTH_DISCOVERY_FAILED"
  | "MCP_OAUTH_PKCE_UNSUPPORTED"
  | "MCP_OAUTH_REGISTRATION_FAILED"
  | "MCP_OAUTH_TOKEN_FAILED"
  | "MCP_OAUTH_CLIENT_REQUIRED"
  | "MCP_OAUTH_PORT_BUSY"
  | "MCP_OAUTH_PORT_INVALID"
  | "MCP_OAUTH_PRIVATE_ADDRESS";

/** Codes only. Server bodies, codes and tokens are never copied into an error. */
export class McpOauthError extends Error {
  constructor(readonly code: McpOauthCode) {
    super(code);
    this.name = "McpOauthError";
  }
}

export interface AuthorizationServerMetadata {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
  scopesSupported?: string[];
  tokenEndpointAuthMethods?: string[];
}

function json(response: GuardedResponse): Record<string, unknown> | null {
  if (response.status < 200 || response.status >= 300) return null;
  try {
    const value: unknown = JSON.parse(response.body);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 && value.length <= 2048 ? value : undefined;

/**
 * An access token becomes an `Authorization` header. Restrict it to RFC 6750 `b64token` so a
 * hostile authorization server cannot inject CR/LF or other header syntax into downstream MCP
 * clients. Refresh tokens stay opaque: they are only form values, never headers.
 */
const BEARER_TOKEN = /^[A-Za-z0-9\-._~+/]+=*$/;
const bearerToken = (value: unknown): string | undefined => {
  const token = text(value);
  return token && token.length <= 8192 && BEARER_TOKEN.test(token) ? token : undefined;
};

const normalizedUrl = (value: string): string | null => {
  try {
    return new URL(value).toString().replace(/\/$/, "");
  } catch {
    return null;
  }
};

function wellKnown(base: URL, suffix: string): string {
  const pathname = base.pathname.replace(/\/+$/, "");
  return `${base.origin}/.well-known/${suffix}${pathname === "/" ? "" : pathname}`;
}

/** The issuer the server points at, or its own origin when there is no usable metadata. */
async function discoverIssuer(
  serverUrl: string,
  fetch: GuardedFetch,
  ownerOrigin: string | undefined,
): Promise<string> {
  const server = assertPublicHttpsUrl(serverUrl, ownerOrigin);
  try {
    const resource = json(await fetch(wellKnown(server, "oauth-protected-resource")));
    // RFC 9728 section 3.3: the document must describe this resource. Ignore a document that
    // names another resource and fall back to the server's own origin as the issuer.
    const declaredResource = text(resource?.resource);
    if (
      declaredResource !== undefined &&
      normalizedUrl(declaredResource) !== normalizedUrl(serverUrl)
    )
      return server.origin;
    const first = Array.isArray(resource?.authorization_servers)
      ? text(resource.authorization_servers[0])
      : undefined;
    return first
      ? assertPublicHttpsUrl(first, ownerOrigin).toString().replace(/\/$/, "")
      : server.origin;
  } catch {
    // Servers without protected-resource metadata use their own origin as the issuer.
    return server.origin;
  }
}

/** Validates one metadata document. Null means "not usable, try the next suffix". */
function readAuthorizationServerMetadata(
  metadata: Record<string, unknown> | null,
  expectedIssuer: string,
  ownerOrigin: string | undefined,
): AuthorizationServerMetadata | null {
  if (!metadata) return null;
  const authorizationEndpoint = text(metadata.authorization_endpoint);
  const tokenEndpoint = text(metadata.token_endpoint);
  if (!authorizationEndpoint || !tokenEndpoint) return null;
  const methods = metadata.code_challenge_methods_supported;
  if (Array.isArray(methods) && !methods.includes("S256"))
    throw new McpOauthError("MCP_OAUTH_PKCE_UNSUPPORTED");
  try {
    // RFC 8414 section 3.3: the issuer in the document is the identifier the client used to
    // fetch it. A mismatch means the document belongs to another issuer, so refuse it.
    const declaredIssuer = text(metadata.issuer);
    if (
      declaredIssuer !== undefined &&
      normalizedUrl(declaredIssuer) !== normalizedUrl(expectedIssuer)
    )
      throw new McpOauthError("MCP_OAUTH_DISCOVERY_FAILED");
    assertPublicHttpsUrl(authorizationEndpoint, ownerOrigin);
    assertPublicHttpsUrl(tokenEndpoint, ownerOrigin);
    const registration = text(metadata.registration_endpoint);
    if (registration) assertPublicHttpsUrl(registration, ownerOrigin);
    return {
      issuer: expectedIssuer,
      authorizationEndpoint,
      tokenEndpoint,
      ...(registration ? { registrationEndpoint: registration } : {}),
      ...(Array.isArray(metadata.token_endpoint_auth_methods_supported)
        ? {
            tokenEndpointAuthMethods: metadata.token_endpoint_auth_methods_supported
              .filter((s): s is string => typeof s === "string")
              .slice(0, 20),
          }
        : {}),
      ...(Array.isArray(metadata.scopes_supported)
        ? {
            scopesSupported: metadata.scopes_supported
              .filter((s): s is string => typeof s === "string")
              .slice(0, 50),
          }
        : {}),
    };
  } catch {
    throw new McpOauthError("MCP_OAUTH_DISCOVERY_FAILED");
  }
}

/**
 * RFC 9728 then RFC 8414 / OIDC discovery. Every URL is public https, except on an origin the
 * owner typed and approved.
 */
export async function discoverAuthorizationServer(
  serverUrl: string,
  fetch: GuardedFetch,
  ownerOrigin?: string,
): Promise<AuthorizationServerMetadata> {
  const issuerUrl = await discoverIssuer(serverUrl, fetch, ownerOrigin);
  const issuer = new URL(issuerUrl);
  const expectedIssuer = issuerUrl.replace(/\/$/, "");
  for (const suffix of ["oauth-authorization-server", "openid-configuration"]) {
    let metadata: Record<string, unknown> | null = null;
    try {
      metadata = json(await fetch(wellKnown(issuer, suffix)));
    } catch {
      continue;
    }
    const found = readAuthorizationServerMetadata(metadata, expectedIssuer, ownerOrigin);
    if (found) return found;
  }
  throw new McpOauthError("MCP_OAUTH_DISCOVERY_FAILED");
}

export interface OauthClient {
  clientId: string;
  clientSecret?: string;
  /** How the secret is proved. Absent means it goes in the form. */
  authMethod?: "client_secret_basic";
}

/**
 * What to ask for at registration. Amble is a public client unless the server lists its methods and
 * leaves out `none`: such a server accepts the consent and then refuses the code exchange.
 * Portions of this behaviour, Apache-2.0, re-expressed here:
 * Copyright 2026 Supamaus Software Private Limited.
 */
function registrationAuthMethod(supported: string[] | undefined) {
  if (!supported || supported.includes("none")) return "none";
  if (supported.includes("client_secret_post")) return "client_secret_post";
  return supported.includes("client_secret_basic") ? "client_secret_basic" : "none";
}

/** RFC 7591 dynamic registration of a loopback client. */
export async function registerClient(
  metadata: AuthorizationServerMetadata,
  redirectUri: string,
  fetch: GuardedFetch,
): Promise<OauthClient> {
  if (!metadata.registrationEndpoint) throw new McpOauthError("MCP_OAUTH_CLIENT_REQUIRED");
  const method = registrationAuthMethod(metadata.tokenEndpointAuthMethods);
  let response: GuardedResponse;
  try {
    response = await fetch(metadata.registrationEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Amble",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: method,
      }),
    });
  } catch {
    throw new McpOauthError("MCP_OAUTH_REGISTRATION_FAILED");
  }
  const body = json(response);
  const clientId = text(body?.client_id);
  if (!clientId) throw new McpOauthError("MCP_OAUTH_REGISTRATION_FAILED");
  const clientSecret = text(body?.client_secret);
  if (method !== "none" && !clientSecret) throw new McpOauthError("MCP_OAUTH_REGISTRATION_FAILED");
  return {
    clientId,
    ...(clientSecret ? { clientSecret } : {}),
    ...(method === "client_secret_basic" ? { authMethod: method } : {}),
  };
}

export function buildAuthorizationUrl(input: {
  metadata: AuthorizationServerMetadata;
  client: OauthClient;
  redirectUri: string;
  state: string;
  challenge: string;
  resource: string;
  scope?: string;
}): string {
  const url = new URL(input.metadata.authorizationEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", input.client.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("resource", input.resource);
  if (input.scope) url.searchParams.set("scope", input.scope);
  return url.toString();
}

/** RFC 6749 section 2.3.1: both Basic credentials are form-encoded first. */
const formEncoded = (value: string) => new URLSearchParams({ v: value }).toString().slice(2);

interface TokenResult {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  scope?: string;
}

async function tokenRequest(
  endpoint: string,
  client: OauthClient,
  params: Record<string, string>,
  fetch: GuardedFetch,
  now: number,
): Promise<TokenResult> {
  const form = new URLSearchParams(params);
  form.set("client_id", client.clientId);
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
  };
  // One authentication method per request (RFC 6749 section 2.3).
  if (client.clientSecret && client.authMethod === "client_secret_basic") {
    const pair = `${formEncoded(client.clientId)}:${formEncoded(client.clientSecret)}`;
    headers.authorization = `Basic ${Buffer.from(pair).toString("base64")}`;
  } else if (client.clientSecret) form.set("client_secret", client.clientSecret);
  let response: GuardedResponse;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: form.toString(),
    });
  } catch {
    throw new McpOauthError("MCP_OAUTH_TOKEN_FAILED");
  }
  const body = json(response);
  const accessToken = bearerToken(body?.access_token);
  if (!body || !accessToken) throw new McpOauthError("MCP_OAUTH_TOKEN_FAILED");
  const type = text(body.token_type);
  if (type && type.toLowerCase() !== "bearer") throw new McpOauthError("MCP_OAUTH_TOKEN_FAILED");
  const expires = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : 0;
  return {
    accessToken,
    ...(text(body.refresh_token) ? { refreshToken: text(body.refresh_token) } : {}),
    ...(expires ? { expiresAt: now + Math.min(expires, 31_536_000) * 1000 } : {}),
    ...(text(body.scope) ? { scope: text(body.scope) } : {}),
  };
}

export function exchangeCode(input: {
  metadata: AuthorizationServerMetadata;
  client: OauthClient;
  code: string;
  verifier: string;
  redirectUri: string;
  resource: string;
  fetch: GuardedFetch;
  now: number;
}): Promise<TokenResult> {
  return tokenRequest(
    input.metadata.tokenEndpoint,
    input.client,
    {
      grant_type: "authorization_code",
      code: input.code,
      code_verifier: input.verifier,
      redirect_uri: input.redirectUri,
      resource: input.resource,
    },
    input.fetch,
    input.now,
  );
}

export async function refreshRecord(
  record: McpOauthRecord,
  fetch: GuardedFetch,
  now: number,
): Promise<McpOauthRecord> {
  if (!record.refreshToken) throw new McpOauthError("MCP_OAUTH_TOKEN_FAILED");
  const result = await tokenRequest(
    record.tokenEndpoint,
    {
      clientId: record.clientId,
      ...(record.clientSecret ? { clientSecret: record.clientSecret } : {}),
      ...(record.tokenAuthMethod ? { authMethod: record.tokenAuthMethod } : {}),
    },
    { grant_type: "refresh_token", refresh_token: record.refreshToken, resource: record.serverUrl },
    fetch,
    now,
  );
  return {
    ...record,
    accessToken: result.accessToken,
    // Servers may rotate the refresh token; otherwise keep the one we have.
    refreshToken: result.refreshToken ?? record.refreshToken,
    ...(result.expiresAt ? { expiresAt: result.expiresAt } : { expiresAt: undefined }),
    ...(result.scope ? { scope: result.scope } : {}),
  };
}

export type { TokenResult };
