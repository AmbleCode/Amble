import { z } from "zod";
import { addonArchiveLimit, LARGEST_ADDON_ARCHIVE_BYTES } from "./archive-limit";
import type { BuiltExtension, AgentOperation } from "./built-catalog";
import type { ExtensionDownloads, ReleasedExtension } from "./release-downloads";
import { catalogDemoSchema } from "./demo";
import { isNewerPluginVersion } from "./plugin-version";
import { registryFetch } from "./transport";

/**
 * Public, first-party add-on feed. It adds entries the app does not bundle, and it may update a
 * bundled plugin to a strictly newer version under the rules in `acceptFeedUpdate`; otherwise the
 * bundled entry stands. A feed entry is metadata plus an exact release artifact. It never installs
 * or enables anything: the existing download, checksum, source review and explicit trust consent
 * remain the install path, and an update installs only when the person confirms it.
 */
export const PUBLIC_ADDONS_URL =
  "https://raw.githubusercontent.com/AmbleCode/amble-plugins/main/public-addons.json";
const ARTIFACT_BASE = "https://github.com/AmbleCode/amble-plugins/releases/download/";
const MAX_BYTES = 256 * 1024;
const MAX_ARTIFACTS = 50;

const text = (maximum: number) =>
  z
    .string()
    .min(1)
    .max(maximum)
    .refine((value) => value.trim() === value);

const officialUrl = (value: string) => value.startsWith(ARTIFACT_BASE) && !/\s/u.test(value);

const operationSchema = z
  .strictObject({
    method: text(80).regex(/^[a-z][a-z0-9._-]*$/u),
    title: text(120),
    description: text(600),
  })
  .strict();

const addonSchema = z
  .strictObject({
    id: text(80).regex(/^[a-z][a-z0-9-]*$/u),
    category: z.enum(["plugin", "addon"]),
    name: text(80),
    version: text(60).regex(/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/u),
    license: text(40),
    summary: text(600),
    reason: text(600),
    requirements: z.array(text(500)).min(1).max(10),
    setup: z.array(text(500)).min(1).max(10),
    agentOperations: z.array(operationSchema).max(30).optional(),
    demo: catalogDemoSchema.optional(),
    artifact: z
      .strictObject({
        url: z.string().refine(officialUrl, "Expected an official release artifact URL"),
        checksums: z.string().refine(officialUrl, "Expected an official checksum URL"),
        sha256: z.string().regex(/^[a-f0-9]{64}$/u),
        size: z.number().int().positive().max(LARGEST_ADDON_ARCHIVE_BYTES),
      })
      .strict(),
  })
  .strict()
  .refine((addon) => addon.artifact.size <= addonArchiveLimit(addon.id), {
    message: "The add-on download is too large",
    path: ["artifact", "size"],
  });

const feedSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    revision: z.number().int().positive().refine(Number.isSafeInteger),
    addons: z.array(addonSchema).max(MAX_ARTIFACTS),
  })
  .strict();

export interface PublicAddon {
  entry: BuiltExtension;
  download: ReleasedExtension;
}

export interface PublicAddonCatalog {
  addons: PublicAddon[];
  revision: number;
}

export function parsePublicAddons(value: unknown): PublicAddonCatalog {
  const feed = feedSchema.parse(value);
  const seen = new Set<string>();
  const addons = feed.addons.map((addon) => {
    if (seen.has(addon.id)) throw new Error("PUBLIC_ADDONS_INVALID");
    seen.add(addon.id);
    const agentOperations: AgentOperation[] | undefined = addon.agentOperations?.map(
      (operation) => ({ ...operation }),
    );
    return {
      entry: {
        id: addon.id,
        category: addon.category,
        name: addon.name,
        version: addon.version,
        directory: `addons/${addon.id}`,
        license: addon.license,
        summary: addon.summary,
        status: "source",
        reason: addon.reason,
        requirements: [...addon.requirements],
        setup: [...addon.setup],
        ...(addon.demo ? { demo: addon.demo } : {}),
        ...(agentOperations ? { agentOperations } : {}),
      } satisfies BuiltExtension,
      download: {
        url: addon.artifact.url,
        sha256: addon.artifact.sha256,
        checksums: addon.artifact.checksums,
      } satisfies ReleasedExtension,
    };
  });
  return { addons, revision: feed.revision };
}

const UPDATE_LICENSES = new Set(["MIT", "Apache-2.0"]);
const RELEASE_TAG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;

/**
 * The release tag of an artifact at exactly `<base><tag>/<id>-<version>.zip` whose checksum file
 * is that release's shared or own list, the same shape the host accepts; otherwise null.
 */
