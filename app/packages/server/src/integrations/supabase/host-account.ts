/**
 * Headless host account client.
 *
 * A daemon that runs without the desktop main process (Docker, server, homelab)
 * can hold its own account credential supplied at launch. This module signs in
 * with that account, refreshes the short-lived access token and reads the
 * server-verified host lease from `lyre_server_connection` — the same value the
 * desktop main process delivers over local IPC.
 *
 * The credential and tokens stay inside this process. They never cross the
 * WebSocket protocol, are never logged and are never exposed to a client. The
 * daemon still resolves its tier from the server response, so a caller cannot
 * invent a paid plan.
 */
import { z } from "zod";
import { ACCOUNT_LEASE_MAX_AHEAD_MS } from "../../features/pairing/account-access/index.js";

export const HOST_ACCOUNT_SETUP_REQUIRED = "HOST_ACCOUNT_SETUP_REQUIRED";
export const HOST_ACCOUNT_AUTH_REQUIRED = "HOST_ACCOUNT_AUTH_REQUIRED";
export const HOST_ACCOUNT_REQUEST_INVALID = "HOST_ACCOUNT_REQUEST_INVALID";
export const HOST_ACCOUNT_UNAVAILABLE = "HOST_ACCOUNT_UNAVAILABLE";

export interface HostAccountConfiguration {
  projectUrl: string;
  publishableKey: string;
  email: string;
  password: string;
}

export interface HostAccountTokens {
  access: string;
  refresh: string;
  /** Epoch millis when the access token lapses. */
  accessExpiresAt: number;
  /**
   * The account subject (`auth.users.id`) the token belongs to. The managed-AI
   * lease function is keyed by account subject, so the headless host installs
   * this alongside the bearer to request a credential.
   */
  subject: string;
}

export type HostAccountTier = "free" | "premium" | "business" | "ai";

export interface HostAccountPlan {
  tier: HostAccountTier;
  expiresAt: string;
  membershipExpiresAt: string | null;
}

const TokensSchema = z.object({
  access_token: z.string().min(20).max(8192),
  // Supabase can issue short opaque refresh tokens (observed 12 chars), not the long
  // JWT an earlier bound assumed. A high minimum rejected valid tokens as malformed and
  // made the headless host fail closed to Free with HOST_ACCOUNT_AUTH_REQUIRED.
  refresh_token: z.string().min(8).max(8192),
  expires_in: z.number().finite().positive().max(86400),
  user: z.object({ id: z.string().uuid() }),
});

const PlanSchema = z.object({
  // COMPAT(proTierId): Amble Pro travels as `ai`; newer services may send `pro`.
  tier: z
    .enum(["free", "premium", "business", "ai", "pro"])
    .transform((tier): HostAccountTier => (tier === "pro" ? "ai" : tier)),
  // The tier's concurrent host capacity. It replaces the retired one-active-server
  // literal `1`; each host of an account holds its own lease.
  serverLimit: z.number().int().min(1),
  expiresAt: z.string(),
  membershipExpiresAt: z.string().nullable().optional(),
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The RPC issues ten minutes (90 seconds on a previous service); this is the furthest ahead a lease may be dated. */
const MAX_LEASE_AHEAD_MS = ACCOUNT_LEASE_MAX_AHEAD_MS;
const SERVER_CONNECTION_V2_ABSENT_MS = 30 * 60_000;

function validateConfiguration(config: HostAccountConfiguration): void {
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]{16,512}$/.test(config.publishableKey);
  if (config.publishableKey.startsWith("eyJ") && config.publishableKey.length <= 8192) {
    try {
      const parts = config.publishableKey.split(".");
      publicKey =
        parts.length === 3 &&
        JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")).role === "anon";
    } catch {
      publicKey = false;
    }
  }
  if (
    !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.projectUrl) ||
    !publicKey ||
    typeof config.email !== "string" ||
    config.email.length > 320 ||
    !EMAIL.test(config.email) ||
    typeof config.password !== "string" ||
    config.password.length < 1 ||
    config.password.length > 1024
  )
    throw new Error(HOST_ACCOUNT_SETUP_REQUIRED);
}

interface JsonResponse {
  status: number;
  ok: boolean;
  value: unknown;
}

function unavailable(): never {
  throw new Error(HOST_ACCOUNT_UNAVAILABLE);
}

