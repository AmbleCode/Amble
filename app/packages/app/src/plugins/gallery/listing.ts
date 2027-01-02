// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginListItem } from "@getpaseo/protocol/messages";
import {
  pluginFirstMediaImage,
  pluginLocalizedMedia,
  pluginLocalizedOverview,
  pluginLocalizedText,
  pluginMediaKind,
  type PluginListingDetail,
  type PluginListingIndex,
  type PluginListing,
} from "@getpaseo/protocol/plugin-registry";
import { installedFromRepository, type CommunityPlugin } from "./community/discovery";

export type DirectorySort = "popular" | "recent" | "name";
export const ALL_CATEGORIES = "all";

export interface DirectoryFilter {
  query: string;
  category: string;
  sort: DirectorySort;
}

/** The listing's name and description in the reader's language, falling back to English. */
export function listingText(listing: PluginListing, language: string) {
  return pluginLocalizedText(listing, language);
}

/** The listing's overview in the reader's language, falling back to English `readme`. */
export function listingOverview(listing: PluginListingDetail, language: string): string {
  return pluginLocalizedOverview(listing, language).overview.trim();
}

export function listingAuthor(listing: PluginListing): string {
  return listing.author.name ?? listing.author.github;
}

/** The author's GitHub avatar, the same picture the website shows. */
export function listingAuthorAvatar(listing: PluginListing): string {
  return `https://github.com/${encodeURIComponent(listing.author.github)}.png?size=40`;
}

/** The version a listing pins: the npm version, or the short Git commit. */
export function listingVersion(listing: PluginListing): string | undefined {
  return listing.artifact.version ?? listing.artifact.commit?.slice(0, 7);
}

/** Where a listing's code comes from: the npm package, or the repository. */
export function listingSource(listing: PluginListing): string {
  return listing.artifact.package ?? listing.repository.url;
}

/** Image media in display order for `language`, falling back to default images when localized media is video-only. */
export function listingImages(listing: PluginListing, language: string): string[] {
  const media = pluginLocalizedMedia(listing, language);
  const images = media.filter((url) => pluginMediaKind(url) === "image");
  if (images.length > 0 || media === listing.media) return images;
  return listing.media.filter((url) => pluginMediaKind(url) === "image");
}

/** First image URL for a card thumbnail in `language`, falling back to default media if localized media is video-only. */
export function listingFirstImage(listing: PluginListing, language: string): string | undefined {
  return pluginFirstMediaImage({ plugin: listing, locale: language });
}

