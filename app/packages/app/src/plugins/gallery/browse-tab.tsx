// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import type { PluginListingIndex, PluginListing } from "@getpaseo/protocol/plugin-registry";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { useContainerWidthBelow } from "@/hooks/use-container-width";
import { usePluginActions } from "./actions";
import { ListingInstallControl } from "./install-control";
import {
  ALL_CATEGORIES,
  categoryLabel,
  featuredListings,
  filterDirectory,
  formatInstallCount,
  listingAuthor,
  listingAuthorAvatar,
  listingText,
  type DirectorySort,
} from "./listing";
import { usePluginOperation } from "./operations";
import { PluginRow } from "./plugin-row";
import { usePluginDirectory, usePrefetchPluginListing } from "./queries";
import { buildPluginListingRoute } from "./routes";
import { PluginRowsSkeleton } from "./skeletons";
import { pluginErrorText } from "./error-text";

const SORTS: DirectorySort[] = ["popular", "recent", "name"];
const FEATURED_TWO_COLUMNS = 700;
const LISTING_PAGE = 50;

// The host's bundled catalog remains available when the configured registry is offline.
const FEATURED_AMBLE_RELEASES = [
  "amble/terminal-appearance",
  "amble/amble-notebooks",
  "amble/amble-design",
  "amble/code-safety",
];

/** "author · 1.1k installs". */
export function useListingMeta() {
  const { t } = useTranslation();
  return useCallback(
    (listing: PluginListing) =>
      listing.installs === undefined
        ? listingAuthor(listing)
        : `${listingAuthor(listing)} · ${t("settings.plugins.gallery.installs", {
            count: listing.installs,
            installs: formatInstallCount(listing.installs),
          })}`,
    [t],
  );
}

function ListingRow({
  serverId,
  listing,
  installedPlugin,
  uninstalling,
  onInstall,
  onUninstall,
  onPrepareOpen,
}: {
  serverId: string;
  listing: PluginListing;
  installedPlugin?: PluginListItem;
  uninstalling: boolean;
  onInstall(listing: PluginListing): void;
  onUninstall(plugin: PluginListItem): void;
  onPrepareOpen(listingId: string): void;
}) {
  const { t, i18n } = useTranslation();
  const meta = useListingMeta();
  const operation = usePluginOperation(serverId, listing.id);
  const { name, description } = listingText(listing, i18n.language);
  const reviewed = listing.scorecardSummary?.review?.status === "passed";
  const label = reviewed ? `${name}, ${t("settings.explore.reviewed")}` : name;
  const open = useCallback(
    () => router.push(buildPluginListingRoute(serverId, listing.id)),
    [listing.id, serverId],
  );
  const prepare = useCallback(() => onPrepareOpen(listing.id), [listing.id, onPrepareOpen]);
  const badge = useMemo(
    () =>
      reviewed ? (
        <Text style={styles.reviewedBadge} accessibilityElementsHidden>
          {"\u2713"}
        </Text>
      ) : undefined,
    [reviewed],
  );
  return (
    <PluginRow
      name={name}
      icon={listing.icon}
      description={description}
      meta={`${t("settings.explore.plugin")} \u00b7 ${meta(listing)}`}
      badge={badge}
      authorAvatar={listingAuthorAvatar(listing)}
      error={!installedPlugin && operation?.status === "failed" ? operation.error : undefined}
      onPress={open}
      onPrepareOpen={prepare}
      accessibilityLabel={label}
      testID={`plugin-listing-${listing.id}`}
    >
      <ListingInstallControl
        listing={listing}
        installedPlugin={installedPlugin}
        operation={operation}
        uninstalling={uninstalling}
        onInstall={onInstall}
        onUninstall={onUninstall}
      />
    </PluginRow>
  );
}

function FilterOption<Value extends string>({
  option,
  selected,
  onChange,
}: {
  option: { value: Value; label: string };
  selected: boolean;
  onChange(value: Value): void;
}) {
  const select = useCallback(() => onChange(option.value), [onChange, option.value]);
  return (
    <DropdownMenuItem selected={selected} onSelect={select}>
      {option.label}
    </DropdownMenuItem>
  );
}

