import type { UploadPreviewSource } from "./upload-preview-source";

// One resolved preview per artifact for the session. A tile and the viewer opened from it
// share the bytes, and reopening the artifacts sheet does not re-download the file. Entries
// expire so a file the agent rewrote in place is not served stale forever, and the cap
// bounds retained entries; dropping an entry does not revoke a web object URL still in use,
// matching the loaders' existing lifetime.
const MAX_CACHED_PREVIEWS = 128;
const PREVIEW_TTL_MS = 5 * 60 * 1000;

interface CachedPreview {
  source: UploadPreviewSource;
  cachedAt: number;
}

const cachedPreviews = new Map<string, CachedPreview>();
const inFlightPreviews = new Map<string, Promise<UploadPreviewSource>>();

export function getCachedUploadPreview(key: string): UploadPreviewSource | undefined {
  const entry = cachedPreviews.get(key);
  if (!entry) {
    return undefined;
  }
  if (Date.now() - entry.cachedAt > PREVIEW_TTL_MS) {
    cachedPreviews.delete(key);
    return undefined;
  }
  cachedPreviews.delete(key);
  cachedPreviews.set(key, entry);
  return entry.source;
}

export function setCachedUploadPreview(key: string, source: UploadPreviewSource): void {
  const now = Date.now();
  // Expired previews are no longer useful warm entries. Reclaim their cache references
  // when new work arrives, rather than retaining their text until that exact key is read.
  // Mounted viewers own their source independently; URLs and in-flight loads stay live.
  for (const [cachedKey, entry] of cachedPreviews) {
    if (now - entry.cachedAt > PREVIEW_TTL_MS) {
      cachedPreviews.delete(cachedKey);
    }
  }
  cachedPreviews.delete(key);
  cachedPreviews.set(key, { source, cachedAt: now });
  while (cachedPreviews.size > MAX_CACHED_PREVIEWS) {
    const oldest = cachedPreviews.keys().next().value;
    if (oldest === undefined) {
      return;
    }
    cachedPreviews.delete(oldest);
  }
}

export function getInFlightUploadPreview(key: string): Promise<UploadPreviewSource> | undefined {
  return inFlightPreviews.get(key);
}

export function trackInFlightUploadPreview(
  key: string,
  pending: Promise<UploadPreviewSource>,
): void {
  inFlightPreviews.set(key, pending);
}

export function settleInFlightUploadPreview(
  key: string,
  pending: Promise<UploadPreviewSource>,
): void {
  if (inFlightPreviews.get(key) === pending) {
    inFlightPreviews.delete(key);
  }
}

export function clearUploadPreviewCacheForTests(): void {
  cachedPreviews.clear();
  inFlightPreviews.clear();
}