async function postJson(
  fetcher: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  limitBytes: number,
): Promise<JsonResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  timer.unref?.();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetcher(url, {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (
      response.redirected ||
      (response.url && response.url !== url) ||
      !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
    )
      throw new Error(HOST_ACCOUNT_UNAVAILABLE);
    reader = response.body?.getReader();
    if (controller.signal.aborted || !reader) throw new Error(HOST_ACCOUNT_UNAVAILABLE);
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (controller.signal.aborted) throw new Error(HOST_ACCOUNT_UNAVAILABLE);
      if (done) break;
      length += value.byteLength;
      if (length > limitBytes) throw new Error(HOST_ACCOUNT_UNAVAILABLE);
      chunks.push(value);
    }
    const text = Buffer.concat(chunks).toString("utf8");
    return { status: response.status, ok: response.ok, value: text ? JSON.parse(text) : null };
  } catch (error) {
    // Never surface a provider body, URL or transport cause; callers see one code.
    if (error instanceof Error && error.message === HOST_ACCOUNT_UNAVAILABLE) throw error;
    return unavailable();
  } finally {
    clearTimeout(timer);
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
}

function parseTokens(raw: unknown, now: () => number): HostAccountTokens {
  const parsed = TokensSchema.safeParse(raw);
  if (!parsed.success) throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
  return {
    access: parsed.data.access_token,
    refresh: parsed.data.refresh_token,
    accessExpiresAt: now() + parsed.data.expires_in * 1000,
    subject: parsed.data.user.id,
  };
}

/**
 * Exactly the desktop validation: a paid tier, a single host, a membership that
 * has not lapsed and a lease no more than two minutes ahead. A Free or malformed
 * result is returned as Free so the caller fails closed.
 */
export function parseHostAccountPlan(raw: unknown, now: number): HostAccountPlan {
  const parsed = PlanSchema.safeParse(raw);
  if (!parsed.success) throw new Error(HOST_ACCOUNT_REQUEST_INVALID);
  if (parsed.data.tier === "free")
    return { tier: "free", expiresAt: parsed.data.expiresAt, membershipExpiresAt: null };
  const lease = Date.parse(parsed.data.expiresAt);
  const membership = parsed.data.membershipExpiresAt
    ? Date.parse(parsed.data.membershipExpiresAt)
    : Number.NaN;
  if (!(lease > now) || lease > now + MAX_LEASE_AHEAD_MS || !(membership > now))
    throw new Error(HOST_ACCOUNT_REQUEST_INVALID);
  return {
    tier: parsed.data.tier,
    expiresAt: parsed.data.expiresAt,
    membershipExpiresAt: parsed.data.membershipExpiresAt as string,
  };
}

export function createHostAccountClient(
  config: HostAccountConfiguration,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
) {
  validateConfiguration(config);
  const authHeaders = () => ({ apikey: config.publishableKey });
  let v2AbsentUntil = 0;
  return {
    async signIn(): Promise<HostAccountTokens> {
      const response = await postJson(
        fetcher,
        `${config.projectUrl}/auth/v1/token?grant_type=password`,
        authHeaders(),
        { email: config.email, password: config.password },
        65_536,
      );
      if (response.status === 400 || response.status === 401 || response.status === 403)
        throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
      if (!response.ok) throw new Error(HOST_ACCOUNT_UNAVAILABLE);
      return parseTokens(response.value, now);
    },
    async refresh(refreshToken: string): Promise<HostAccountTokens> {
      const response = await postJson(
        fetcher,
        `${config.projectUrl}/auth/v1/token?grant_type=refresh_token`,
        authHeaders(),
        { refresh_token: refreshToken },
        65_536,
      );
      if (response.status === 400 || response.status === 401 || response.status === 403)
        throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
      if (!response.ok) throw new Error(HOST_ACCOUNT_UNAVAILABLE);
      return parseTokens(response.value, now);
    },
    async claim(
      accessToken: string,
      hostId: string,
      action: "claim" | "heartbeat",
    ): Promise<HostAccountPlan> {
      if (!/^[A-Za-z0-9._-]{20,8192}$/.test(accessToken))
        throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
      const heartbeat = (rpc: string) =>
        postJson(
          fetcher,
          `${config.projectUrl}/rest/v1/rpc/${rpc}`,
          { ...authHeaders(), Authorization: `Bearer ${accessToken}` },
          { p_host_id: hostId, p_action: action },
          8192,
        );
      // ADR 0142: v2 issues the ten-minute lease; the original name keeps issuing 90 seconds for
      // previous-release clients. Only a genuine 404 falls back, and the miss is cached.
      let response;
      if (now() >= v2AbsentUntil) {
        response = await heartbeat("lyre_server_connection_v2");
        // COMPAT(serverConnectionV2): added in 0.2.0, remove after the 90 second lease is retired.
        if (response.status === 404) v2AbsentUntil = now() + SERVER_CONNECTION_V2_ABSENT_MS;
      }
      if (!response || response.status === 404)
        response = await heartbeat("lyre_server_connection");
      if (response.status === 401 || response.status === 403)
        throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
      if (!response.ok) throw new Error(HOST_ACCOUNT_UNAVAILABLE);
      return parseHostAccountPlan(response.value, now());
    },
  };
}

export type HostAccountClient = ReturnType<typeof createHostAccountClient>;
