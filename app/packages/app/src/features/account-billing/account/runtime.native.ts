import { createHostDirectoryListTransport } from "@/integrations/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { fetch as nativeFetch } from "expo/fetch";
import {
  clearHostWakeGrants,
  rearmHostWakeSync,
} from "@/features/host-presence/host-wake/runtime/index";
import { Buffer } from "buffer";
import type { AccountRequest, AccountStatus } from "@/desktop/host";
import {
  HostDirectoryEntriesSchema,
  type HostDirectoryReadRequest,
  type HostDirectoryStatus,
} from "@getpaseo/protocol/host-directory";
import type { AccountSignInBridge } from "./sign-in";
import { clearAccountPairings } from "./pairing-lifecycle";
import { notifyAccountSession } from "./session-events";
import { passwordAuthFailure } from "./auth-failures";
import { publicAccountConfig } from "./public-config";
import { createVerificationStatusReader } from "./verification-status";
import {
  OAUTH_FLOW_TIMEOUT_MS,
  NATIVE_OAUTH_REDIRECT_BASE,
  buildAuthorizeUrl,
  describeNativeCallback,
  nativeRedirectUrl,
  readNativeCallback,
  setPendingOAuthAttempt,
  submitOAuthCallback,
  toBase64Url,
  type OAuthProvider,
  type PendingOAuthAttempt,
} from "./oauth-redirect";
import {
  createDeletionClient,
  parseDeletionReceipts,
  sendDeletionRequest,
} from "./deletion-client";
import { encodeSignInMethod, linkedSignInMethod, rememberedSignInMethod } from "./sign-in-method";

import { requestAppleIdentity, supportsAppleSignIn } from "./apple-sign-in";
import { requestGoogleIdentity } from "./google-sign-in";
export { supportsAppleSignIn } from "./apple-sign-in";
// The `/account/callback` route completes a router-consumed deep link through
// this same settlement point.
export { submitOAuthCallback };

export function accountServiceConfiguration() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return publicAccountConfig(url, key);
}
export const supportsAccountProviders = true;
let session: {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: { id: string; email?: string; app_metadata?: { provider?: unknown; providers?: unknown } };
  provider?: AccountStatus["provider"];
} | null = null;
let email = "";
let applePending = false;
let googleAttempt: AbortController | null = null;
let oauthPending: OAuthProvider | null = null;
let oauthCancel: (() => void) | null = null;
let passwordAttempt: AbortController | null = null;
let restored = false;
let epoch = 0;
function advanceAccountGeneration(): number {
  epoch += 1;
  notifyAccountSession();
  return epoch;
}
export const getAccountSessionGeneration = () => epoch;
export const isAccountSessionCurrent = (userId: string, generation: number) =>
  generation === epoch && session?.user.id === userId;
let refresh: Promise<void> | null = null;
let backgroundRetryAt = 0;
let refreshFailures = 0;
let storageWrites = Promise.resolve();
function writeStorage(operation: () => Promise<void>) {
  const next = storageWrites.then(operation);
  storageWrites = next.catch(() => {
    return undefined;
  });
  return next;
}
const storageKey = () =>
  `lyre.account.${new URL(accountServiceConfiguration()!.url).hostname}.refresh`;
