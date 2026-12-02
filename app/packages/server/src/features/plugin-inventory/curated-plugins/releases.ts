import type { AddonDownloadRequest } from "../addon-download/index.js";

/**
 * Amble's own packages (video editor, Amble Design, GitHub panel and the rest) are published as
 * checksummed ZIPs on `AmbleCode/amble-releases`. A gallery install of one resolves that release
 * here, then hands the verified download to the existing add-on installer.
 */
const API = "https://api.github.com/repos/AmbleCode/amble-releases/releases/tags/";
const DOWNLOAD = "https://github.com/AmbleCode/amble-releases/releases/download/";
const TAG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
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

/** The exact published archive, checksum file and digest for one catalogued package version. */
export async function resolveCuratedRelease(
  release: CuratedRelease,
  fetcher: typeof fetch = fetch,
): Promise<AddonDownloadRequest> {
  if (!TAG.test(release.tag)) throw new CuratedReleaseError(release.id);
  const response = await fetcher(`${API}${release.tag}`, {
    headers: { Accept: "application/vnd.github+json" },
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new CuratedReleaseError(release.id);
  const text = await response.text();
  if (text.length > MAX_BODY_BYTES) throw new CuratedReleaseError(release.id);
  const body = JSON.parse(text) as {
    tag_name?: unknown;
    draft?: unknown;
    assets?: unknown;
  };
  if (
    body.tag_name !== release.tag ||
    body.draft !== false ||
    !Array.isArray(body.assets) ||
    body.assets.length > 200
  )
    throw new CuratedReleaseError(release.id);
  const base = `${DOWNLOAD}${release.tag}/`;
  const assets = body.assets.filter(
    (asset): asset is Asset => Boolean(asset) && typeof asset === "object",
  );
  const name = `${release.id}-${release.version}.zip`;
  const archive = only(assets, name, base, release.id);
  if (
    !archive ||
    typeof archive.digest !== "string" ||
    !/^sha256:[a-f0-9]{64}$/u.test(archive.digest) ||
    !Number.isSafeInteger(archive.size) ||
    (archive.size as number) <= 0
  )
    throw new CuratedReleaseError(release.id);
  const shared = "SHA256SUMS-extensions.txt";
  const own = `SHA256SUMS-${release.id}.txt`;
  const checksums = only(assets, shared, base, release.id)
    ? shared
    : only(assets, own, base, release.id)
      ? own
      : null;
  if (!checksums) throw new CuratedReleaseError(release.id);
  return {
    id: release.id,
    version: release.version,
    url: base + name,
    checksumsUrl: base + checksums,
    sha256: archive.digest.slice(7),
  };
}