export function officialArtifactTag(
  id: string,
  version: string,
  download: ReleasedExtension,
): string | null {
  const archive = `/${id}-${version}.zip`;
  if (!download.url.startsWith(ARTIFACT_BASE) || !download.url.endsWith(archive)) return null;
  const tag = download.url.slice(ARTIFACT_BASE.length, -archive.length);
  if (!RELEASE_TAG.test(tag)) return null;
  const checksums = ["SHA256SUMS-extensions.txt", `SHA256SUMS-${id}.txt`].map(
    (name) => `${ARTIFACT_BASE}${tag}/${name}`,
  );
  if (!checksums.includes(download.checksums) || !/^[a-f0-9]{64}$/u.test(download.sha256))
    return null;
  return tag;
}

/**
 * A feed entry may update a plugin the app already bundles only when it is the same plugin, of
 * the same category, strictly newer, still MIT or Apache-2.0, not held, and published as the exact
 * official release artifact. Anything else leaves the bundled entry as it is.
 */
export function acceptFeedUpdate(bundled: BuiltExtension, addon: PublicAddon): boolean {
  const { entry, download } = addon;
  return (
    entry.id === bundled.id &&
    entry.category === bundled.category &&
    bundled.status !== "held" &&
    UPDATE_LICENSES.has(entry.license) &&
    isNewerPluginVersion(entry.version, bundled.version) &&
    officialArtifactTag(entry.id, entry.version, download) !== null
  );
}

/** Feed updates that pass `acceptFeedUpdate`, by plugin id. */
export function feedUpdates(
  bundled: readonly BuiltExtension[],
  publicAddons: readonly PublicAddon[],
): Map<string, PublicAddon> {
  const byId = new Map(publicAddons.map((addon) => [addon.entry.id, addon]));
  const accepted = new Map<string, PublicAddon>();
  for (const entry of bundled) {
    const addon = byId.get(entry.id);
    if (addon && acceptFeedUpdate(entry, addon)) accepted.set(entry.id, addon);
  }
  return accepted;
}

/** The bundled entry at the feed's newer version; details the feed does not carry stay bundled. */
function updatedEntry(bundled: BuiltExtension, addon: PublicAddon): BuiltExtension {
  const { entry, download } = addon;
  return {
    ...bundled,
    name: entry.name,
    version: entry.version,
    license: entry.license,
    summary: entry.summary,
    reason: entry.reason,
    requirements: entry.requirements,
    setup: entry.setup,
    releaseTag: officialArtifactTag(entry.id, entry.version, download) ?? bundled.releaseTag,
    ...(entry.demo ? { demo: entry.demo } : {}),
    ...(entry.agentOperations ? { agentOperations: entry.agentOperations } : {}),
  };
}

/**
 * Bundled entries, each replaced by an accepted newer feed version, then feed entries the app
 * does not bundle. A feed entry for a bundled plugin that fails the update rules is ignored.
 */
export function mergeAddonCatalog(
  bundled: readonly BuiltExtension[],
  publicAddons: readonly PublicAddon[],
): BuiltExtension[] {
  const known = new Set(bundled.map((entry) => entry.id));
  const updates = feedUpdates(bundled, publicAddons);
  return [
    ...bundled.map((entry) => {
      const update = updates.get(entry.id);
      return update ? updatedEntry(entry, update) : entry;
    }),
    ...publicAddons.filter((addon) => !known.has(addon.entry.id)).map((a) => a.entry),
  ];
}

/**
 * Release downloads win over the feed, except for a plugin the feed updates: its download must be
 * the newer version's artifact, so the feed's wins there.
 */
export function mergeAddonDownloads(
  publicAddons: readonly PublicAddon[],
  releases: ExtensionDownloads,
  bundled: readonly BuiltExtension[] = [],
): ExtensionDownloads {
  const merged: Record<string, ReleasedExtension> = {};
  for (const addon of publicAddons) merged[addon.entry.id] = addon.download;
  for (const [id, download] of Object.entries(releases)) merged[id] = download;
  for (const [id, addon] of feedUpdates(bundled, publicAddons)) merged[id] = addon.download;
  return merged;
}

function invalid(): Error {
  return new Error("PUBLIC_ADDONS_INVALID");
}

/** Anonymous, bounded read of a fixed public URL; no host or account data. */
export async function loadPublicAddons(
  signal: AbortSignal,
  fetchImpl: typeof registryFetch = registryFetch,
): Promise<PublicAddonCatalog> {
  if (signal.aborted) throw new Error("PUBLIC_ADDONS_UNAVAILABLE");
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 10_000);
  try {
    const response = await fetchImpl(PUBLIC_ADDONS_URL, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: request.signal,
    });
    const length = response.headers.get("content-length");
    if (
      response.status !== 200 ||
      response.redirected ||
      (response.url && response.url !== PUBLIC_ADDONS_URL) ||
      response.headers.get("content-type")?.split(";", 1)[0].trim() !== "application/json" ||
      (length !== null && (!/^\d+$/u.test(length) || Number(length) > MAX_BYTES)) ||
      !response.body
    ) {
      throw new Error("PUBLIC_ADDONS_UNAVAILABLE");
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const result = await reader.read();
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
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw invalid();
    }
    return parsePublicAddons(value);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    request.abort();
  }
}
