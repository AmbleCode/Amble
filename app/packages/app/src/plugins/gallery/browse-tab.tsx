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
import { useHostFeature } from "@/runtime/host-features";
import { usePluginActions } from "./actions";
import { CommunityRow, useCommunityPlugins } from "./community/community-row";
import {
  CommunityLimitError,
  installedFromRepository,
  type CommunityPlugin,
} from "./community/discovery";
import { ListingInstallControl } from "./install-control";
import {
  ALL_CATEGORIES,
  categoryLabel,
  featuredListings,
  filterDirectory,
  formatInstallCount,
  installedForListing,
  isAmbleListing,
  listingAuthor,
  listingAuthorAvatar,
  listingText,
  mergePluginEntries,
  type DirectoryFilter,
  type DirectorySort,
  type PluginEntry,
} from "./listing";
import { usePluginOperation } from "./operations";
import { PluginRow } from "./plugin-row";
import { usePluginDirectory, usePrefetchPluginListing } from "./queries";
import { buildPluginListingRoute } from "./routes";
import { PluginRowsSkeleton } from "./skeletons";
import { SourceBadge } from "./source-badge";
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
  const source = isAmbleListing(listing)
    ? t("settings.plugins.gallery.community.official")
    : t("settings.plugins.gallery.community.badge");
  const label = [name, source, ...(reviewed ? [t("settings.explore.reviewed")] : [])].join(", ");
  const open = useCallback(
    () => router.push(buildPluginListingRoute(serverId, listing.id)),
    [listing.id, serverId],
  );
  const prepare = useCallback(() => onPrepareOpen(listing.id), [listing.id, onPrepareOpen]);
  const badge = useMemo(
    () => (
      <View style={styles.badges}>
        <SourceBadge label={source} />
        {reviewed ? (
          <Text style={styles.reviewedBadge} accessibilityElementsHidden>
            {"\u2713"}
          </Text>
        ) : null}
      </View>
    ),
    [reviewed, source],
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
 * The plugins in pages: the directory has hundreds, and rendering them all makes switching to
 * Browse and typing in search lag. A new query, category or sort starts again at the first page.
 */
function PluginList({
  serverId,
  entries,
  installed,
  plugins,
  canInstallCommunity,
  onInstall,
  onInstallCommunity,
  onPrepareOpen,
  grid = false,
}: {
  serverId: string;
  entries: readonly PluginEntry[];
  installed: ReadonlyMap<string, PluginListItem>;
  plugins: readonly PluginListItem[];
  canInstallCommunity: boolean;
  onInstall(listing: PluginListing): void;
  onInstallCommunity(plugin: CommunityPlugin): void;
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
  const rows = entries.slice(0, limit).map((entry) => {
    if (entry.kind === "community")
      return (
        <CommunityRow
          key={entry.key}
          serverId={serverId}
          plugin={entry.plugin}
          installed={installedFromRepository(plugins, entry.plugin.repository) !== undefined}
          canInstall={canInstallCommunity}
          onInstall={onInstallCommunity}
        />
      );
    const installedPlugin = installedForListing(entry.listing, installed, plugins);
    return (
      <ListingRow
        key={entry.key}
        serverId={serverId}
        listing={entry.listing}
        installedPlugin={installedPlugin}
        uninstalling={
          actions.pending?.action === "remove" && actions.pending.pluginId === installedPlugin?.id
        }
        onInstall={onInstall}
        onUninstall={uninstall}
        onPrepareOpen={onPrepareOpen}
      />
    );
  });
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
      {entries.length > limit ? (
        <View style={styles.more}>
          <Button variant="outline" onPress={showMore} testID="plugin-directory-more">
            {t("settings.plugins.gallery.actions.showMore")}
          </Button>
        </View>
      ) : null}
    </>
  );
}

function DirectoryFilters({
  index,
  category,
  sort,
  onCategory,
  onSort,
}: {
  index: PluginListingIndex;
  category: string;
  sort: DirectorySort;
  onCategory(category: string): void;
  onSort(sort: DirectorySort): void;
}) {
  const { t } = useTranslation();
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
  return (
    <View style={styles.filters}>
      <FilterMenu
        label={t("settings.plugins.gallery.filters.category")}
        value={category}
        options={categoryOptions}
        onChange={onCategory}
        testID="plugin-category-filter"
      />
      <FilterMenu<DirectorySort>
        label={t("settings.plugins.gallery.filters.sort")}
        value={sort}
        options={sortOptions}
        onChange={onSort}
        testID="plugin-sort"
      />
    </View>
  );
}

/** One source failing says so here and leaves the other's plugins listed. */
function SourceAlerts({
  directory,
  community,
}: {
  directory: ReturnType<typeof usePluginDirectory>;
  community: ReturnType<typeof useCommunityPlugins>;
}) {
  const { t } = useTranslation();
  const retryDirectory = useCallback(() => void directory.query.refetch(), [directory.query]);
  const retryCommunity = useCallback(() => void community.refetch(), [community]);
  return (
    <>
      {directory.supported ? null : (
        <Alert size="sm" variant="warning" title={t("settings.plugins.gallery.directory.update")} />
      )}
      {directory.query.isError ? (
        <Alert
          size="sm"
          variant="error"
          title={t("settings.plugins.gallery.directory.errorTitle")}
          description={pluginErrorText(directory.query.error)}
        >
          <Button variant="outline" onPress={retryDirectory} testID="plugin-directory-retry">
            {t("settings.plugins.states.retry")}
          </Button>
        </Alert>
      ) : null}
      {community.isError ? (
        <Alert
          size="sm"
          variant="error"
          title={
            community.error instanceof CommunityLimitError
              ? t("settings.plugins.gallery.community.limit")
              : t("settings.plugins.gallery.community.error")
          }
        >
          <Button variant="outline" onPress={retryCommunity} testID="plugin-community-retry">
            {t("settings.plugins.states.retry")}
          </Button>
        </Alert>
      ) : null}
    </>
  );
}

const NO_LISTINGS: PluginListing[] = [];

type ListContext = Omit<Parameters<typeof PluginList>[0], "entries" | "grid">;

function FeaturedOverview({
  entries,
  context,
  onShowAll,
}: {
  entries: readonly PluginEntry[];
  context: ListContext;
  onShowAll(): void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <SettingsSection title={t("settings.plugins.gallery.sections.featured")}>
        <PluginList grid entries={entries} {...context} />
      </SettingsSection>
      <View style={styles.more}>
        <Button variant="outline" onPress={onShowAll}>
          {t("settings.explore.showAllPlugins")}
        </Button>
      </View>
    </>
  );
}

/** Every plugin from both sources, under the filters the directory offers. */
function AllPlugins({
  directory,
  community,
  filter,
  context,
  onCategory,
  onSort,
}: {
  directory: ReturnType<typeof usePluginDirectory>;
  community: ReturnType<typeof useCommunityPlugins>;
  filter: DirectoryFilter;
  context: ListContext;
  onCategory(category: string): void;
  onSort(sort: DirectorySort): void;
}) {
  const { t, i18n } = useTranslation();
  const index = directory.query.data;
  const { query, category, sort } = filter;
  const entries = mergePluginEntries({
    listings: index ? filterDirectory(index, filter, i18n.language) : NO_LISTINGS,
    directory: index?.plugins ?? NO_LISTINGS,
    community: community.data ?? [],
    filter,
  });
  const title =
    index && category !== ALL_CATEGORIES
      ? categoryLabel(index, category)
      : t("settings.plugins.gallery.sections.all");
  const needsUpdate =
    !context.canInstallCommunity && entries.some((entry) => entry.kind === "community");
  // With a source missing, an empty list is not a "no match": the alert above says why.
  const noMatches = !entries.length && Boolean(index && community.data);
  return (
    <>
      {index ? (
        <DirectoryFilters
          index={index}
          category={category}
          sort={sort}
          onCategory={onCategory}
          onSort={onSort}
        />
      ) : null}
      <View style={styles.alerts}>
        <SourceAlerts directory={directory} community={community} />
        {needsUpdate ? (
          <Alert
            size="sm"
            variant="warning"
            title={t("settings.plugins.gallery.community.update")}
          />
        ) : null}
      </View>
      <SettingsSection title={title}>
        {entries.length ? (
          <PluginList key={`${query}\n${category}\n${sort}`} entries={entries} {...context} />
        ) : null}
        {noMatches ? (
          <SettingsCard testID="plugin-directory-list">
            <View style={styles.empty}>
              <Text style={styles.emptyText}>{t("settings.plugins.gallery.empty.noMatches")}</Text>
            </View>
          </SettingsCard>
        ) : null}
        {!community.data && !community.isError ? (
          <PluginRowsSkeleton testID="plugin-community-loading" />
        ) : null}
      </SettingsSection>
    </>
  );
}

/** The overview's featured listings; none once the reader searches, filters or asks for all. */
function overviewListings(index: PluginListingIndex | undefined, filter: DirectoryFilter) {
  if (!index || filter.query.trim() || filter.category !== ALL_CATEGORIES) return NO_LISTINGS;
  return featuredListings(
    index.featured.length ? index : { ...index, featured: FEATURED_AMBLE_RELEASES },
  );
}

export function BrowseTab({
  serverId,
  installed,
  plugins,
  query,
  onInstall,
  onInstallCommunity,
  featuredOnly,
  onShowAll,
}: {
  serverId: string;
  featuredOnly: boolean;
  onShowAll(): void;
  /** Installed plugins by the listing they came from. */
  installed: ReadonlyMap<string, PluginListItem>;
  plugins: readonly PluginListItem[];
  query: string;
  onInstall(listing: PluginListing): void;
  onInstallCommunity(plugin: CommunityPlugin): void;
}) {
  const directory = usePluginDirectory(serverId);
  const prefetchListing = usePrefetchPluginListing(serverId);
  // COMPAT(pluginInstallDisabled): added in v0.2.7, remove gate after 2027-12-17.
  const canInstallCommunity = useHostFeature(serverId, "pluginInstallDisabled");
  const [category, setCategory] = useState<string>(ALL_CATEGORIES);
  const [sort, setSort] = useState<DirectorySort>("name");
  const index = directory.query.data;
  const directoryPending = directory.supported && !index && !directory.query.isError;
  const filter = { query, category, sort };
  const featured = featuredOnly ? overviewListings(index, filter) : NO_LISTINGS;
  // The short overview shows featured listings only, so it does not ask GitHub.
  const community = useCommunityPlugins(!featured.length && !(featuredOnly && directoryPending));

  if (directoryPending) return <PluginRowsSkeleton testID="plugin-directory-loading" />;

  const context: ListContext = {
    serverId,
    installed,
    plugins,
    canInstallCommunity,
    onInstall,
    onInstallCommunity,
    onPrepareOpen: prefetchListing,
  };
  if (index && featured.length) {
    const entries = mergePluginEntries({
      listings: featured,
      directory: index.plugins,
      community: [],
      filter,
    });
    return <FeaturedOverview entries={entries} context={context} onShowAll={onShowAll} />;
  }
  return (
    <AllPlugins
      directory={directory}
      community={community}
      filter={filter}
      context={context}
      onCategory={setCategory}
      onSort={setSort}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  badges: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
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
  alerts: { gap: theme.spacing[3], marginBottom: theme.spacing[3] },
  empty: { alignItems: "center", padding: theme.spacing[6] },
  emptyText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  more: { alignItems: "flex-start", marginTop: theme.spacing[3] },
}));
