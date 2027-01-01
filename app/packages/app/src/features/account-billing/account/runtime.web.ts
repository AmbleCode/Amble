import { renamedWebStorage } from "@/storage/legacy-key-fallback";
import { createHostDirectoryListTransport } from "@/integrations/supabase";
import { getDesktopHost } from "@/desktop/host";
import {
  clearHostWakeGrants,
  rearmHostWakeSync,
} from "@/features/host-presence/host-wake/runtime/index";
import type {
  AccountBillingRequest,
  AccountRequest,
  AccountStatus,
  BillingStatus,
} from "@/desktop/host";
import {
  HostDirectoryEntriesSchema,
  type HostDirectoryReadRequest,
  type HostDirectoryStatus,
} from "@getpaseo/protocol/host-directory";
import type { AccountSignInBridge } from "./sign-in";
import { notifyAccountSession } from "./session-events";
import { clearAccountPairings } from "./pairing-lifecycle";
import { passwordAuthFailure } from "./auth-failures";
import { publicAccountConfig } from "./public-config";
import { buildAuthorizeUrl, type OAuthProvider } from "./oauth-redirect";
import { getWebAccountOAuthPort } from "./oauth-port";
import {
  createDeletionClient,
  parseDeletionReceipts,
  sendDeletionRequest,
} from "./deletion-client";
import { publicBillingStatus } from "../subscriptions/billing-status";
import { encodeSignInMethod, linkedSignInMethod, rememberedSignInMethod } from "./sign-in-method";

export const supportsAccountProviders = true;
export const supportsAppleSignIn = true;

export function accountServiceConfiguration(): { url: string; key: string } | null {
  const url = typeof process !== "undefined" ? process.env.EXPO_PUBLIC_SUPABASE_URL : undefined;
  const key =
    typeof process !== "undefined" ? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY : undefined;
  return publicAccountConfig(url, key);
}

interface WebSession {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: {
    id: string;
    email?: string | null;
    app_metadata?: { provider?: unknown; providers?: unknown };
  };
  provider?: AccountStatus["provider"];
}

let session: WebSession | null = null;
let email = "";
let oauthStarting: OAuthProvider | null = null;
let passwordBusy = false;
let restored = false;
let epoch = 0;
let refresh: Promise<void> | null = null;
let directoryCache: {
  userId: string;
  generation: number;
  status: HostDirectoryStatus;
  deadlines: number[];
} | null = null;
let directoryAccount: { userId: string; generation: number } | null = null;
let directoryRetryAt = 0;
let directoryFailures = 0;
let directoryPending: Promise<HostDirectoryStatus> | null = null;
let directoryAbort: AbortController | null = null;

function retireDirectoryRead() {
  directoryAbort?.abort();
  directoryAbort = null;
  directoryPending = null;
  directoryCache = null;
  directoryAccount = null;
  directoryRetryAt = 0;
  directoryFailures = 0;
}

export const getAccountSessionGeneration = () => epoch;
function advanceAccountGeneration() {
  epoch += 1;
  notifyAccountSession();
  return epoch;
}
export const isAccountSessionCurrent = (userId: string, generation: number) =>
  generation === epoch && session?.user.id === userId;

const refreshKey = () =>
  `amble.account.${new URL(accountServiceConfiguration()!.url).hostname}.refresh`;
const OAUTH_KEY = "amble.account.oauth";
const saved = () => renamedWebStorage(window.localStorage);
const savedForTab = () => renamedWebStorage(window.sessionStorage);
const BILLING_HOST = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const BILLING_ACTIONS = new Set([
  "status",
  "checkout",
  "portal",
  "refresh",
  "upgrade",
  "referral",
  "redeem",
]);
const BILLING_CODES = new Set([
  "BILLING_SETUP_REQUIRED",
  "BILLING_UNAVAILABLE",
  "BILLING_BUSY",
  "BILLING_MANAGE_EXISTING",
  "BILLING_REQUEST_INVALID",
  "BILLING_AI_UNAVAILABLE",
  "BILLING_TIER_UNAVAILABLE",
  "BILLING_ALREADY_SUBSCRIBED",
  "BILLING_DOWNGRADE_NOT_ALLOWED",
  "BILLING_CLOUD_INCLUDED",
  "REFERRAL_INVALID",
  "REFERRAL_SELF",
  "REFERRAL_ALREADY_REDEEMED",
  "REFERRAL_NOT_ELIGIBLE",
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_SERVER_CONFLICT",
  "ACCOUNT_UNAVAILABLE",
]);

