import { createRequire } from "node:module";
import { z } from "zod";
import type { PublishedPlugin } from "@getpaseo/protocol/plugin-registry";
import { isListableLicense } from "../../../server/plugins/managed-source/license.js";
import type { CuratedRelease } from "./releases.js";

// Loaded with require, not a JSON import attribute: the packaged daemon reaches this module through a
// synchronous require(esm) path where Node rejects `with { type: "json" }` (ERR_IMPORT_ATTRIBUTE_MISSING).
const require = createRequire(import.meta.url);
const builtAddons = require("./built-addons.json") as unknown;

/**
 * Amble's own plugin list: the packages Amble builds, reviews and releases. Each entry is an
 * ordinary registry listing, so the gallery shows it like any other plugin. No third-party
 * catalogue is bundled or fetched; a registry another person configures is the only other source.
 */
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
  return RELEASED.map(releaseListing);
}

export function getCuratedPlugin(id: string): (CuratedListing & { readme: string }) | null {
  const released = RELEASED.find((candidate) => releaseId(candidate) === id);
  return released ? { ...releaseListing(released), readme: releaseOverview(released) } : null;
}

/** An Amble-released package to install by its verified download, or null for any other ID. */
export function getCuratedRelease(id: string): CuratedRelease | null {
  const entry = RELEASED.find((candidate) => releaseId(candidate) === id);
  return entry && entry.releaseTag
    ? { id: entry.id, version: entry.version, tag: entry.releaseTag }
    : null;
}
export { startPluginsInBackground } from "./background-start.js";
export { resolveCuratedRelease } from "./releases.js";