/** "1.1k" style counts: one decimal below ten thousand, whole thousands above. */
export function formatInstallCount(count: number): string {
  if (count < 1000) return String(count);
  if (count < 10_000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${Math.round(count / 1000)}k`;
}

/** Formats an ISO timestamp like "Sep 26, 2026" in UTC, falling back to YYYY-MM-DD. */
export function formatPluginDate(iso: string): string {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return iso.slice(0, 10);
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The registry listing an installed plugin came from, if it came from one. */
export function installedListingId(plugin: PluginListItem): string | undefined {
  const identity = plugin.installation?.identity;
  if (!identity || identity.kind === "directory") return undefined;
  return identity.registry?.id;
}

/** Installed plugins by the listing they came from. */
export function installedByListing(plugins: readonly PluginListItem[]) {
  const byListing = new Map<string, PluginListItem>();
  for (const plugin of plugins) {
    const listingId = installedListingId(plugin);
    if (listingId) byListing.set(listingId, plugin);
  }
  return byListing;
}

export function matchesListingText(
  listing: PluginListing,
  language: string,
  normalizedQuery: string,
): boolean {
  const localized = listingText(listing, language);
  return [listing.name, listing.description, localized.name, localized.description].some((field) =>
    field.toLowerCase().includes(normalizedQuery),
  );
}

function matches(listing: PluginListing, language: string, query: string): boolean {
  return (
    !query ||
    listing.id.toLowerCase().includes(query) ||
    listingAuthor(listing).toLowerCase().includes(query) ||
    matchesListingText(listing, language, query)
  );
}

const SORTS: Record<DirectorySort, (left: PluginListing, right: PluginListing) => number> = {
  popular: (left, right) => (right.installs ?? 0) - (left.installs ?? 0),
  recent: (left, right) => right.updatedAt.localeCompare(left.updatedAt),
  name: (left, right) => left.name.localeCompare(right.name),
};

/** The directory's listings that pass the filter, in the chosen order. */
export function filterDirectory(
  index: PluginListingIndex,
  filter: DirectoryFilter,
  language: string,
): PluginListing[] {
  const query = filter.query.trim().toLowerCase();
  return index.plugins
    .filter(
      (listing) =>
        (filter.category === ALL_CATEGORIES || listing.categories.includes(filter.category)) &&
        matches(listing, language, query),
    )
    .sort(SORTS[filter.sort]);
}

/** Featured listings that exist, in the maintainer's order. */
export function featuredListings(index: PluginListingIndex): PluginListing[] {
  const byId = new Map(index.plugins.map((listing) => [listing.id, listing]));
  return index.featured.flatMap((id) => byId.get(id) ?? []);
}

export function categoryLabel(index: PluginListingIndex, slug: string): string {
  return index.categories.find((category) => category.slug === slug)?.label ?? slug;
}

/** Built and released by Amble, as opposed to a directory listing someone else submitted. */
export function isAmbleListing(listing: PluginListing): boolean {
  return listing.author.github.toLowerCase() === "amblecode";
}

/** `owner/name` when the listing's code is a whole GitHub repository, not a folder inside one. */
function listingRepository(listing: PluginListing): string | undefined {
  return /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(listing.repository.url)?.[1];
}

/** The plugin a listing put on the host, including one installed straight from its repository. */
export function installedForListing(
  listing: PluginListing,
  byListing: ReadonlyMap<string, PluginListItem>,
  plugins: readonly PluginListItem[],
): PluginListItem | undefined {
  const repository = listingRepository(listing);
  return (
    byListing.get(listing.id) ??
    (repository
      ? installedFromRepository(
          plugins.filter((plugin) => !installedListingId(plugin)),
          repository,
        )
      : undefined)
  );
}

export type PluginEntry =
  | { kind: "listing"; key: string; amble: boolean; listing: PluginListing }
  | { kind: "community"; key: string; amble: boolean; plugin: CommunityPlugin };

/**
 * The directory and the GitHub topic as one list: Amble's first, then everyone else's. A repository
 * the directory lists appears once, as its reviewed listing. Community plugins have no category.
 */
export function mergePluginEntries({
  listings,
  directory,
  community,
  filter,
}: {
  /** The directory's listings that pass the filter, in order. */
  listings: readonly PluginListing[];
  /** Every directory listing, so a filter cannot bring back a duplicate. */
  directory: readonly PluginListing[];
  community: readonly CommunityPlugin[];
  filter: DirectoryFilter;
}): PluginEntry[] {
  const listed = new Set(directory.map((listing) => listingRepository(listing)?.toLowerCase()));
  const needle = filter.query.trim().toLowerCase();
  const found = community.filter(
    (plugin) =>
      filter.category === ALL_CATEGORIES &&
      !listed.has(plugin.repository.toLowerCase()) &&
      [plugin.name, plugin.description, plugin.repository]
        .join("\n")
        .toLowerCase()
        .includes(needle),
  );
  // GitHub's order is by stars; only the name order applies to both sources.
  if (filter.sort === "name") found.sort((left, right) => left.name.localeCompare(right.name));
  const entries: PluginEntry[] = [
    ...listings.map((listing) => ({
      kind: "listing" as const,
      key: listing.id,
      amble: isAmbleListing(listing),
      listing,
    })),
    ...found.map((plugin) => ({
      kind: "community" as const,
      key: `community:${plugin.repository}`,
      amble: plugin.official,
      plugin,
    })),
  ];
  return entries.sort((left, right) => Number(right.amble) - Number(left.amble));
}