async function boundedJson(response: Response, limit: number): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("BILLING_UNAVAILABLE");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("BILLING_UNAVAILABLE");
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function foundingRequestInvalid(input: AccountBillingRequest): boolean {
  if (input.founding === undefined) return false;
  return (
    input.founding !== true ||
    input.action !== "checkout" ||
    input.interval !== "month" ||
    input.tier !== "premium"
  );
}

function redeemCodeInvalid(input: AccountBillingRequest): boolean {
  if (input.action !== "redeem") return input.code !== undefined;
  return !/^[A-Za-z0-9-]{4,40}$/.test(input.code ?? "");
}

function billingRequestInvalid(input: AccountBillingRequest): boolean {
  return (
    !BILLING_ACTIONS.has(input.action) ||
    (input.action === "checkout"
      ? input.interval !== "month" && input.interval !== "year"
      : input.interval !== undefined) ||
    (input.action === "checkout" || input.action === "upgrade"
      ? (input.tier !== undefined &&
          input.tier !== "premium" &&
          input.tier !== "ai" &&
          !(input.action === "checkout" && input.tier === "business")) ||
        (input.action === "upgrade" && !input.tier)
      : input.tier !== undefined) ||
    // Seats belong to a Business checkout only; the server owns the allowed range.
    (input.action === "checkout" && input.tier === "business"
      ? !Number.isSafeInteger(input.seats) || (input.seats as number) < 1
      : input.seats !== undefined) ||
    foundingRequestInvalid(input) ||
    redeemCodeInvalid(input)
  );
}

function stripeBillingUrl(value: unknown, action: "checkout" | "portal"): URL | null {
  const result = value as { url?: unknown; kind?: unknown };
  const url =
    typeof result.url === "string" && result.url.length <= 8192 ? new URL(result.url) : null;
  if (
    !url ||
    result.kind !== action ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hostname !== (action === "checkout" ? "checkout.stripe.com" : "billing.stripe.com")
  )
    return null;
  return url;
}

async function presentBillingResult(
  value: unknown,
  action: AccountBillingRequest["action"],
): Promise<BillingStatus> {
  if ((value as { code?: unknown } | null)?.code) return publicBillingStatus(value);
  if (action !== "checkout" && action !== "portal") return publicBillingStatus(value);
  const url = stripeBillingUrl(value, action);
  if (!url) return publicBillingStatus({ code: "BILLING_UNAVAILABLE" });
  const embedded = getWebAccountOAuthPort();
  if (embedded?.openBilling) await embedded.openBilling(url.href);
  else window.location.assign(url.href);
  return publicBillingStatus({ code: null });
}

