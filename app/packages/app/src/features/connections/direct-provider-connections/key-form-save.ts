import type { DirectKeyProvider } from "@getpaseo/protocol/direct-key-sources";
import type { ProviderKeyEntry, ProviderApiKeyEntry } from "@getpaseo/protocol/provider-keys";
import { checksKeyCredentials, type KeySetupOutcome } from "./key-sources";

export class PendingKeyVerificationError extends Error {
  constructor() {
    super(
      "The previous key check is still finishing. Wait for it to finish, then try again. (PROVIDER_KEY_CHECK_FAILED)",
    );
  }
}

export interface KeySaveAttempt {
  provider: DirectKeyProvider;
  name: string;
  id: string | null;
  /** The original request edited this id; a later-arriving id does not change that. */
  editing: boolean;
  finished: boolean;
  prepared?: boolean;
}

// Only unresolved public metadata survives a form close; no key is retained here.
const pendingKeySaves = new Map<string, KeySaveAttempt>();
export const pendingKeySave = (scope: string) => pendingKeySaves.get(scope) ?? null;
export function rememberKeySave(scope: string, attempt: KeySaveAttempt) {
  const existing = pendingKeySaves.get(scope);
  if (existing) return existing;
  pendingKeySaves.set(scope, attempt);
  return attempt;
}
export function forgetKeySave(scope: string, attempt: KeySaveAttempt) {
  if (pendingKeySaves.get(scope) === attempt) pendingKeySaves.delete(scope);
}

export function findAttemptedKey(entries: ProviderKeyEntry[], attempt: KeySaveAttempt) {
  return entries.find(
    (entry): entry is ProviderApiKeyEntry =>
      entry.kind !== "cli-account" &&
      entry.provider === attempt.provider &&
      (!attempt.id || entry.id === attempt.id) &&
      entry.name.trim().toLowerCase() === attempt.name.toLowerCase(),
  );
}

/** Cancel the UI wait and fence late activation; host RPCs keep their own authority. */
export async function waitForKeyRequest<T>(
  task: Promise<T>,
  controller: AbortController,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort = () => {};
  try {
    return await Promise.race([
      task,
      new Promise<never>((_resolve, reject) => {
        abort = () => reject(new Error("PROVIDER_KEY_CHECK_FAILED"));
        timer = setTimeout(() => controller.abort(), 30_000);
        controller.signal.addEventListener("abort", abort, { once: true });
        if (controller.signal.aborted) abort();
      }),
    ]);
  } finally {
    clearTimeout(timer);
    controller.signal.removeEventListener("abort", abort);
  }
}

/** Disable an owned saved profile even if the form closed during the save RPC. */
export async function completeKeySave(
  result: { entries: ProviderKeyEntry[]; diagnostic?: string },
  input: {
    provider: DirectKeyProvider;
    name: string;
    isCurrent: () => boolean;
    onKeySaved?: (entry: ProviderApiKeyEntry) => Promise<unknown>;
    onKeyReady?: (entry: ProviderApiKeyEntry, signal?: AbortSignal) => Promise<KeySetupOutcome>;
    signal?: AbortSignal;
    onPrepared?: () => void;
  },
): Promise<KeySetupOutcome> {
  if (result.diagnostic) return;
  if (!input.onKeySaved && !input.onKeyReady) {
    input.onPrepared?.();
    return;
  }
  const saved = result.entries.find(
    (entry): entry is ProviderApiKeyEntry =>
      entry.kind !== "cli-account" &&
      entry.provider === input.provider &&
      entry.name.toLowerCase() === input.name.trim().toLowerCase(),
  );
  if (!saved) throw new Error("PROVIDER_KEY_CHECK_FAILED");
  await input.onKeySaved?.(saved);
  input.onPrepared?.();
  if (!input.isCurrent()) return;
  return input.onKeyReady?.(saved, input.signal);
}

export function keySaveError(checking: boolean, source: string, failure?: unknown): string {
  if (failure instanceof PendingKeyVerificationError) return failure.message;
  if (!checking)
    return "The key could not be saved. Check this computer's connection and try again.";
  if (checksKeyCredentials(source))
    return "The key could not be verified. Check the key and this computer's connection, then try again. (PROVIDER_KEY_CHECK_FAILED)";
  return "The saved key could not be checked. Check the agent installation and this computer's connection, then try again. (PROVIDER_KEY_CHECK_FAILED)";
}