async function auth(path: string, body?: unknown, token?: string, signal?: AbortSignal) {
  const config = accountServiceConfiguration();
  if (!config) throw new Error("ACCOUNT_SETUP_REQUIRED");
  // React Native's AbortSignal polyfill does not implement the static timeout API.
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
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
      // Supabase reports a machine `error_code`. Keep only a bounded token so the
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
    signal?.removeEventListener("abort", cancel);
  }
}
async function exchangePassword(emailValue: string, password: string, signal?: AbortSignal) {
  try {
    return await auth(
      "token?grant_type=password",
      { email: emailValue, password },
      undefined,
      signal,
    );
  } catch (error) {
    throw passwordAuthFailure(error);
  }
}
const signInMethodKey = () => `${storageKey()}.method`;
/** Not a secret, so it stays out of SecureStore, which holds only the refresh token. */
async function recallSignInMethod(userId: string, chosen: AccountStatus["provider"]) {
  try {
    if (!chosen)
      return rememberedSignInMethod(await AsyncStorage.getItem(signInMethodKey()), userId);
    await AsyncStorage.setItem(signInMethodKey(), encodeSignInMethod(userId, chosen));
  } catch {
    /* Display only; the session does not depend on it. */
  }
  return chosen ?? null;
}
async function accept(value: unknown, generation: number, provider?: AccountStatus["provider"]) {
  const raw = value as (NonNullable<typeof session> & { expires_in?: number }) | null;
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
  await writeStorage(async () => {
    if (epoch !== generation) return;
    const remembered = await recallSignInMethod(candidate.user.id, provider);
    if (epoch !== generation) return;
    await SecureStore.setItemAsync(storageKey(), candidate.refresh_token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    if (epoch !== generation) {
      await SecureStore.deleteItemAsync(storageKey());
      return;
    }
    const previousUserId = session?.user.id;
    const initialDiscovery = session === null && !restored && generation === 0;
    const wasSignedIn = session !== null && session.user.id === candidate.user.id;
    if (session && !wasSignedIn) clearHostWakeGrants();
    session = {
      ...candidate,
      provider:
        provider ??
        (session?.user.id === candidate.user.id ? session.provider : null) ??
        remembered ??
        linkedSignInMethod(candidate.user.app_metadata, candidate.access_token),
    };
    if (previousUserId !== session.user.id)
      notifyAccountSession(initialDiscovery ? "initial-discovery" : "retirement");
    refreshFailures = 0;
    backgroundRetryAt = 0;
    // A real sign-in resumes any connected host's wake sync in place.
    rearmHostWakeAfterFirstSession(wasSignedIn);
  });
}
/** Last lifecycle step of a real sign-in; kept out of `request` to bound its complexity. */
function rearmHostWakeAfterFirstSession(wasSignedIn: boolean): void {
  if (!wasSignedIn) rearmHostWakeSync();
}

export async function getAccountAccessToken(background = false): Promise<string | null> {
  if (!accountServiceConfiguration()) return null;
  if (applePending || oauthPending || passwordAttempt) return null;
  if (session && session.expires_at > Date.now() / 1000 + 60) return session.access_token;
  // Settings observes status frequently; an outage must not turn those reads into repeated Auth calls.
  if (background && !refresh && Date.now() < backgroundRetryAt)
    throw new Error("ACCOUNT_REQUEST_FAILED");
  const requestedGeneration = epoch;
  if (!refresh)
    refresh = (async () => {
      const generation = epoch;
      try {
        const token =
          session?.refresh_token ??
          (!restored ? await SecureStore.getItemAsync(storageKey()) : null);
        if (token)
          await accept(
            await auth("token?grant_type=refresh_token", { refresh_token: token }),
            generation,
          );
        if (generation === epoch) {
          restored = true;
          refreshFailures = 0;
          backgroundRetryAt = 0;
        }
      } catch (error) {
        // A revoked or expired stored refresh token must sign the user out, not
        // surface a request failure on every background status poll.
        const responseStatus = (error as { status?: number } | null)?.status;
        if (responseStatus === 400 || responseStatus === 401) {
          if (generation !== epoch) return;
          clearHostWakeGrants();
          session = null;
          const retiredGeneration = advanceAccountGeneration();
          restored = true;
          refreshFailures = 0;
          backgroundRetryAt = 0;
          // An account switch may queue a new credential while this delete waits.
          // Keep the old refresh cleanup inside the same serialized storage lane.
          await writeStorage(async () => {
            if (retiredGeneration !== epoch) return;
            await SecureStore.deleteItemAsync(storageKey()).catch(() => {
              return undefined;
            });
          });
          return;
        }
        if (generation === epoch) {
          refreshFailures = Math.min(refreshFailures + 1, 5);
          const delay = Math.min(15 * 60_000, 60_000 * 2 ** (refreshFailures - 1));
          backgroundRetryAt = Date.now() + delay * (0.8 + Math.random() * 0.2);
        }
        throw error;
      }
    })().finally(() => {
      refresh = null;
    });
  await refresh;
  return requestedGeneration === epoch ? (session?.access_token ?? null) : null;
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
  if (email || applePending || googleAttempt || oauthPending || passwordAttempt)
    phase = "signing-in";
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
async function signInWithApple(provider: string) {
  if (provider !== "apple" || !supportsAppleSignIn) throw new Error("ACCOUNT_PROVIDER_UNAVAILABLE");
  if (applePending) throw new Error("ACCOUNT_REQUEST_INVALID");
  const generation = advanceAccountGeneration();
  cancelPasswordAttempt();
  cancelOAuthAttempt();
  cancelGoogleAttempt();
  applePending = true;
  email = "";
  try {
    const identity = await requestAppleIdentity();
    if (identity && generation === epoch)
      await accept(
        await auth("token?grant_type=id_token", {
          provider: "apple",
          id_token: identity.idToken,
          nonce: identity.nonce,
        }),
        generation,
        "apple",
      );
  } finally {
    if (generation === epoch) applePending = false;
  }
}
function cancelGoogleAttempt() {
  const attempt = googleAttempt;
  googleAttempt = null;
  attempt?.abort();
}
async function signInWithGoogle() {
  if (googleAttempt || oauthPending) throw new Error("ACCOUNT_REQUEST_INVALID");
  const generation = advanceAccountGeneration();
  const controller = new AbortController();
  cancelPasswordAttempt();
  applePending = false;
  googleAttempt = controller;
  email = "";
  const isCurrent = () => generation === epoch && !controller.signal.aborted;
  let useBrowser = false;
  try {
    const identity = await requestGoogleIdentity(isCurrent);
    if (!isCurrent()) return;
    if (identity === "unavailable") {
      useBrowser = true;
    } else if (identity) {
      await accept(
        await auth(
          "token?grant_type=id_token",
          { provider: "google", id_token: identity.idToken, nonce: identity.nonce },
          undefined,
          controller.signal,
        ),
        generation,
        "google",
      );
    }
  } catch (error) {
    if (isCurrent()) throw error;
  } finally {
    if (googleAttempt === controller) googleAttempt = null;
  }
  if (useBrowser && isCurrent()) await signInWithOAuthProvider("google");
}

// Bounded, value-free diagnostics for a failed OAuth return. Written to the app
// container so a physical-device failure can be inspected without device logs.
function recordOAuthCallbackFailure(
  path: "session" | "deep-link",
  raw: unknown,
  expectedState: string,
  stage = "parse",
  error?: unknown,
): void {
  const detail =
    error instanceof Error
      ? `${error.name}:${error.message}`.replace(/[^\w:./ -]/g, "").slice(0, 160)
      : typeof error;
  const line = `${new Date().toISOString()} ${path} stage=${stage} error=${detail} ${describeNativeCallback(raw, expectedState)}\n`;
  console.info("[oauth-callback]", line.trim());
  const directory = FileSystem.documentDirectory;
  if (!directory) return;
  void FileSystem.writeAsStringAsync(`${directory}oauth-callback-diagnostic.txt`, line, {
    encoding: FileSystem.EncodingType.UTF8,
  }).catch(() => {
    return undefined;
  });
}

function cancelPasswordAttempt() {
  const pending = passwordAttempt;
  passwordAttempt = null;
  pending?.abort();
}
function cancelOAuthAttempt() {
  const cancel = oauthCancel;
  oauthCancel = null;
  oauthPending = null;
  cancel?.();
}
type OAuthCallbackOutcome = { kind: "code"; code: string } | { kind: "cancelled" };
type OAuthFailure =
  | "ACCOUNT_OAUTH_CALLBACK_INVALID"
  | "ACCOUNT_OAUTH_OPEN_FAILED"
  | "ACCOUNT_OAUTH_PROVIDER_FAILED";
interface OAuthWaiter {
  outcome: Promise<OAuthCallbackOutcome>;
  /** The person closed the provider sheet: signed out, not an error. */
  cancel(): void;
  /** The sheet could not open or returned a redirect we must not accept. */
  fail(code: OAuthFailure): void;
}
function waitForOAuthCode(expectedState: string, generation: number): OAuthWaiter {
  let cancel = () => {};
  let fail = (_code: OAuthFailure) => {};
  const outcome = new Promise<OAuthCallbackOutcome>((resolve, reject) => {
    let settled = false;
    let sawInvalidCallback = false;
    let attempt: PendingOAuthAttempt | null = null;
    function cleanup() {
      clearTimeout(timer);
      oauthCancel = null;
      setPendingOAuthAttempt(null);
      subscription.remove();
    }
    // Deep links from other flows must not settle this attempt.
    const settleUrl = (code: string) => {
      if (settled || epoch !== generation) return;
      settled = true;
      cleanup();
      resolve({ kind: "code", code });
    };
    // Explicit cancel/sign-out/supersede must always release the waiter, even
    // though the epoch already moved and the result is discarded.
    const settleCancel = (reason?: OAuthFailure) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          reason ??
            (sawInvalidCallback ? "ACCOUNT_OAUTH_CALLBACK_INVALID" : "ACCOUNT_OAUTH_TIMEOUT"),
        ),
      );
    };
    // Closing the provider sheet is a deliberate choice, so it settles as signed
    // out instead of surfacing an error the person did not cause.
    const settleDismissed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ kind: "cancelled" });
    };
    // Both the Linking listener and the `/account/callback` route funnel here so
    // there is a single settlement point (`submitOAuthCallback`).
    const submitUrl = (raw: string) => {
      let stage: "parse" | "submit" = "parse";
      try {
        const parsed = readNativeCallback(raw, NATIVE_OAUTH_REDIRECT_BASE, expectedState);
        if (parsed.kind === "denied") {
          // The provider sent the person back without a code; treat it as the
          // deliberate cancellation it is instead of an invalid callback.
          settleDismissed();
          return;
        }
        stage = "submit";
        submitOAuthCallback({ state: expectedState, code: parsed.code });
      } catch (error) {
        recordOAuthCallbackFailure("deep-link", raw, expectedState, stage, error);
        // A deep link for this app that we cannot parse is a callback failure, not
        // a foreign link; report it instead of waiting for the timeout.
        if (error instanceof Error && error.message === "ACCOUNT_OAUTH_PROVIDER_FAILED") {
          settleCancel("ACCOUNT_OAUTH_PROVIDER_FAILED");
        } else if (
          typeof raw === "string" &&
          (raw.startsWith("lyre://account/callback") ||
            raw.startsWith("amble://account/callback") ||
            raw.startsWith("amble-foundation://account/callback") ||
            raw.startsWith("lyre-foundation://account/callback"))
        )
          sawInvalidCallback = true;
      }
    };
    const timer = setTimeout(settleCancel, OAUTH_FLOW_TIMEOUT_MS);
    const subscription = Linking.addEventListener("url", (event: { url: string }) => {
      submitUrl(event.url);
    });
    oauthCancel = settleDismissed;
    attempt = {
      expectedState,
      generation,
      resolve: settleUrl,
      reject: () => settleCancel(),
      cancel: settleDismissed,
      fail: (code) => settleCancel(code as OAuthFailure),
    };
    setPendingOAuthAttempt(attempt);
    void Linking.getInitialURL().then(
      (initial) => {
        if (!initial || settled || epoch !== generation) return undefined;
        submitUrl(initial);
        return undefined;
      },
      () => {
        return undefined;
      },
    );
    cancel = settleDismissed;
    fail = (code) => settleCancel(code);
  });
  return { outcome, cancel: () => cancel(), fail: (code) => fail(code) };
}
async function signInWithOAuthProvider(provider: OAuthProvider) {
  const config = accountServiceConfiguration();
  if (!config) throw new Error("ACCOUNT_SETUP_REQUIRED");
  if (oauthPending) throw new Error("ACCOUNT_REQUEST_INVALID");
  const generation = advanceAccountGeneration();
  cancelPasswordAttempt();
  cancelGoogleAttempt();
  applePending = false;
  oauthPending = provider;
  email = "";
  try {
    let verifier: string;
    let state: string;
    let authorizationUrl: string;
    try {
      verifier = toBase64Url(await Crypto.getRandomBytesAsync(32));
      const challenge = Buffer.from(
        await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier),
        "hex",
      )
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
      state = toBase64Url(await Crypto.getRandomBytesAsync(32));
      authorizationUrl = buildAuthorizeUrl(
        config.url,
        provider,
        nativeRedirectUrl(state),
        challenge,
      );
    } catch {
      // Randomness, digest or URL construction failed before we could open the
      // browser. Report a bounded code rather than the underlying error.
      throw new Error("ACCOUNT_OAUTH_SETUP_FAILED");
    }
    // Register the deep-link waiter BEFORE opening the browser. Otherwise a fast
    // provider callback can return before the listener exists and be missed.
    const callback = waitForOAuthCode(state, generation);
    // Present the provider inside the app: `ASWebAuthenticationSession` on iOS and
    // Custom Tabs on Android. Handing the person to the system browser loses the
    // app context, and the in-app sheet states the address they sign in to.
    //
    // The sheet and the waiter run together. iOS returns the redirect through the
    // session, while a redirected Custom Tab can also deliver it as a deep link.
    // Both paths settle the same single waiter, so neither outcome is lost when
    // one arrives before the other.
    void WebBrowser.openAuthSessionAsync(authorizationUrl, NATIVE_OAUTH_REDIRECT_BASE).then(
      (authSession) => {
        if (authSession.type === "success") {
          let stage: "parse" | "submit" = "parse";
          try {
            const parsed = readNativeCallback(authSession.url, NATIVE_OAUTH_REDIRECT_BASE, state);
            if (parsed.kind === "denied") {
              callback.cancel();
              return undefined;
            }
            stage = "submit";
            submitOAuthCallback({ state, code: parsed.code });
          } catch (error) {
            recordOAuthCallbackFailure("session", authSession.url, state, stage, error);
            callback.fail(
              error instanceof Error && error.message === "ACCOUNT_OAUTH_PROVIDER_FAILED"
                ? "ACCOUNT_OAUTH_PROVIDER_FAILED"
                : "ACCOUNT_OAUTH_CALLBACK_INVALID",
            );
          }
        } else if (authSession.type === "cancel" || authSession.type === "dismiss") {
          callback.cancel();
        } else if (authSession.type === "locked") {
          // Android only: device policy kept Custom Tabs from opening at all.
          callback.fail("ACCOUNT_OAUTH_OPEN_FAILED");
        }
        return undefined;
      },
      () => callback.fail("ACCOUNT_OAUTH_OPEN_FAILED"),
    );
    const outcome = await callback.outcome;
    if (outcome.kind === "cancelled") return;
    try {
      if (generation === epoch)
        try {
          await accept(
            await auth("token?grant_type=pkce", {
              auth_code: outcome.code,
              code_verifier: verifier,
            }),
            generation,
            provider,
          );
        } catch {
          throw new Error("ACCOUNT_OAUTH_EXCHANGE_FAILED");
        }
    } catch (error) {
      // A newer request already retired this attempt; its status wins.
      if (generation !== epoch) return;
      throw error;
    }
  } finally {
    if (generation === epoch) {
      oauthPending = null;
      oauthCancel = null;
    }
  }
}
let directoryListService: {
  url: string;
  key: string;
  read: ReturnType<typeof createHostDirectoryListTransport>;
} | null = null;
function directoryList(config: { url: string; key: string }) {
  if (directoryListService?.url !== config.url || directoryListService.key !== config.key)
    directoryListService = {
      ...config,
      read: createHostDirectoryListTransport(config, nativeFetch),
    };
  return directoryListService.read;
}