async function browserBilling(input: AccountBillingRequest): Promise<BillingStatus> {
  const config = accountServiceConfiguration();
  if (!config) return publicBillingStatus({ code: "BILLING_SETUP_REQUIRED" });
  if (billingRequestInvalid(input)) return publicBillingStatus({ code: "BILLING_REQUEST_INVALID" });
  const userId = session?.user.id;
  const token = await getAccountAccessToken().catch(() => null);
  const generation = epoch;
  if (!token || !userId) return publicBillingStatus({ code: "ACCOUNT_AUTH_REQUIRED" });
  const headers = {
    apikey: config.key,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  try {
    const anchor = await fetch(`${config.url}/rest/v1/rpc/lyre_billing_account_host`, {
      method: "POST",
      headers,
      body: "{}",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (!anchor.ok) throw new Error("BILLING_UNAVAILABLE");
    const hostId = await boundedJson(anchor, 1024);
    if (!isAccountSessionCurrent(userId, generation))
      return publicBillingStatus({ code: "ACCOUNT_AUTH_REQUIRED" });
    if (hostId === null) return publicBillingStatus({ code: "BILLING_HOST_REQUIRED" });
    if (typeof hostId !== "string" || !BILLING_HOST.test(hostId))
      return publicBillingStatus({ code: "BILLING_UNAVAILABLE" });
    const call = async (action: AccountBillingRequest["action"]) => {
      const response = await fetch(`${config.url}/functions/v1/amble-billing`, {
        method: "POST",
        headers,
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          hostId,
          action,
          ...(action === "checkout"
            ? {
                interval: input.interval,
                ...(input.tier ? { tier: input.tier } : {}),
                ...(input.tier === "business" ? { seats: input.seats } : {}),
                ...(input.founding ? { founding: true } : {}),
              }
            : {}),
          ...(action === "upgrade" ? { tier: input.tier } : {}),
          ...(action === "redeem" ? { code: input.code } : {}),
        }),
      });
      const value = await boundedJson(response, 65_536);
      if (!response.ok) {
        const failure = value as { code?: unknown; message?: unknown } | null;
        const code = failure?.code;
        return {
          code: typeof code === "string" && BILLING_CODES.has(code) ? code : "BILLING_UNAVAILABLE",
          message: failure?.message,
        };
      }
      return value;
    };
    const value = await call(input.action);
    if (!isAccountSessionCurrent(userId, generation))
      return publicBillingStatus({ code: "ACCOUNT_AUTH_REQUIRED" });
    return await presentBillingResult(value, input.action);
  } catch {
    return publicBillingStatus({ code: "BILLING_UNAVAILABLE" });
  }
}

const deletion = createDeletionClient({
  current: () => (session ? { userId: session.user.id, generation: epoch } : null),
  authorize: async () => {
    const userId = session?.user.id;
    const generation = epoch;
    const token = await getAccountAccessToken().catch(() => null);
    return token && userId && isAccountSessionCurrent(userId, generation)
      ? { userId, generation, accessToken: token }
      : null;
  },
  clear: async (identity) => {
    if (isAccountSessionCurrent(identity.userId, identity.generation))
      await webBridge.request({ action: "signOut" });
  },
  newReceipt: () =>
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join(""),
  store: {
    async read() {
      const config = accountServiceConfiguration();
      if (!config) throw new Error("ACCOUNT_DELETION_SETUP_REQUIRED");
      try {
        const raw = saved().getItem(`amble.account.${new URL(config.url).hostname}.deletions`);
        if (raw && raw.length > 4096) throw new Error();
        return raw ? parseDeletionReceipts(JSON.parse(raw)) : [];
      } catch {
        throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
      }
    },
    async write(receipts) {
      const config = accountServiceConfiguration();
      if (!config) throw new Error("ACCOUNT_DELETION_SETUP_REQUIRED");
      try {
        saved().setItem(
          `amble.account.${new URL(config.url).hostname}.deletions`,
          JSON.stringify(parseDeletionReceipts(receipts)),
        );
      } catch {
        throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
      }
    },
  },
  send: async (input, authorization, receipt) => {
    const config = accountServiceConfiguration();
    if (!config) throw new Error("ACCOUNT_DELETION_SETUP_REQUIRED");
    return sendDeletionRequest({ config, fetcher: fetch, input, authorization, receipt });
  },
});

function readStorage(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : saved().getItem(key);
  } catch {
    return null;
  }
}

function readSessionValue(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : savedForTab().getItem(key);
  } catch {
    return null;
  }
}