function FilterMenu<Value extends string>({
  label,
  value,
  options,
  onChange,
  testID,
}: {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange(value: Value): void;
  testID: string;
}) {
  const selected = options.find((option) => option.value === value)?.label ?? value;
  return (
    <DropdownMenu>
      <DropdownTrigger
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected}`}
        testID={testID}
      >
        {selected}
      </DropdownTrigger>
      <DropdownMenuContent side="bottom" align="start" width={220} sheetTitle={label}>
        {options.map((option) => (
          <FilterOption
            key={option.value}
            option={option}
            selected={option.value === value}
            onChange={onChange}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The listings in pages: the directory has hundreds, and rendering them all makes switching to
 * Browse and typing in search lag. A new query, category or sort starts again at the first page.
 */
function ListingList({
  serverId,
  listings,
  installed,
  onInstall,
  onPrepareOpen,
  grid = false,
}: {
  serverId: string;
  listings: PluginListing[];
  installed: ReadonlyMap<string, PluginListItem>;
  onInstall(listing: PluginListing): void;
  onPrepareOpen(listingId: string): void;
  grid?: boolean;
}) {
  const { t } = useTranslation();
  const columns = useContainerWidthBelow(FEATURED_TWO_COLUMNS, { initialIsBelow: true });
  const actions = usePluginActions(serverId);
  const uninstall = useCallback(
    (plugin: PluginListItem) => void actions.run("remove", plugin),
    [actions],
  );
  const [limit, setLimit] = useState(LISTING_PAGE);
  const showMore = useCallback(() => setLimit((value) => value + LISTING_PAGE), []);
  if (!listings.length)
    return (
      <SettingsCard testID="plugin-directory-list">
        <View style={styles.empty}>
          <Text style={styles.emptyText}>{t("settings.plugins.gallery.empty.noMatches")}</Text>
        </View>
      </SettingsCard>
    );
  const rows = listings
    .slice(0, limit)
    .map((listing) => (
      <ListingRow
        key={listing.id}
        serverId={serverId}
        listing={listing}
        installedPlugin={installed.get(listing.id)}
        uninstalling={
          actions.pending?.action === "remove" &&
          actions.pending.pluginId === installed.get(listing.id)?.id
        }
        onInstall={onInstall}
        onUninstall={uninstall}
        onPrepareOpen={onPrepareOpen}
      />
    ));
  return (
    <>
      {grid ? (
        <View style={styles.grid} onLayout={columns.onLayout} testID="plugin-featured-grid">
          {rows.map((row) => (
            <View key={row.key} style={columns.isBelow ? styles.full : styles.half}>
              <SettingsCard>{row}</SettingsCard>
            </View>
          ))}
        </View>
      ) : (
        <SettingsCard testID="plugin-directory-list">{rows}</SettingsCard>
      )}
      {listings.length > limit ? (
        <View style={styles.more}>
          <Button variant="outline" onPress={showMore} testID="plugin-directory-more">
            {t("settings.plugins.gallery.actions.showMore")}
          </Button>
        </View>
      ) : null}
    </>
  );
}

function Directory({
  serverId,
  index,
  installed,
  query,
  onInstall,
  featuredOnly,
  onShowAll,
}: {
  serverId: string;
  index: PluginListingIndex;
  featuredOnly: boolean;
  onShowAll(): void;
  installed: ReadonlyMap<string, PluginListItem>;
  query: string;
  onInstall(listing: PluginListing): void;
}) {
  const { t, i18n } = useTranslation();
  const prefetchListing = usePrefetchPluginListing(serverId);
  const [category, setCategory] = useState<string>(ALL_CATEGORIES);
  const [sort, setSort] = useState<DirectorySort>("name");
  const listings = filterDirectory(index, { query, category, sort }, i18n.language);
  const browsing = !query.trim() && category === ALL_CATEGORIES;
  const featured =
    browsing && featuredOnly
      ? featuredListings(
          index.featured.length ? index : { ...index, featured: FEATURED_AMBLE_RELEASES },
        )
      : [];
  const categoryOptions = useMemo(
    () => [
      { value: ALL_CATEGORIES, label: t("settings.plugins.gallery.filters.allCategories") },
      ...index.categories.map((entry) => ({ value: entry.slug, label: entry.label })),
    ],
    [index.categories, t],
  );
  const sortOptions = useMemo(
    (): { value: DirectorySort; label: string }[] =>
      SORTS.map((value) => ({ value, label: t(`settings.plugins.gallery.filters.${value}`) })),
    [t],
  );
  const listTitle =
    category === ALL_CATEGORIES
      ? t("settings.plugins.gallery.sections.all")
      : categoryLabel(index, category);
  const compact = featuredOnly && featured.length > 0;
  return (
    <>
      {compact ? null : (
        <View style={styles.filters}>
          <FilterMenu
            label={t("settings.plugins.gallery.filters.category")}
            value={category}
            options={categoryOptions}
            onChange={setCategory}
            testID="plugin-category-filter"
          />
          <FilterMenu<DirectorySort>
            label={t("settings.plugins.gallery.filters.sort")}
            value={sort}
            options={sortOptions}
            onChange={setSort}
            testID="plugin-sort"
          />
        </View>
      )}
      {featured.length ? (
        <SettingsSection title={t("settings.plugins.gallery.sections.featured")}>
          <ListingList
            grid
            serverId={serverId}
            listings={featured}
            installed={installed}
            onInstall={onInstall}
            onPrepareOpen={prefetchListing}
          />
        </SettingsSection>
      ) : null}
      {compact ? (
        <View style={styles.more}>
          <Button variant="outline" onPress={onShowAll}>
            {t("settings.explore.showAllPlugins")}
          </Button>
        </View>
      ) : (
        <SettingsSection title={listTitle}>
          <ListingList
            key={`${query}\n${category}\n${sort}`}
            serverId={serverId}
            listings={listings}
            installed={installed}
            onInstall={onInstall}
            onPrepareOpen={prefetchListing}
          />
        </SettingsSection>
      )}
    </>
  );
}

export function BrowseTab({
  serverId,
  installed,
  query,
  onInstall,
  featuredOnly,
  onShowAll,
}: {
  serverId: string;
  featuredOnly: boolean;
  onShowAll(): void;
  /** Installed plugins by the listing they came from. */
  installed: ReadonlyMap<string, PluginListItem>;
  query: string;
  onInstall(listing: PluginListing): void;
}) {
  const { t } = useTranslation();
  const directory = usePluginDirectory(serverId);
  const retry = useCallback(() => void directory.query.refetch(), [directory.query]);
  if (!directory.supported)
    return (
      <Alert size="sm" variant="warning" title={t("settings.plugins.gallery.directory.update")} />
    );
  if (directory.query.isError)
    return (
      <Alert
        size="sm"
        variant="error"
        title={t("settings.plugins.gallery.directory.errorTitle")}
        description={pluginErrorText(directory.query.error)}
      >
        <Button variant="outline" onPress={retry}>
          {t("settings.plugins.states.retry")}
        </Button>
      </Alert>
    );
  if (!directory.query.data) return <PluginRowsSkeleton testID="plugin-directory-loading" />;
  return (
    <Directory
      serverId={serverId}
      index={directory.query.data}
      featuredOnly={featuredOnly}
      onShowAll={onShowAll}
      installed={installed}
      query={query}
      onInstall={onInstall}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  reviewedBadge: { color: theme.colors.foregroundMuted, fontWeight: theme.fontWeight.semibold },
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[3],
  },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -theme.spacing[1] },
  full: { width: "100%", paddingHorizontal: theme.spacing[1], marginBottom: theme.spacing[2] },
  half: { width: "50%", paddingHorizontal: theme.spacing[1], marginBottom: theme.spacing[2] },
  empty: { alignItems: "center", padding: theme.spacing[6] },
  emptyText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  more: { alignItems: "flex-start", marginTop: theme.spacing[3] },
}));
