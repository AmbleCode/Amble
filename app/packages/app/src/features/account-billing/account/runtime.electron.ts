import { getDesktopHost, type AccountStatus } from "@/desktop/host";
import {
  clearHostWakeGrants,
  rearmHostWakeSync,
} from "@/features/host-presence/host-wake/runtime/index";
import type { AccountSignInBridge } from "./sign-in";
import { notifyAccountSession } from "./session-events";
import { clearAccountPairings } from "./pairing-lifecycle";

export const supportsAccountProviders = true;
export const supportsAppleSignIn = true;

/**
 * Electron account runtime.
 *
 * The authorized desktop bridge owns the real account session in Main; the
 * renderer only caches what a request reported, because the wake account gate
 * needs a synchronous answer at offline UDP send time. Every `request` through
 * the returned bridge updates that cache and drives the host-wake lifecycle.
 *
 * A mutation fence makes stale responses harmless: a sign-out/cancel clears the
 * cache synchronously (before its own response) and every in-flight request is
 * fenced, so a status or refresh that began earlier cannot resolve connected
 * afterwards and resurrect the session or rearm wake. No token or auth flow
 * changes here.
 */
let epoch = 0;
let sessionUserId: string | null = null;
// Observational startup reads can discover an existing account without retiring
// its durable drafts. Explicit auth mutations permanently end this allowance.
let initialDiscoveryAllowed = true;
let mutationFence = 0;
/**
 * An auth mutation (sign-out/cancel) is in flight. Observational responses must
 * not commit while one is pending or was pending when they started: a status
 * that starts after sign-out begins but resolves connected must not resurrect
 * the session and then fence out the real signed-out response.
 */
let authMutationPending = false;
const wrappedBridges = new WeakMap<AccountSignInBridge, AccountSignInBridge>();

const SIGN_OUT_ACTIONS = new Set(["signOut", "cancelSignIn"]);
const SIGN_IN_ACTIONS = new Set(["signInWithProvider", "startEmail", "verifyEmail"]);

function actionOf(input: unknown): string | undefined {
  const action = (input as { action?: unknown } | null | undefined)?.action;
  return typeof action === "string" ? action : undefined;
}

function clearCachedSession(retireUnknown = false): void {
  mutationFence += 1;
  clearHostWakeGrants();
  if (sessionUserId === null) {
    if (retireUnknown) {
      epoch += 1;
      notifyAccountSession();
    }
    return;
  }
  sessionUserId = null;
  epoch += 1;
  notifyAccountSession();
}

function observeAccountStatus(status: AccountStatus, alreadyCleared = false): AccountStatus {
  const connected = status.phase === "connected" && typeof status.userId === "string";
  if (connected) {
    const userId = status.userId as string;
    const isNewSession = sessionUserId === null || sessionUserId !== userId;
    if (isNewSession) {
      const initialDiscovery = initialDiscoveryAllowed && sessionUserId === null;
      initialDiscoveryAllowed = false;
      if (sessionUserId !== null) clearHostWakeGrants();
      sessionUserId = userId;
      epoch += 1;
      notifyAccountSession(initialDiscovery ? "initial-discovery" : "retirement");
      mutationFence += 1;
      rearmHostWakeSync();
    }
    return status;
  }
  // Only an explicit signed-out/unconfigured transition clears the cached
  // session; transient phases keep it so wake stays available while offline.
  if (status.phase === "signed-out" || status.phase === "unconfigured") {
    // A sign-out mutation already cleared persistence before dispatch.
    if (!alreadyCleared) clearCachedSession();
  }
  return status;
}

export function getAccountBridge(): AccountSignInBridge | undefined {
  const raw = getDesktopHost()?.account;
  if (!raw) return undefined;
  const existing = wrappedBridges.get(raw);
  if (existing) return existing;
  const wrapper: AccountSignInBridge = {
    ...raw,
    request: async (input) => {
      const action = actionOf(input);
      const isSignOut = action !== undefined && SIGN_OUT_ACTIONS.has(action);
      const isSignIn = action !== undefined && SIGN_IN_ACTIONS.has(action);
      const isMutation = isSignOut || isSignIn;
      if (isMutation) initialDiscoveryAllowed = false;
      if (isSignOut) {
        // Start-of-mutation invalidation: the cache flips to signed-out before
        // the bridge answers, so nothing in flight can re-apply the old session.
        clearCachedSession(true);
        authMutationPending = true;
      } else if (isSignIn) {
        // A newer sign-in supersedes anything still pending.
        mutationFence += 1;
        authMutationPending = true;
      }
      const fence = mutationFence;
      const wasPending = authMutationPending;
      try {
        // Read pairing metadata before Main clears its protected store. Both
        // owners still clear independently if the other operation fails.
        let finish!: () => void;
        const mainDone = new Promise<void>((resolve) => {
          finish = resolve;
        });
        const pairingCleanup =
          isSignOut && action === "signOut"
            ? clearAccountPairings(undefined, mainDone)
            : Promise.resolve();
        const results = await Promise.allSettled([
          raw.request(input).finally(finish),
          pairingCleanup,
        ]);
        const response = results[0];
        if (response.status === "rejected") throw response.reason;
        if (results[1].status === "rejected") throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
        const status = response.value;
        if (fence !== mutationFence) return status;
        if (isMutation) {
          authMutationPending = false;
          return observeAccountStatus(status, isSignOut);
        }
        // Observation during an auth mutation window never commits.
        if (wasPending || authMutationPending) return status;
        return observeAccountStatus(status);
      } catch (error) {
        if (isMutation && fence === mutationFence) authMutationPending = false;
        throw error;
      }
    },
  };
  // The optional password capability lives on its own IPC call rather than the
  // credential-free request contract, so it gets the same mutation fence here.
  const password =
    typeof raw.signInWithPassword === "function" ? raw.signInWithPassword.bind(raw) : undefined;
  if (password) {
    wrapper.signInWithPassword = async (input) => {
      initialDiscoveryAllowed = false;
      mutationFence += 1;
      authMutationPending = true;
      const fence = mutationFence;
      try {
        const status = await password(input);
        if (fence !== mutationFence) return status;
        authMutationPending = false;
        return observeAccountStatus(status);
      } catch (error) {
        if (fence === mutationFence) authMutationPending = false;
        throw error;
      }
    };
  }
  // Main clears only the account matching a completed deletion receipt. Observe
  // its resulting public status so wake storage is retired here as well; a
  // newer account remains protected by the existing observation fence.
  const deletion = raw.deletion?.bind(raw);
  if (deletion) {
    wrapper.deletion = async (input) => {
      const result = await deletion(input);
      if (result.phase === "completed") await wrapper.request({ action: "status" });
      return result;
    };
  }
  wrappedBridges.set(raw, wrapper);
  return wrapper;
}

/** Cached session generation; read synchronously by the wake account gate. */
export const getAccountSessionGeneration = () => epoch;
export const isAccountSessionCurrent = (userId: string, generation: number) =>
  sessionUserId !== null && generation === epoch && sessionUserId === userId;
export async function getAccountAccessToken(): Promise<string | null> {
  return null;
}
export function accountServiceConfiguration(): { url: string; key: string } | null {
  return null;
}
