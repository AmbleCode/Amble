import type { ProviderKeyEntry } from "@getpaseo/protocol/provider-keys";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import { checksKeyCredentials, type KeySetupOutcome } from "./key-sources";
import {
  PendingKeyVerificationError,
  waitForKeyRequest,
  type KeySaveAttempt,
} from "./key-form-save";

// Explicit renderer host scope, never credentials. Retain a pending attempt until
// its accepted mutation and retirement settle, even if its UI deadline expires.
const pendingVerifications = new Map<string, Map<string, ProviderKeyEntry>>();

/** Do not replace a credential while an accepted activation still owns it. */
export function assertKeyVerificationIdle(
  scope: string,
  attempt: Pick<KeySaveAttempt, "provider" | "name" | "id">,
) {
  const entries = pendingVerifications.get(scope)?.values() ?? [];
  for (const entry of entries) {
    if (
      entry.id === attempt.id ||
      (entry.provider === attempt.provider &&
        entry.name.trim().toLowerCase() === attempt.name.trim().toLowerCase())
    )
      throw new PendingKeyVerificationError();
  }
}

interface KeyVerificationDeps {
  checkProvider: (provider: string) => Promise<ProviderSetupState>;
  enableProvider: (provider: string) => Promise<unknown>;
  disableProvider: (provider: string) => Promise<unknown>;
  refreshProviders: (
    providers: string[],
  ) => Promise<readonly { provider: string; status: string; modelCount: number }[]>;
  isCurrent: () => boolean;
  signal?: AbortSignal;
  verificationScope?: string;
}

/** Shared credential/catalog activation owner for onboarding and Settings. */
export async function verifySavedProviderKey(
  entry: ProviderKeyEntry,
  deps: KeyVerificationDeps,
): Promise<KeySetupOutcome> {
  // Native sign-in accounts share credential/catalog logic, but retain their
  // existing lifecycle. This correction is limited to API-key entry.
  if (entry.kind === "cli-account") return verifyKey(entry, deps);
  const scope = deps.verificationScope;
  let pending = scope ? pendingVerifications.get(scope) : undefined;
  if (pending?.has(entry.id)) throw new PendingKeyVerificationError();
  if (scope && !pending) {
    pending = new Map();
    pendingVerifications.set(scope, pending);
  }
  pending?.set(entry.id, entry);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  deps.signal?.addEventListener("abort", cancel, { once: true });
  if (deps.signal?.aborted) cancel();
  const isCurrent = () => !controller.signal.aborted && deps.isCurrent();
  // Only retire the activation this check performed. A profile that was already
  // enabled belongs to its existing owner, and a check that never enabled must
  // not disable it on the way out.
  const wasEnabled = entry.enabled;
  let enableAttempted = false;
  let activated = false;
  let retired = false;
  const retire = async () => {
    if (wasEnabled || !enableAttempted || retired) return;
    retired = true;
    await deps.disableProvider(entry.id);
  };
  const enableProvider = async (id: string) => {
    enableAttempted = true;
    const result = await deps.enableProvider(id);
    activated = true;
    return result;
  };
  const task = verifyKey(entry, { ...deps, enableProvider, disableProvider: retire, isCurrent });
  const release = () => {
    pending?.delete(entry.id);
    if (scope && pending?.size === 0) pendingVerifications.delete(scope);
  };
  let retirement: Promise<unknown> = Promise.resolve();
  try {
    return await waitForKeyRequest(task, controller);
  } catch (failure) {
    // A completed activation can be waiting on a hung catalog read. Retire it
    // now, but leave a late enable to the activation task so it is disabled
    // after it completes and no early disable can precede the enable.
    if (controller.signal.aborted && activated) retirement = Promise.resolve().then(retire);
    throw failure;
  } finally {
    // Keep admission until both the accepted attempt and its retirement end.
    // Neither an old enable nor a delayed disable can race the next attempt.
    if (controller.signal.aborted) void Promise.allSettled([task, retirement]).then(release);
    else release();
    deps.signal?.removeEventListener("abort", cancel);
  }
}

async function verifyKey(
  entry: ProviderKeyEntry,
  {
    checkProvider,
    enableProvider,
    disableProvider,
    refreshProviders,
    isCurrent,
  }: KeyVerificationDeps,
): Promise<KeySetupOutcome> {
  if (!isCurrent()) return;
  try {
    const state = await checkProvider(entry.id);
    if (!isCurrent()) return;
    if (
      !state.installed ||
      state.login !== "idle" ||
      state.auth === "required" ||
      (checksKeyCredentials(entry.provider) && state.auth !== "authenticated") ||
      (state.canLogin && entry.kind !== "cli-account")
    )
      throw new Error("PROVIDER_KEY_CHECK_FAILED");
    if (state.auth !== "authenticated") return "unverified";
    await enableProvider(entry.id);
    if (!isCurrent()) {
      await disableProvider(entry.id);
      return;
    }
    const catalog = await refreshProviders([entry.id]);
    if (!isCurrent()) {
      await disableProvider(entry.id);
      return;
    }
    if (
      !catalog.some(
        (provider) =>
          provider.provider === entry.id && provider.status === "ready" && provider.modelCount > 0,
      )
    )
      throw new Error("PROVIDER_KEY_CHECK_FAILED");
  } catch (failure) {
    await disableProvider(entry.id);
    throw failure;
  }
}
