import { addonArchiveLimit } from "./archive-limit";
import { builtExtensions } from "./built-catalog";
import { registryFetch } from "./transport";

const RELEASES_URL = "https://api.github.com/repos/AmbleCode/amble-releases/releases";
export const EXTENSION_RELEASE_URL = `${RELEASES_URL}/latest`;
const RELEASE_TAG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
const AMBLE_RELEASE_TAG = /^v\d+\.\d+\.\d+$/u;
const MAX_BYTES = 256 * 1024;
export interface ReleasedExtension {
  url: string;
  sha256: string;
  checksums: string;
}
export type ExtensionDownloads = Readonly<Record<string, ReleasedExtension>>;

/** Exact public release carrying one package outside a Amble release; throws on an unsafe tag. */
export function extensionReleaseTagUrl(tag: string) {
  if (!RELEASE_TAG.test(tag)) throw new Error("MARKETPLACE_CATALOG_INVALID");
  return `${RELEASES_URL}/tags/${tag}`;
}

function invalid() {
  return new Error("MARKETPLACE_CATALOG_INVALID");
}

function releaseArchive(
  asset: Record<string, unknown>,
  base: string,
  name: string,
  checksumAsset: string,
  id: string,
): ReleasedExtension {
  if (
    asset.browser_download_url !== base + name ||
    typeof asset.digest !== "string" ||
    !/^sha256:[a-f0-9]{64}$/u.test(asset.digest) ||
    !Number.isSafeInteger(asset.size) ||
    (asset.size as number) <= 0 ||
    (asset.size as number) > addonArchiveLimit(id)
  )
    throw invalid();
  return {
    url: base + name,
    sha256: asset.digest.slice(7),
    checksums: base + checksumAsset,
  };
}

interface ReleaseAssets {
  tag: string;
  base: string;
  find(name: string): Record<string, unknown> | undefined;
}

function releaseAssets(value: unknown): ReleaseAssets {
  if (!value || typeof value !== "object") throw invalid();
  const release = value as Record<string, unknown>;
  if (
    typeof release.tag_name !== "string" ||
    !RELEASE_TAG.test(release.tag_name) ||
    release.draft !== false ||
    release.prerelease !== false ||
    !Array.isArray(release.assets) ||
    release.assets.length > 200
  )
    throw invalid();
  const tag = release.tag_name;
  const base = `https://github.com/AmbleCode/amble-releases/releases/download/${tag}/`;
  const assets = release.assets.filter(
    (asset): asset is Record<string, unknown> => Boolean(asset) && typeof asset === "object",
  );
  const find = (name: string) => {
    const matches = assets.filter((asset) => asset.name === name);
    if (matches.length > 1) throw invalid();
    return matches[0];
  };
  return { tag, base, find };
}

/** Require an asset's own URL to be this release's official download URL. */
function official(assets: ReleaseAssets, name: string) {
  const asset = assets.find(name);
  if (asset && asset.browser_download_url !== assets.base + name) throw invalid();
  return asset;
}

function checksumName(assets: ReleaseAssets, id: string) {
  const shared = "SHA256SUMS-extensions.txt";
  if (official(assets, shared)) return shared;
  const own = `SHA256SUMS-${id}.txt`;
  return official(assets, own) ? own : undefined;
}

/**
 * The newest Amble release may be a standalone package release instead. Only a real
 * `vX.Y.Z` release supplies the Amble extension set; anything else supplies nothing,
 * and each packaged release tag is read separately below.
 */
export function parseReleaseDownloads(value: unknown): ExtensionDownloads {
  const assets = releaseAssets(value);
  if (!AMBLE_RELEASE_TAG.test(assets.tag)) return {};
  const checksums = official(assets, "SHA256SUMS-extensions.txt");
  const manifest = official(assets, "amble-extensions.json");
  // Earlier releases have no extension artifacts; retain their normal catalog state.
  if (!checksums || !manifest) return {};
  const downloads: Record<string, ReleasedExtension> = {};
  for (const entry of builtExtensions) {
    if (entry.status === "held") continue;
    const name = `${entry.id}-${entry.version}.zip`;
    const asset = official(assets, name);
    if (!asset) continue;
    downloads[entry.id] = releaseArchive(
      asset,
      assets.base,
      name,
      "SHA256SUMS-extensions.txt",
      entry.id,
    );
  }
  return downloads;
}

