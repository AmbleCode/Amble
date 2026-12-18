/**
 * OAuth 2.0 device authorization (RFC 8628) for a public client: a client ID and no secret.
 * The polling rules follow GitHub CLI's device flow (github.com/cli/oauth, MIT), re-expressed here.
 */
import { assertPublicHttpsUrl, type GuardedFetch, type GuardedResponse } from "./network.js";
import { McpOauthError } from "./oauth.js";
import type { McpOauthRecord } from "./store.js";

export interface DeviceClient {
  clientId: string;
  deviceCodeEndpoint: string;
  tokenEndpoint: string;
}

/** What a person needs to finish sign-in. The device code itself stays on the host. */
export interface DevicePrompt {
  userCode: string;
  verificationUri: string;
  /** Epoch ms. */
  expiresAt: number;
}

export interface DeviceAuthorization extends DevicePrompt {
  deviceCode: string;
  intervalMs: number;
}

interface DeviceTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
}

export type DevicePollResult =
  | { kind: "tokens"; tokens: DeviceTokens }
  | { kind: "wait" }
  | { kind: "slow-down" }
  | { kind: "denied" }
  | { kind: "expired" }
  | { kind: "failed" };

const DEFAULT_INTERVAL_S = 5;
const BEARER_TOKEN = /^[A-Za-z0-9\-._~+/]+=*$/;
const FORM = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };

function body(response: GuardedResponse): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(response.body);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const text = (value: unknown, max = 2048): string | undefined =>
  typeof value === "string" && value.length > 0 && value.length <= max ? value : undefined;
const seconds = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.min(value, 31_536_000)
    : undefined;

function readTokens(value: Record<string, unknown>, now: number): DeviceTokens | null {
  const accessToken = text(value.access_token, 8192);
  if (!accessToken || !BEARER_TOKEN.test(accessToken)) return null;
  const type = text(value.token_type);
  if (type && type.toLowerCase() !== "bearer") return null;
  const refreshToken = text(value.refresh_token);
  const expires = seconds(value.expires_in);
  return {
    accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    ...(expires ? { expiresAt: now + expires * 1000 } : {}),
  };
}

export async function requestDeviceAuthorization(
  client: DeviceClient,
  fetch: GuardedFetch,
  now: number,
): Promise<DeviceAuthorization> {
  let response: GuardedResponse;
  try {
    response = await fetch(client.deviceCodeEndpoint, {
      method: "POST",
      headers: FORM,
      body: new URLSearchParams({ client_id: client.clientId }).toString(),
    });
  } catch {
    throw new McpOauthError("MCP_OAUTH_DISCOVERY_FAILED");
  }
  const value = response.status >= 200 && response.status < 300 ? body(response) : null;
  const deviceCode = text(value?.device_code);
  const userCode = text(value?.user_code, 40);
  const verificationUri = text(value?.verification_uri, 500);
  const expires = seconds(value?.expires_in);
  if (!deviceCode || !userCode || !verificationUri || !expires)
    throw new McpOauthError("MCP_OAUTH_DISCOVERY_FAILED");
  try {
    assertPublicHttpsUrl(verificationUri);
  } catch {
    throw new McpOauthError("MCP_OAUTH_DISCOVERY_FAILED");
  }
  return {
    deviceCode,
    userCode,
    verificationUri,
    expiresAt: now + expires * 1000,
    intervalMs: (seconds(value?.interval) ?? DEFAULT_INTERVAL_S) * 1000,
  };
}

/** One poll. A network failure or an unreadable answer is `wait`: the code is still good. */
export async function pollDeviceToken(
  client: DeviceClient,
  deviceCode: string,
  fetch: GuardedFetch,
  now: () => number,
): Promise<DevicePollResult> {
  let response: GuardedResponse;
  try {
    response = await fetch(client.tokenEndpoint, {
      method: "POST",
      headers: FORM,
      body: new URLSearchParams({
        client_id: client.clientId,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      }).toString(),
    });
  } catch {
    return { kind: "wait" };
  }
  if (response.status === 429) return { kind: "slow-down" };
  const value = body(response);
  if (!value || response.status >= 500) return { kind: "wait" };
  switch (text(value.error)) {
    case undefined: {
      const tokens = readTokens(value, now());
      return tokens ? { kind: "tokens", tokens } : { kind: "failed" };
    }
    case "authorization_pending":
      return { kind: "wait" };
    case "slow_down":
      return { kind: "slow-down" };
    case "access_denied":
      return { kind: "denied" };
    case "expired_token":
      return { kind: "expired" };
    default:
      return { kind: "failed" };
  }
}

/** The refresh could not be attempted or answered. The saved refresh token may still be good. */
export class DeviceRefreshUnavailable extends Error {}

const TRANSIENT_ERRORS = new Set(["slow_down", "temporarily_unavailable", "server_error"]);

/**
 * Renews a device-flow token. No secret is needed for this grant. Throws `McpOauthError` when the
 * server rejected the refresh token, and `DeviceRefreshUnavailable` for anything that may pass.
 */
export async function refreshDeviceRecord(
  record: McpOauthRecord,
  fetch: GuardedFetch,
  now: number,
): Promise<McpOauthRecord> {
  if (!record.refreshToken) throw new McpOauthError("MCP_OAUTH_TOKEN_FAILED");
  let response: GuardedResponse;
  try {
    response = await fetch(record.tokenEndpoint, {
      method: "POST",
      headers: FORM,
      body: new URLSearchParams({
        client_id: record.clientId,
        grant_type: "refresh_token",
        refresh_token: record.refreshToken,
      }).toString(),
    });
  } catch {
    throw new DeviceRefreshUnavailable();
  }
  const value = body(response);
  if (!value || response.status === 429 || response.status >= 500)
    throw new DeviceRefreshUnavailable();
  const error = text(value.error);
  if (error !== undefined) {
    if (TRANSIENT_ERRORS.has(error)) throw new DeviceRefreshUnavailable();
    throw new McpOauthError("MCP_OAUTH_TOKEN_FAILED");
  }
  const tokens = readTokens(value, now);
  if (!tokens) throw new DeviceRefreshUnavailable();
  return {
    ...record,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken ?? record.refreshToken,
    expiresAt: tokens.expiresAt,
  };
}
