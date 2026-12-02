export interface PreviewLoadState {
  url: string;
  isLoading: boolean;
  lastError: string | null;
  profilePartition?: string;
}
// Transient lease failures outlive removal of the browser record, until the
// owning session retries or unmounts. No URLs or credentials are retained here.
const sessionFailures = new Map<string, string>();
export function setPreviewSessionFailure(browserId: string, code: string | null) {
  if (code) sessionFailures.set(browserId, code);
  else sessionFailures.delete(browserId);
}
export function getPreviewSessionFailure(browserId: string) {
  return sessionFailures.get(browserId);
}
/** After this long without a loaded document the person is told the server is still loading. */
export const PREVIEW_SLOW_LOAD_MS = 30000;

/**
 * Keep the launcher visible until the private viewport finishes its document load.
 * A slow load is not a failure: this waits until the document loads, the viewport
 * reports an error or disconnects, or the launch is cancelled.
 */
export async function waitForPreviewDocument(input: {
  read(): PreviewLoadState | undefined;
  readFailure?(): string | undefined;
  isActive(): boolean;
  /** Called once when loading has taken longer than 30 seconds. */
  onSlow?(): void;
  sleep?: () => Promise<void>;
  now?: () => number;
}) {
  const now = input.now ?? Date.now;
  const slowAt = now() + PREVIEW_SLOW_LOAD_MS;
  let announcedSlow = false;
  let opened = false;
  while (input.isActive()) {
    const failure = input.readFailure?.();
    if (failure) throw new Error(failure);
    const browser = input.read();
    if (browser?.lastError || (opened && !browser)) throw new Error("PREVIEW_DISCONNECTED");
    if (browser?.profilePartition && browser.url !== "about:blank") {
      opened = true;
      if (!browser.isLoading) return;
    }
    if (!announcedSlow && now() >= slowAt) {
      announcedSlow = true;
      input.onSlow?.();
    }
    await (input.sleep?.() ?? new Promise<void>((resolve) => setTimeout(resolve, 100)));
  }
}
