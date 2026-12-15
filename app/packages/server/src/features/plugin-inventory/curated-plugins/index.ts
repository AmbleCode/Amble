import { createRequire } from "node:module";
import { z } from "zod";
import {
  PluginRegistryArtifactSchema,
  PluginRegistryIdSchema,
  PublishedPluginDetailSchema,
  PublishedPluginSchema,
  type PublishedPlugin,
} from "@getpaseo/protocol/plugin-registry";
import {
  declaresNoLicense,
  isListableLicense,
} from "../../../server/plugins/managed-source/license.js";
import type { CuratedRelease } from "./releases.js";

// Loaded with require, not a JSON import attribute: the packaged daemon reaches this module through a
// synchronous require(esm) path where Node rejects `with { type: "json" }` (ERR_IMPORT_ATTRIBUTE_MISSING).
const require = createRequire(import.meta.url);
const rawCatalog = require("./catalog.json") as unknown;
const builtAddons = require("./built-addons.json") as unknown;

/**
 * Amble's curated plugin list. Each audited entry becomes an ordinary registry listing, so the
 * gallery shows it like any other plugin and installs it by its `owner/slug` ID with the same
 * reviewed npm or git artifact. Only MIT and Apache-2.0 entries whose checks did not block
 * installation are listed.
 */
const CatalogEntrySchema = z.object({
  id: PluginRegistryIdSchema,
  name: z.string(),
  description: z.string(),
  author: z.object({ github: z.string(), name: z.string().optional() }),
  license: z.string().default(""),
  sourceUrl: z.string().url(),
  licenseUrl: z.string().url(),
  version: z.string(),
  categories: z.array(z.string()),
  artifact: PluginRegistryArtifactSchema,
  verification: z.object({
    status: z.string(),
    foundationVersion: z.string(),
    checkedAt: z.string(),
  }),
});
type CatalogEntry = z.infer<typeof CatalogEntrySchema>;

// A failed static check names a hold on installation; those entries stay out of the list.
const LISTED_STATUSES = new Set(["not-tested", "static-check-passed", "runtime-smoke-passed"]);

const STATUS_COPY: Record<string, string> = {
  "not-tested": "Not tested with Amble; runtime compatibility is unverified.",
  "static-check-passed": "Static check passed with Amble; runtime unverified.",
  "runtime-smoke-passed":
    "Runtime smoke check passed with Amble. Only isolated theme registration, schema validation and cleanup were checked.",
};

function load(): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  for (const raw of rawCatalog as unknown[]) {
    const parsed = CatalogEntrySchema.safeParse(raw);
    if (!parsed.success) continue;
    const entry = parsed.data;
    if (!isListableLicense(entry.license)) continue;
    if (!LISTED_STATUSES.has(entry.verification.status)) continue;
    entries.push(entry);
  }
  return entries;
}

const ALL_ENTRIES = load();

// Plugins whose published license text the first-boot check found to be some other license.
let excluded = new Set<string>();

/** Replaces the set of plugin IDs the license check hid from the list. */
export function setLicenseExclusions(ids: Iterable<string>): void {
  excluded = new Set(ids);
}

function visibleEntries(): CatalogEntry[] {
  return ALL_ENTRIES.filter((entry) => !excluded.has(entry.id));
}

/** The license texts the first-boot check reads, one per catalogued plugin. */
export function curatedLicenseSources(): Array<{ id: string; licenseUrl: string }> {
  // Unlicensed plugins have no text to compare, so they are never hidden by the check.
  return ALL_ENTRIES.filter((entry) => !declaresNoLicense(entry.license)).map((entry) => ({
    id: entry.id,
    licenseUrl: entry.licenseUrl,
  }));
}

function repositoryUrl(entry: CatalogEntry): string {
  // sourceUrl may point at a commit tree; the listing names the project.
  return entry.sourceUrl.replace(/\/(tree|blob)\/.*$/, "");
}

function toListing(entry: CatalogEntry): PublishedPlugin {
  const date = entry.verification.checkedAt;
  return PublishedPluginSchema.parse({
    id: entry.id,
    name: entry.name,
    description: entry.description,
    license: entry.license,
    categories: entry.categories,
    author: { github: entry.author.github, name: entry.author.name },
    repository: {
      url: repositoryUrl(entry),
      ...(entry.artifact.kind === "git" ? { commit: entry.artifact.commit } : {}),
    },
    artifact: entry.artifact,
    media: [],
    submittedAt: date,
    reviewedAt: date,
    updatedAt: date,
    publishedAt: date,
  });
}

function overview(entry: CatalogEntry): string {
  return [
    `# ${entry.name}`,
    "",
    entry.description,
    "",
    `- **Author:** ${entry.author.name ?? entry.author.github} (@${entry.author.github})`,
    `- **License:** [${entry.license}](${entry.licenseUrl})`,
    `- **Version:** ${entry.version}`,
    `- **Source:** ${entry.sourceUrl}`,
    "",
    "## Compatibility",
    "",
    `${STATUS_COPY[entry.verification.status] ?? ""} Checked against Amble foundation SDK ${entry.verification.foundationVersion}. A permissive license does not establish that this plugin will work for your setup.`,
  ].join("\n");
}