async function readAccountDirectory(
  _input: HostDirectoryReadRequest,
): Promise<HostDirectoryStatus> {
  const config = accountServiceConfiguration();
  if (!config)
    return {
      phase: "unconfigured",
      userId: null,
      code: "ACCOUNT_ACCESS_SETUP_REQUIRED",
      entries: [],
    };
  const signedOutResult = (): HostDirectoryStatus => ({
    phase: "signed-out",
    userId: null,
    code: "ACCOUNT_AUTH_REQUIRED",
    entries: [],
  });
  const staleResult = (): HostDirectoryStatus =>
    session
      ? {
          phase: "unavailable",
          userId: session.user.id,
          code: "ACCOUNT_ACCESS_UNAVAILABLE",
          entries: [],
        }
      : signedOutResult();
  const token = await getAccountAccessToken().catch(() => null);
  if (!token) return signedOutResult();
  // A restored session receives its user id only after refresh. Bind the bearer,
  // directory metadata and final response to the same account generation.
  const generation = epoch;
  const userId = session?.user.id ?? null;
  const current = () =>
    generation === epoch && session?.user.id === userId && session?.access_token === token;
  if (!userId || !current()) return staleResult();
  try {
    const raw = await directoryList(config)(token);
    if (!current()) return staleResult();
    const parsed = HostDirectoryEntriesSchema.safeParse(raw);
    if (!current()) return staleResult();
    if (!parsed.success)
      return { phase: "unavailable", userId, code: "ACCOUNT_ACCESS_UNAVAILABLE", entries: [] };
    const wall = Date.now();
    return {
      phase: "available",
      userId,
      code: null,
      // The service returns the lease id too; the account status contract is only
      // offer + expiry (see HostDirectoryStatusSchema and the desktop reader).
      entries: parsed.data.entries
        .filter((entry) => Date.parse(entry.expiresAt) > wall)
        .map((entry) => ({ offer: { ...entry.offer }, expiresAt: entry.expiresAt })),
    };
  } catch {
    return current()
      ? { phase: "unavailable", userId, code: "ACCOUNT_ACCESS_UNAVAILABLE", entries: [] }
      : staleResult();
  }
}
async function signInWithProvider(provider: string) {
  if (provider === "apple") await signInWithApple(provider);
  else if (provider === "google") await signInWithGoogle();
  else if (provider === "github") await signInWithOAuthProvider(provider);
  else throw new Error("ACCOUNT_PROVIDER_UNAVAILABLE");
}
const bridge: AccountSignInBridge = {
  directory: (input) => readAccountDirectory(input),
  async signInWithPassword(input) {
    if (!accountServiceConfiguration()) return status();
    if (
      typeof input?.email !== "string" ||
      input.email.length > 320 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())
    )
      throw new Error("ACCOUNT_EMAIL_INVALID");
    if (typeof input.password !== "string" || !input.password || input.password.length > 1024)
      throw new Error("ACCOUNT_PASSWORD_INVALID");
    if (passwordAttempt) throw new Error("ACCOUNT_REQUEST_INVALID");
    const generation = advanceAccountGeneration();
    const controller = new AbortController();
    passwordAttempt = controller;
    applePending = false;
    cancelOAuthAttempt();
    cancelGoogleAttempt();
    email = "";
    try {
      await accept(
        await exchangePassword(input.email.trim(), input.password, controller.signal),
        generation,
        "email",
      );
    } catch (error) {
      if (generation === epoch) throw error;
    } finally {
      if (passwordAttempt === controller) passwordAttempt = null;
    }
    return status();
  },
  deletion: (input) => deletion(input),
  async request(input: AccountRequest) {
    if (!accountServiceConfiguration()) return status();
    if (input.action === "signOut" || input.action === "cancelSignIn") {
      const token = session?.access_token;
      advanceAccountGeneration();
      clearHostWakeGrants();
      cancelPasswordAttempt();
      cancelOAuthAttempt();
      cancelGoogleAttempt();
      session = null;
      email = "";
      applePending = false;
      restored = true;
      backgroundRetryAt = 0;
      refreshFailures = 0;
      const cleanup = await Promise.allSettled([
        clearAccountPairings(token),
        writeStorage(() => SecureStore.deleteItemAsync(storageKey())),
        AsyncStorage.removeItem(signInMethodKey()).catch(() => {
          return undefined;
        }),
      ]);
      if (token)
        await auth("logout?scope=local", {}, token).catch(() => {
          return undefined;
        });
      if (cleanup.some((result) => result.status === "rejected"))
        throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
    } else if (input.action === "startEmail") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value) || input.value.length > 320)
        throw new Error("ACCOUNT_EMAIL_INVALID");
      const generation = advanceAccountGeneration();
      cancelPasswordAttempt();
      cancelOAuthAttempt();
      cancelGoogleAttempt();
      applePending = false;
      // Advance to the code step even when delivery is unavailable (for example a
      // review account that supplies its password in the code field).
      if (generation === epoch) email = input.value.trim();
      await auth("otp", { email: input.value.trim(), create_user: true }).catch((error) => {
        // A delivery failure (rate limit, mailer unavailable) must still advance to
        // the code step; a transport abort or timeout must surface.
        if (typeof (error as { status?: number } | null)?.status !== "number") throw error;
        return undefined;
      });
    } else if (input.action === "verifyEmail") {
      if (!email || typeof input.value !== "string" || !input.value || input.value.length > 1024)
        throw new Error("ACCOUNT_CODE_INVALID");
      const generation = epoch;
      const attemptEmail = email;
      try {
        await accept(
          await auth("verify", { email: attemptEmail, token: input.value, type: "email" }),
          generation,
          "email",
        );
      } catch {
        if (generation !== epoch) return status();
        // Review accounts sign in with an email + password; accept the password in
        // the same field only when no emailed code applies.
        await exchangePassword(attemptEmail, input.value)
          .then((result) => accept(result, generation, "email"))
          .catch((error) => {
            if (generation === epoch) throw error;
            return undefined;
          });
      }
      if (generation === epoch) email = "";
    } else if (input.action === "signInWithProvider") {
      await signInWithProvider(input.value);
    } else await getAccountAccessToken(input.action === "status");
    return status();
  },
};
const deletion = createDeletionClient({
  current: () => (session ? { userId: session.user.id, generation: epoch } : null),
  authorize: async () => {
    await getAccountAccessToken();
    return session
      ? { userId: session.user.id, generation: epoch, accessToken: session.access_token }
      : null;
  },
  clear: async (identity) => {
    if (isAccountSessionCurrent(identity.userId, identity.generation))
      await bridge.request({ action: "signOut" });
  },
  newReceipt: () =>
    Array.from(Crypto.getRandomBytes(32))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join(""),
  store: {
    async read() {
      if (!accountServiceConfiguration()) throw new Error("ACCOUNT_DELETION_SETUP_REQUIRED");
      const value = await SecureStore.getItemAsync(`${storageKey()}.deletions`);
      if (value && value.length > 4096) throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
      try {
        return value ? parseDeletionReceipts(JSON.parse(value)) : [];
      } catch {
        throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
      }
    },
    async write(receipts) {
      if (!accountServiceConfiguration()) throw new Error("ACCOUNT_DELETION_SETUP_REQUIRED");
      const value = JSON.stringify(parseDeletionReceipts(receipts));
      await writeStorage(() =>
        SecureStore.setItemAsync(`${storageKey()}.deletions`, value, {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        }),
      );
    },
  },
  send: async (input, authorization, receipt) => {
    const config = accountServiceConfiguration();
    if (!config) throw new Error("ACCOUNT_DELETION_SETUP_REQUIRED");
    return sendDeletionRequest({ config, fetcher: nativeFetch, input, authorization, receipt });
  },
});
export const getAccountBridge = () => bridge;
bridge.verificationRequired = createVerificationStatusReader({
  config: accountServiceConfiguration,
  identity: () => (session ? { userId: session.user.id, generation: epoch } : null),
  token: getAccountAccessToken,
  current: isAccountSessionCurrent,
  fetcher: nativeFetch as typeof fetch,
});
