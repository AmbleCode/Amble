import path from "node:path";
import { statSync } from "node:fs";
import { integrationCredentialPath, type IntegrationCredentialProviderId } from "./credentials.js";

/** Only active cancellation handles live here; no credentials or services are retained. */
const activeReads = new Map<string, Set<AbortController>>();

export class IntegrationCredentialChangedError extends Error {
  constructor() {
    super("The saved integration connection changed. Read the link again.");
    this.name = "IntegrationCredentialChangedError";
  }
}

function credentialKey(home: string, provider: IntegrationCredentialProviderId): string {
  const file = path.resolve(integrationCredentialPath(home, provider));
  return process.platform === "win32" ? file.toLowerCase() : file;
}

function fileVersion(file: string): string | undefined {
  try {
    const stat = statSync(file, { bigint: true });
    // Loading private files can chmod them; ctime is not a credential revision.
    return stat.isFile() ? [stat.dev, stat.ino, stat.size, stat.mtimeNs].join(":") : undefined;
  } catch {
    return undefined;
  }
}

export function invalidateIntegrationCredentialReads(
  home: string,
  provider: IntegrationCredentialProviderId,
): void {
  for (const read of activeReads.get(credentialKey(home, provider)) ?? []) {
    read.abort(new IntegrationCredentialChangedError());
  }
}

/** Race the whole operation too, so an injected transport cannot hold revoked work open. */
export async function withIntegrationCredentialRead<T>(
  home: string,
  provider: IntegrationCredentialProviderId,
  callerSignal: AbortSignal | undefined,
  read: (signal: AbortSignal, assertCurrent: () => void) => Promise<T>,
): Promise<T> {
  callerSignal?.throwIfAborted();
  const key = credentialKey(home, provider);
  const version = fileVersion(key);
  const controller = new AbortController();
  const signal = callerSignal
    ? AbortSignal.any([callerSignal, controller.signal])
    : controller.signal;
  const reads = activeReads.get(key) ?? new Set<AbortController>();
  activeReads.set(key, reads);
  reads.add(controller);
  const assertCurrent = () => {
    callerSignal?.throwIfAborted();
    if (fileVersion(key) !== version) controller.abort(new IntegrationCredentialChangedError());
    signal.throwIfAborted();
  };
  let rejectAbort!: (reason: unknown) => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => rejectAbort(signal.reason);
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    const result = await Promise.race([read(signal, assertCurrent), aborted]);
    assertCurrent();
    return result;
  } catch (error) {
    assertCurrent();
    throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
    reads.delete(controller);
    if (reads.size === 0) activeReads.delete(key);
  }
}