async function auth(path: string, body?: unknown, token?: string) {
  const config = accountServiceConfiguration();
  if (!config) throw new Error("ACCOUNT_SETUP_REQUIRED");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${config.url}/auth/v1/${path}`, {
      method: "POST",
      headers: {
        apikey: config.key,
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body ?? {}),
      signal: controller.signal,
    });
    if (!response.ok) {
      const failure = new Error("ACCOUNT_REQUEST_FAILED") as Error & {
        status?: number;
        errorCode?: string;
      };
      failure.status = response.status;
      // Supabase reports a machine `error_code`; keep only a bounded token so the
      // password mapper can name the failure without surfacing backend text.
      try {
        const payload = (await response.json()) as { error_code?: unknown } | null;
        const errorCode = payload?.error_code;
        if (typeof errorCode === "string" && /^[a-z][a-z0-9_]{2,63}$/.test(errorCode))
          failure.errorCode = errorCode;
      } catch {
        // A body-less or non-JSON failure keeps its status only.
      }
      throw failure;
    }
    return response.status === 204 ? null : await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function accept(value: unknown, generation: number, provider?: AccountStatus["provider"]) {
  const raw = value as (WebSession & { expires_in?: number }) | null;
  const candidate = raw && {
    ...raw,
    expires_at:
      raw.expires_at ??
      (typeof raw.expires_in === "number" ? Math.floor(Date.now() / 1000) + raw.expires_in : NaN),
  };
  if (
    !candidate ||
    typeof candidate.access_token !== "string" ||
    typeof candidate.refresh_token !== "string" ||
    typeof candidate.user?.id !== "string" ||
    !Number.isFinite(candidate.expires_at)
  )
    throw new Error("ACCOUNT_RESPONSE_INVALID");
  if (epoch !== generation) return;
  try {
    if (typeof window !== "undefined") saved().setItem(refreshKey(), candidate.refresh_token);
  } catch {
    throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
  }
  if (epoch !== generation) return;
  const sessionChange = acceptedSessionChange(candidate.user.id, generation);
  const wasSignedIn = retainWakeAccount(candidate.user.id);
  session = { ...candidate, provider: signInMethod(candidate, provider) };
  if (sessionChange) notifyAccountSession(sessionChange);
  // A real sign-in resumes any connected host's wake sync in place.
  if (!wasSignedIn) rearmHostWakeSync();
}

const signInMethodKey = () => `${refreshKey()}.method`;

/** The method used now, else the one already known for this account. */
function signInMethod(
  { user, access_token }: Pick<WebSession, "user" | "access_token">,
  chosen: AccountStatus["provider"],
) {
  if (chosen) {
    try {
      window.localStorage.setItem(signInMethodKey(), encodeSignInMethod(user.id, chosen));
    } catch {
      /* Display only; the session does not depend on it. */
    }
    return chosen;
  }
  return (
    (session?.user.id === user.id ? session.provider : null) ??
    rememberedSignInMethod(readStorage(signInMethodKey()), user.id) ??
    linkedSignInMethod(user.app_metadata, access_token)
  );
}

function acceptedSessionChange(userId: string, generation: number) {
  if (session?.user.id === userId) return null;
  return session === null && !restored && generation === 0 ? "initial-discovery" : "retirement";
}

function retainWakeAccount(userId: string): boolean {
  const sameAccount = session?.user.id === userId;
  if (session && !sameAccount) clearHostWakeGrants();
  return sameAccount;
}

/** Last lifecycle step of a real sign-in; kept out of `request` to bound its complexity. */
function rearmHostWakeIfConnected(result: { phase?: string } | null | undefined): void {
  if (result?.phase === "connected") rearmHostWakeSync();
}

export async function getAccountAccessToken(background = false): Promise<string | null> {
  const desktop = getDesktopHost()?.account;
  if (desktop) return null;
  await consumeOAuthReturn().catch(() => {});
  if (!accountServiceConfiguration()) return null;
  if (oauthStarting || passwordBusy) return null;
  if (session && session.expires_at > Date.now() / 1000 + 60) return session.access_token;
  if (!refresh)
    refresh = (async () => {
      const generation = epoch;
      try {
        const token = session?.refresh_token ?? (!restored ? readStorage(refreshKey()) : null);
        if (token)
          await accept(
            await auth("token?grant_type=refresh_token", { refresh_token: token }),
            generation,
          );
        if (generation === epoch) restored = true;
      } catch (error) {
        const responseStatus = (error as { status?: number } | null)?.status;
        if (generation === epoch && (responseStatus === 400 || responseStatus === 401)) {
          clearHostWakeGrants();
          session = null;
          restored = true;
          try {
            saved().removeItem(refreshKey());
          } catch {
            /* Memory is already revoked. */
          }
          return;
        }
        // Background status reads must not surface transient outages; explicit
        // refresh retries and reports them.
        if (!background) throw error;
      }
    })().finally(() => {
      refresh = null;
    });
  await refresh;
  return session && session.expires_at > Date.now() / 1000 + 60 ? session.access_token : null;
}

function emptyDirectory(
  phase: "unconfigured" | "signed-out" | "unavailable",
  userId: string | null,
): HostDirectoryStatus {
  const codeByPhase = {
    unconfigured: "ACCOUNT_ACCESS_SETUP_REQUIRED",
    "signed-out": "ACCOUNT_AUTH_REQUIRED",
    unavailable: "ACCOUNT_ACCESS_UNAVAILABLE",
  } as const;
  return {
    phase,
    userId,
    code: codeByPhase[phase],
    entries: [],
  };
}

/** Browser directory metadata is never an admission grant. The host verifies the bearer again. */
let directoryListService: {
  url: string;
  key: string;
  read: ReturnType<typeof createHostDirectoryListTransport>;
} | null = null;
function directoryList(config: { url: string; key: string }) {
  if (directoryListService?.url !== config.url || directoryListService.key !== config.key)
    directoryListService = { ...config, read: createHostDirectoryListTransport(config) };
  return directoryListService.read;
}

async function readAccountDirectory(
  _input: HostDirectoryReadRequest,
): Promise<HostDirectoryStatus> {
  const config = accountServiceConfiguration();
  if (!config) return emptyDirectory("unconfigured", null);
  const cached = () =>
    directoryCache &&
    directoryCache.userId === session?.user.id &&
    directoryCache.generation === epoch &&
    performance.now() < directoryRetryAt
      ? {
          ...directoryCache.status,
          entries: directoryCache.status.entries.filter(
            (_, index) => performance.now() < directoryCache!.deadlines[index]!,
          ),
        }
      : null;
  const prior = cached();
  if (prior) return prior;
  let token: string | null = null;
  try {
    token = await getAccountAccessToken();
  } catch {
    // A signed-in account with an expired bearer and an Auth outage remains
    // signed in. Discovery can retry without clearing its saved rows.
  }
  const userId = session?.user.id ?? null;
  const generation = epoch;
  if (!userId) return emptyDirectory("signed-out", null);
  if (directoryAccount?.userId !== userId || directoryAccount.generation !== generation) {
    retireDirectoryRead();
    directoryAccount = { userId, generation };
  }
  if (!token) {
    const unavailableStatus = emptyDirectory("unavailable", userId);
    directoryFailures = Math.min(directoryFailures + 1, 5);
    directoryRetryAt = performance.now() + Math.min(60_000, 5_000 * 2 ** (directoryFailures - 1));
    directoryCache = { userId, generation, status: unavailableStatus, deadlines: [] };
    return unavailableStatus;
  }
  if (directoryPending) return directoryPending;
  const current = cached();
  if (current) return current;
  const controller = new AbortController();
  directoryAbort = controller;
  const timer = setTimeout(() => controller.abort(), 15_000);
  const pending = (async (): Promise<HostDirectoryStatus> => {
    let directoryStatus: HostDirectoryStatus;
    let deadlines: number[] = [];
    let failed = false;
    try {
      const raw = await directoryList(config)(token!, controller.signal);
      const parsed = HostDirectoryEntriesSchema.safeParse(raw);
      if (!parsed.success) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      const now = Date.now();
      directoryStatus = {
        phase: "available",
        userId,
        code: null,
        entries: parsed.data.entries
          .filter((entry) => Date.parse(entry.expiresAt) > now)
          .map((entry) => ({ offer: { ...entry.offer }, expiresAt: entry.expiresAt })),
      };
      const monotonicNow = performance.now();
      deadlines = directoryStatus.entries.map(
        (entry) => monotonicNow + Math.max(0, Date.parse(entry.expiresAt) - now),
      );
    } catch {
      directoryStatus = emptyDirectory("unavailable", userId);
      failed = true;
    } finally {
      clearTimeout(timer);
    }
    if (!isAccountSessionCurrent(userId, generation)) return emptyDirectory("signed-out", null);
    if (failed) {
      directoryFailures = Math.min(directoryFailures + 1, 5);
      directoryRetryAt = performance.now() + Math.min(60_000, 5_000 * 2 ** (directoryFailures - 1));
    } else {
      directoryFailures = 0;
      directoryRetryAt = performance.now() + 1_000;
    }
    directoryCache = { userId, generation, status: directoryStatus, deadlines };
    return directoryStatus;
  })().finally(() => {
    if (directoryPending === pending) directoryPending = null;
    if (directoryAbort === controller) directoryAbort = null;
  });
  directoryPending = pending;
  return pending;
}

function base64Url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function startOAuthProvider(provider: OAuthProvider) {
  const config = accountServiceConfiguration();
  if (!config) throw new Error("ACCOUNT_SETUP_REQUIRED");
  if (typeof window === "undefined" || typeof window.crypto?.getRandomValues !== "function")
    throw new Error("ACCOUNT_PROVIDER_UNAVAILABLE");
  if (oauthStarting) throw new Error("ACCOUNT_REQUEST_INVALID");
  const generation = advanceAccountGeneration();
  retireDirectoryRead();
  passwordBusy = false;
  oauthStarting = provider;
  email = "";
  try {
    const verifierBytes = window.crypto.getRandomValues(new Uint8Array(32));
    const verifier = base64Url(verifierBytes);
    const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    const challenge = base64Url(new Uint8Array(digest));
    const state = base64Url(window.crypto.getRandomValues(new Uint8Array(32)));
    const embedded = getWebAccountOAuthPort();
    if (embedded) {
      const code = await embedded.startProvider({ provider, state, challenge });
      if (generation !== epoch) return;
      await accept(
        await auth("token?grant_type=pkce", { auth_code: code, code_verifier: verifier }),
        generation,
        provider,
      );
      return;
    }
    // Return to this page; Supabase appends ?code=…&state=… for consumeOAuthReturn.
    const redirectUrl = `${window.location.origin}${window.location.pathname}?state=${state}`;
    try {
      window.sessionStorage.setItem(
        OAUTH_KEY,
        JSON.stringify({ state, verifier, provider, redirectUrl }),
      );
    } catch {
      throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
    }
    const authorizationUrl = buildAuthorizeUrl(config.url, provider, redirectUrl, challenge);
    // A full-page redirect; the exchange completes on return via consumeOAuthReturn.
    window.location.assign(authorizationUrl);
    await new Promise<never>(() => {});
  } finally {
    if (generation === epoch) oauthStarting = null;
  }
}

/**
 * Complete a provider redirect back to this origin. Runs on status reads so a
 * reloaded page finishes sign-in without another click.
 */
async function consumeOAuthReturn(): Promise<void> {
  if (typeof window === "undefined" || getDesktopHost()?.account) return;
  const search = new URLSearchParams(window.location.search);
  const codes = search.getAll("code");
  const states = search.getAll("state");
  if (codes.length !== 1 || states.length !== 1) return;
  const code = codes[0]!;
  const state = states[0]!;
  const clean = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("code");
    url.searchParams.delete("state");
    window.history.replaceState(null, "", url.href);
  };
  let pending: { state: string; verifier: string; provider: OAuthProvider } | null = null;
  try {
    const raw = readSessionValue(OAUTH_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (
      parsed &&
      typeof parsed === "object" &&
      (parsed as { state?: unknown }).state === state &&
      typeof (parsed as { verifier?: unknown }).verifier === "string" &&
      ["github", "google", "apple"].includes((parsed as { provider?: unknown }).provider as string)
    )
      pending = parsed as { state: string; verifier: string; provider: OAuthProvider };
  } catch {
    pending = null;
  }
  if (
    !pending ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(code) ||
    ![...search.keys()].every((key) => key === "code" || key === "state")
  ) {
    clean();
    return;
  }
  const generation = advanceAccountGeneration();
  retireDirectoryRead();
  try {
    await accept(
      await auth("token?grant_type=pkce", { auth_code: code, code_verifier: pending.verifier }),
      generation,
      pending.provider,
    );
  } finally {
    try {
      savedForTab().removeItem(OAUTH_KEY);
    } catch {
      /* The exchange already committed; a stale pending record cannot reconnect. */
    }
    clean();
  }
}

function status(): AccountStatus {
  if (!accountServiceConfiguration())
    return {
      phase: "unconfigured",
      userId: null,
      email: null,
      code: "ACCOUNT_SETUP_REQUIRED",
      message: "Account services are not configured for this build.",
    };
  let phase: AccountStatus["phase"] = "signed-out";
  if (email || oauthStarting || passwordBusy) phase = "signing-in";
  if (session) phase = "connected";
  return {
    phase,
    userId: session?.user.id ?? null,
    email: session?.user.email ?? null,
    ...(session?.provider ? { provider: session.provider } : {}),
    code: null,
    message: session
      ? "Signed in. Your existing app permissions are unchanged."
      : "Sign in to manage your Amble account.",
  };
}

async function finishAccountSignOut(token: string | undefined): Promise<void> {
  const cleanup = await Promise.allSettled([clearAccountPairings(token)]);
  if (token) await auth("logout?scope=local", {}, token).catch(() => {});
  if (cleanup.some((result) => result.status === "rejected"))
    throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
}

const webBridge: AccountSignInBridge = {
  directory: readAccountDirectory,
  billing: browserBilling,
  deletion,
  async signInWithPassword(input) {
    const desktop = getDesktopHost()?.account;
    if (desktop) return desktop.request({ action: "status" });
    if (!accountServiceConfiguration()) return status();
    if (
      typeof input?.email !== "string" ||
      input.email.length > 320 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())
    )
      throw new Error("ACCOUNT_EMAIL_INVALID");
    if (typeof input.password !== "string" || !input.password || input.password.length > 1024)
      throw new Error("ACCOUNT_PASSWORD_INVALID");
    if (passwordBusy) throw new Error("ACCOUNT_REQUEST_INVALID");
    const generation = advanceAccountGeneration();
    retireDirectoryRead();
    passwordBusy = true;
    oauthStarting = null;
    email = "";
    try {
      let value: unknown;
      try {
        value = await auth("token?grant_type=password", {
          email: input.email.trim(),
          password: input.password,
        });
      } catch (error) {
        throw passwordAuthFailure(error);
      }
      await accept(value, generation, "email");
    } catch (error) {
      if (generation === epoch) throw error;
    } finally {
      if (generation === epoch) passwordBusy = false;
    }
    return status();
  },
  async request(input: AccountRequest) {
    const desktop = getDesktopHost()?.account;
    if (desktop) {
      const result = await desktop.request(input);
      rearmHostWakeIfConnected(result);
      return result;
    }
    await consumeOAuthReturn().catch(() => {});
    if (!accountServiceConfiguration()) return status();
    if (input.action === "signOut" || input.action === "cancelSignIn") {
      getWebAccountOAuthPort()?.cancel();
      const token = session?.access_token;
      advanceAccountGeneration();
      retireDirectoryRead();
      clearHostWakeGrants();
      passwordBusy = false;
      oauthStarting = null;
      session = null;
      email = "";
      restored = true;
      try {
        if (typeof window !== "undefined") {
          saved().removeItem(refreshKey());
          saved().removeItem(signInMethodKey());
          savedForTab().removeItem(OAUTH_KEY);
        }
      } catch {
        /* Local sign-out already cleared memory; storage retry is explicit. */
      }
      await finishAccountSignOut(token);
    } else if (input.action === "startEmail") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value) || input.value.length > 320)
        throw new Error("ACCOUNT_EMAIL_INVALID");
      const generation = advanceAccountGeneration();
      retireDirectoryRead();
      passwordBusy = false;
      oauthStarting = null;
      await auth("otp", { email: input.value.trim(), create_user: true });
      if (generation === epoch) email = input.value.trim();
    } else if (input.action === "verifyEmail") {
      if (!email || !/^\d{6,10}$/.test(input.value)) throw new Error("ACCOUNT_CODE_INVALID");
      const generation = epoch;
      await accept(
        await auth("verify", { email, token: input.value, type: "email" }),
        generation,
        "email",
      );
      if (generation === epoch) email = "";
    } else if (input.action === "signInWithProvider") {
      await startOAuthProvider(input.value);
    } else await getAccountAccessToken(input.action === "status");
    return status();
  },
};

export const getAccountBridge = () => getDesktopHost()?.account ?? webBridge;