// Amble's own packages, released as ZIPs. Held packages and non-permissive licenses stay out.
const BuiltAddonSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/u),
  category: z.string(),
  name: z.string(),
  version: z.string(),
  license: z.string(),
  summary: z.string(),
  status: z.string(),
  releaseTag: z.string().optional(),
  requirements: z.array(z.string()).default([]),
});
type BuiltAddon = z.infer<typeof BuiltAddonSchema>;

const AMBLE_OWNER = "amble";
const RELEASED: BuiltAddon[] = (builtAddons as unknown[]).flatMap((raw) => {
  const parsed = BuiltAddonSchema.safeParse(raw);
  if (!parsed.success) return [];
  const entry = parsed.data;
  if (entry.status === "held" || !entry.releaseTag) return [];
  return isListableLicense(entry.license) ? [entry] : [];
});

/**
 * An Amble plugin listed from its own repository replaces the release ZIP of the same name: it is
 * listed once, and it installs, updates and is reviewed like any other plugin.
 */
const GIT_LISTED = new Set(ALL_ENTRIES.map((entry) => entry.id));
const RELEASE_ONLY = RELEASED.filter((entry) => !GIT_LISTED.has(releaseId(entry)));

function releaseId(entry: BuiltAddon): string {
  return `${AMBLE_OWNER}/${entry.id}`;
}

// The wire listing is open: an app that does not know the `release` artifact kind still lists it.
export type CuratedListing = Omit<PublishedPlugin, "artifact"> & {
  artifact: PublishedPlugin["artifact"] | { kind: "release"; version: string; tag: string };
};

function releaseListing(entry: BuiltAddon): CuratedListing {
  const date = "2026-11-17T00:00:00.000Z";
  return {
    id: releaseId(entry),
    name: entry.name,
    description: entry.summary,
    license: entry.license,
    // Add-ons are Amble plugins like the rest; the gallery has no separate Add-ons category.
    categories: ["amble"],
    author: { github: "AmbleCode", name: "Amble" },
    repository: { url: "https://github.com/AmbleCode/amble-releases" },
    artifact: { kind: "release", version: entry.version, tag: entry.releaseTag ?? "" },
    media: [],
    submittedAt: date,
    reviewedAt: date,
    updatedAt: date,
    publishedAt: date,
  };
}

function releaseOverview(entry: BuiltAddon): string {
  return [
    `# ${entry.name}`,
    "",
    entry.summary,
    "",
    "- **Author:** Amble",
    `- **License:** ${entry.license}`,
    `- **Version:** ${entry.version}`,
    "",
    ...(entry.requirements.length > 0
      ? ["## Requirements", "", ...entry.requirements.map((line) => `- ${line}`), ""]
      : []),
    "Installs from a checksummed Amble release; Amble verifies the download before it installs.",
  ].join("\n");
}

export function curatedPluginListings(): CuratedListing[] {
  return [...visibleEntries().map(toListing), ...RELEASE_ONLY.map(releaseListing)];
}

export function getCuratedPlugin(id: string): (CuratedListing & { readme: string }) | null {
  const released = RELEASE_ONLY.find((candidate) => releaseId(candidate) === id);
  if (released) return { ...releaseListing(released), readme: releaseOverview(released) };
  const entry = visibleEntries().find((candidate) => candidate.id === id);
  if (!entry) return null;
  return PublishedPluginDetailSchema.parse({ ...toListing(entry), readme: overview(entry) });
}

/** The reviewed artifact for an install or update by ID, or null when the ID is not curated. */
export function getCuratedArtifact(id: string) {
  return visibleEntries().find((candidate) => candidate.id === id)?.artifact ?? null;
}

/** An Amble-released package to install by its verified download, or null for any other ID. */
export function getCuratedRelease(id: string): CuratedRelease | null {
  const entry = RELEASE_ONLY.find((candidate) => releaseId(candidate) === id);
  return entry && entry.releaseTag
    ? { id: entry.id, version: entry.version, tag: entry.releaseTag }
    : null;
}
export { startPluginsInBackground } from "./background-start.js";
export { startFirstBootLicenseCheck } from "./license-check.js";
export { resolveCuratedRelease } from "./releases.js";

/** A commit of all zeros is a placeholder for a pin that does not exist yet. */
const PLACEHOLDER_COMMIT = /^0+$/u;

/**
 * Amble's own Git listing for the plugin with this ID, or null when it has none that can be
 * installed. The listing `amble/<id>` is the plugin `<id>`.
 */
export function getAmblePlugin(pluginId: string) {
  const id = `${AMBLE_OWNER}/${pluginId}`;
  const entry = visibleEntries().find((candidate) => candidate.id === id);
  if (!entry || entry.artifact.kind !== "git") return null;
  if (PLACEHOLDER_COMMIT.test(entry.artifact.commit)) return null;
  return { listingId: entry.id, version: entry.version, artifact: entry.artifact };
}
