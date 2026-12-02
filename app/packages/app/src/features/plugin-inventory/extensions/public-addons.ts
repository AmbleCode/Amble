import { z } from "zod";
import type { BuiltExtension, AgentOperation } from "./built-catalog";
import type { ExtensionDownloads, ReleasedExtension } from "./release-downloads";
import { catalogDemoSchema } from "./demo";
import { registryFetch } from "./transport";

/**
 * Public, first-party add-on feed. The bundled catalog stays authoritative for
 * anything it already ships; the feed can only add entries that are absent.
 * A feed entry is metadata plus an exact release artifact. It never installs or
 * enables anything: the existing download, checksum, source review and explicit
 * trust consent remain the install path.
 */
export const PUBLIC_ADDONS_URL =
  "https://raw.githubusercontent.com/AmbleCode/extensions/main/addons.json";
const ARTIFACT_BASE = "https://github.com/AmbleCode/amble-releases/releases/download/";
const MAX_BYTES = 256 * 1024;
const MAX_ARTIFACTS = 50;
const MAX_ARTIFACT_BYTES = 50 * 1024 * 1024;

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
        size: z.number().int().positive().max(MAX_ARTIFACT_BYTES),
      })
      .strict(),
  })
  .strict();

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

/** Bundled entries win; a feed entry with the same id is ignored. */
export function mergeAddonCatalog(
  bundled: readonly BuiltExtension[],
  publicAddons: readonly PublicAddon[],
): BuiltExtension[] {
  const known = new Set(bundled.map((entry) => entry.id));
  return [
    ...bundled,
    ...publicAddons.filter((addon) => !known.has(addon.entry.id)).map((a) => a.entry),
  ];
}

export function mergeAddonDownloads(
  publicAddons: readonly PublicAddon[],
  releases: ExtensionDownloads,
): ExtensionDownloads {
  const merged: Record<string, ReleasedExtension> = {};
  for (const addon of publicAddons) merged[addon.entry.id] = addon.download;
  for (const [id, download] of Object.entries(releases)) merged[id] = download;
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
