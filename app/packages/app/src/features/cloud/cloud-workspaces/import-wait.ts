export type ImportWaitResult = "ready" | "unconfirmed";

export interface ImportWaitOptions {
  revision: string;
  poll(): Promise<string | null>;
  attempts?: number;
  intervalMs?: number;
  sleep?(milliseconds: number): Promise<void>;
  isCurrent?(): boolean;
}

/**
 * Waits for the cloud runtime's own imported revision, never for the source
 * upload receipt. A bounded window keeps an absent acknowledgement visible
 * instead of turning it into a success.
 */
export async function waitForImportedRevision(
  options: ImportWaitOptions,
): Promise<ImportWaitResult> {
  const attempts = options.attempts ?? 15;
  const intervalMs = options.intervalMs ?? 2000;
  const sleep =
    options.sleep ??
    ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  if (!Number.isSafeInteger(attempts) || attempts < 1) throw new Error("CLOUD_IMPORT_WAIT_INVALID");
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (options.isCurrent?.() === false) return "unconfirmed";
    if (attempt > 0) await sleep(intervalMs);
    if (options.isCurrent?.() === false) return "unconfirmed";
    const imported = await options.poll().catch(() => null);
    if (options.isCurrent?.() === false) return "unconfirmed";
    if (imported === options.revision) return "ready";
  }
  return "unconfirmed";
}
