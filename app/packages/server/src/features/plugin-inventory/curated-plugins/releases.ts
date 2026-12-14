import type { AddonDownloadRequest } from "../addon-download/index.js";

/**
 * Amble's own packages (video editor, Amble Design, GitHub panel and the rest) are published as
 * checksummed ZIPs on `AmbleCode/amble-releases`. A gallery install of one resolves that release
 * here, then hands the verified download to the existing add-on installer.
 */
const API = "https://api.github.com/repos/AmbleCode/amble-releases/releases/tags/";
const LATEST_API = "https://api.github.com/repos/AmbleCode/amble-releases/releases/latest";
const DOWNLOAD = "https://github.com/AmbleCode/amble-releases/releases/download/";
const TAG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
const AMBLE_RELEASE_TAG = /^v\d+\.\d+\.\d+$/u;
const MAX_BODY_BYTES = 512 * 1024;

export interface CuratedRelease {
  id: string;
  version: string;
  tag: string;
}

interface Asset {
  name?: unknown;
  browser_download_url?: unknown;
  digest?: unknown;
  size?: unknown;
}

interface ReleasePayload {
  tag_name?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
}

export class CuratedReleaseError extends Error {
  constructor(readonly packageId: string) {
    super(`The ${packageId} release is not available as a verified Amble download.`);
    this.name = "CuratedReleaseError";
  }
}

function only(assets: Asset[], name: string, base: string, packageId: string): Asset | undefined {
  const matches = assets.filter((asset) => asset.name === name);
  if (matches.length > 1) throw new CuratedReleaseError(packageId);
  const [asset] = matches;
  if (asset && asset.browser_download_url !== base + name) throw new CuratedReleaseError(packageId);
  return asset;
}

async function fetchReleasePayload(
  url: string,
  packageId: string,
  fetcher: typeof fetch,
): Promise<ReleasePayload> {
  const response = await fetcher(url, {
    headers: { Accept: "application/vnd.github+json" },
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new CuratedReleaseError(packageId);
  const text = await response.text();
  if (text.length > MAX_BODY_BYTES) throw new CuratedReleaseError(packageId);
  return JSON.parse(text) as ReleasePayload;
}

function resolveReleaseTag(
  body: ReleasePayload,
  release: CuratedRelease,
  latest: boolean,
): string | null {
  if (
    typeof body.tag_name !== "string" ||
    !TAG.test(body.tag_name) ||
    body.draft !== false ||
    !Array.isArray(body.assets) ||
    body.assets.length > 200
  ) {
    return null;
  }
  if (latest) {
    return body.prerelease === false && AMBLE_RELEASE_TAG.test(body.tag_name)
      ? body.tag_name
      : null;
  }
  return body.tag_name === release.tag ? body.tag_name : null;
}

function resolveArchiveAsset(
  assets: Asset[],
  name: string,
  base: string,
  packageId: string,
): { sha256: string } | null {
  const archive = only(assets, name, base, packageId);
  if (
    !archive ||
    typeof archive.digest !== "string" ||
    !/^sha256:[a-f0-9]{64}$/u.test(archive.digest) ||
    !Number.isSafeInteger(archive.size) ||
    (archive.size as number) <= 0
  ) {
    return null;
  }
  return { sha256: archive.digest.slice(7) };
}

function resolveChecksumAsset(
  assets: Asset[],
  base: string,
  releaseId: string,
  latest: boolean,
): string | null {
  const shared = "SHA256SUMS-extensions.txt";
  const hasShared = Boolean(only(assets, shared, base, releaseId));
  if (latest) {
    const hasManifest = Boolean(only(assets, "amble-extensions.json", base, releaseId));
    return hasShared && hasManifest ? shared : null;
  }
  if (hasShared) return shared;
  const own = `SHA256SUMS-${releaseId}.txt`;
  return only(assets, own, base, releaseId) ? own : null;
}

function extractReleaseDownload(
  body: ReleasePayload,
  release: CuratedRelease,
  options: { latest: boolean },
): AddonDownloadRequest | null {
  const tag = resolveReleaseTag(body, release, options.latest);
  if (!tag || !Array.isArray(body.assets)) return null;
  const base = `${DOWNLOAD}${tag}/`;
  const assets = body.assets.filter(
    (asset): asset is Asset => Boolean(asset) && typeof asset === "object",
  );
  const checksums = resolveChecksumAsset(assets, base, release.id, options.latest);
  if (!checksums) return null;
  const name = `${release.id}-${release.version}.zip`;
  const archive = resolveArchiveAsset(assets, name, base, release.id);
  if (!archive) return null;
  return {
    id: release.id,
    version: release.version,
    url: base + name,
    checksumsUrl: base + checksums,
    sha256: archive.sha256,
  };
}

/** The exact published archive, checksum file and digest for one catalogued package version. */
export async function resolveCuratedRelease(
  release: CuratedRelease,
  fetcher: typeof fetch = fetch,
): Promise<AddonDownloadRequest> {
  if (!TAG.test(release.tag)) throw new CuratedReleaseError(release.id);
  // Prefer the latest stable Amble release when it ships this package, matching Settings > Plugins
  // so updated manifest ranges land immediately instead of pinning to an older standalone tag.
  try {
    const latestBody = await fetchReleasePayload(LATEST_API, release.id, fetcher);
    const resolved = extractReleaseDownload(latestBody, release, { latest: true });
    if (resolved) return resolved;
  } catch {
    // Fall back to the package's pinned release tag below.
  }
  const body = await fetchReleasePayload(`${API}${release.tag}`, release.id, fetcher);
  const resolved = extractReleaseDownload(body, release, { latest: false });
  if (!resolved) throw new CuratedReleaseError(release.id);
  return resolved;
}