/**
 * One package's own published release. The release must be the requested tag, be a
 * stable release, and expose the exact catalogued ZIP plus a checksum file.
 */
export function parseTaggedReleaseDownload(value: unknown, tag: string): ExtensionDownloads {
  const assets = releaseAssets(value);
  if (assets.tag !== tag) throw invalid();
  const downloads: Record<string, ReleasedExtension> = {};
  for (const entry of builtExtensions) {
    if (entry.status === "held") continue;
    const name = `${entry.id}-${entry.version}.zip`;
    const asset = official(assets, name);
    if (!asset) continue;
    const checksums = checksumName(assets, entry.id);
    // A download without a published checksum is not offered.
    if (!checksums) continue;
    downloads[entry.id] = releaseArchive(asset, assets.base, name, checksums, entry.id);
  }
  return downloads;
}

/** Anonymous, bounded public metadata. No host or account data enters the request. */
function releaseResponseBody(response: Response, url: string) {
  const length = response.headers.get("content-length");
  if (
    response.status !== 200 ||
    response.redirected ||
    (response.url && response.url !== url) ||
    response.headers.get("content-type")?.split(";", 1)[0].trim() !== "application/json" ||
    (length !== null && (!/^\d+$/u.test(length) || Number(length) > MAX_BYTES)) ||
    !response.body
  )
    throw new Error("MARKETPLACE_CATALOG_UNAVAILABLE");
  return response.body;
}

async function readRelease(
  url: string,
  signal: AbortSignal,
  fetchImpl: typeof registryFetch,
): Promise<unknown> {
  if (signal.aborted) throw new Error("MARKETPLACE_CATALOG_UNAVAILABLE");
  const request = new AbortController();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const abort = () => {
    request.abort();
    void reader?.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const timer = setTimeout(abort, 10_000);
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: request.signal,
    });
    if (request.signal.aborted) throw new Error("MARKETPLACE_CATALOG_UNAVAILABLE");
    reader = releaseResponseBody(response, url).getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const result = await reader.read();
      if (request.signal.aborted) throw new Error("MARKETPLACE_CATALOG_UNAVAILABLE");
      if (result.done) break;
      size += result.value.byteLength;
      if (size > MAX_BYTES) throw invalid();
      chunks.push(result.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    request.abort();
    await reader?.cancel().catch(() => undefined);
    reader?.releaseLock();
  }
}

/**
 * Every lookup degrades on its own: a release that is missing or fails validation only
 * leaves that entry without a download (reported through `onMissing`). The call rejects
 * only when the lookup was cancelled or EVERY lookup failed (e.g. the network is down).
 */
export async function loadReleaseDownloads(
  signal: AbortSignal,
  fetchImpl: typeof registryFetch = registryFetch,
  onMissing?: (id: string) => void,
): Promise<ExtensionDownloads> {
  const downloads: Record<string, ReleasedExtension> = {};
  let attempts = 0;
  let failures = 0;
  let firstFailure: unknown;
  const fail = (error: unknown) => {
    if (signal.aborted) throw error;
    failures += 1;
    firstFailure ??= error;
  };
  attempts += 1;
  try {
    Object.assign(
      downloads,
      parseReleaseDownloads(await readRelease(EXTENSION_RELEASE_URL, signal, fetchImpl)),
    );
  } catch (error) {
    fail(error);
  }
  for (const entry of builtExtensions) {
    if (!entry.releaseTag || downloads[entry.id] || entry.status === "held") continue;
    attempts += 1;
    try {
      const value = await readRelease(extensionReleaseTagUrl(entry.releaseTag), signal, fetchImpl);
      const resolved = parseTaggedReleaseDownload(value, entry.releaseTag)[entry.id];
      if (resolved) downloads[entry.id] = resolved;
    } catch (error) {
      fail(error);
      onMissing?.(entry.id);
    }
  }
  if (failures === attempts) throw firstFailure;
  return downloads;
}
