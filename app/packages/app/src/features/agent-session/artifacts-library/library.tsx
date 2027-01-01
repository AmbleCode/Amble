import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { FlatList, Text, View, type LayoutChangeEvent, type ViewToken } from "react-native";
import Star from "lucide-react-native/icons/star";
import MessageSquare from "lucide-react-native/icons/message-square";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import { ARTIFACT_KINDS } from "@getpaseo/protocol/artifacts";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SearchField } from "@/components/ui/search-field";
import { SelectField } from "@/components/ui/select-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { ArtifactThumbnailFallback } from "@/features/agent-session/agent-artifacts";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { LibraryArtifactThumbnail } from "./thumbnail";
import { DestinationHeader } from "@/components/headers/destination-header";
import { useIsCompactFormFactor } from "@/constants/layout";
import { AGENT_ARTIFACT_KINDS } from "@/features/agent-session/agent-artifacts/collection/index";
import type { Theme } from "@/styles/theme";
import {
  artifactScopeKey,
  ARTIFACT_TIME_FRAMES,
  filterLibraryArtifacts,
  DEFAULT_ARTIFACT_FILTERS,
  retainArtifactOrder,
  isPublishedArtifact,
  publishedHiddenCounts,
  type ArtifactFilters,
  type LibraryArtifact,
  type LibraryItem,
  type PublishedLibraryArtifact,
} from "./model";
import { ARTIFACT_BATCH_SIZE, type CatalogSnapshot } from "./catalog";
import { useArtifactPreferences } from "./preferences";
import { EMPTY_PUBLISHED_SNAPSHOT, type PublishedSnapshot } from "./published";

const ThemedStar = withUnistyles(Star);
const ThemedMessage = withUnistyles(MessageSquare);
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const favoriteColor = (theme: Theme) => ({ color: theme.colors.accent, fill: theme.colors.accent });

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const compact = useIsCompactFormFactor();
  const [selected, setSelected] = useState<{ value: string; label: string } | null>(null);
  const display =
    selected?.value === value ? selected : options.find((option) => option.value === value);
  const selectedDisplay = useMemo(
    () => ({ label: display?.label ?? label }),
    [display?.label, label],
  );
  const handleChange = useCallback(
    (next: string, nextDisplay: { label: string }) => {
      setSelected({ value: next, label: nextDisplay.label });
      onChange(next);
    },
    [onChange],
  );
  return (
    <View style={styles.filter}>
      <SelectField
        label={label}
        value={value}
        selectedDisplay={selectedDisplay}
        options={options.map((option) => ({ ...option, id: option.value || "all" }))}
        onChange={handleChange}
        placeholder={label}
        emptyText={label}
        searchable={options.length > 8}
        size={compact ? "md" : "sm"}
        triggerTestID={`artifacts-filter-${label}`}
      />
    </View>
  );
}

function FavoriteButton({
  entryKey,
  name,
  favorite,
  onFavorite,
}: {
  entryKey: string;
  name: string;
  favorite: boolean;
  onFavorite: (key: string) => void;
}) {
  const { t } = useTranslation();
  const handleFavorite = useCallback(() => onFavorite(entryKey), [entryKey, onFavorite]);
  return (
    <ToolbarButton
      label={t(favorite ? "artifactsLibrary.unfavorite" : "artifactsLibrary.favorite", { name })}
      selected={favorite}
      onPress={handleFavorite}
      style={styles.iconButton}
    >
      <ThemedStar size={18} uniProps={favorite ? favoriteColor : muted} />
    </ToolbarButton>
  );
}

const PUBLISHED_FILE_NAMES = {
  markdown: "published.md",
  html: "published.html",
  image: "published.png",
  diagram: "published.mmd",
  dashboard: "published.csv",
} as const;

/** A published item. Its content is read only when it opens, so the card shows its type. */
function PublishedRow({
  entry,
  favorite,
  onFavorite,
  onOpen,
  width,
  list,
}: {
  entry: PublishedLibraryArtifact;
  favorite: boolean;
  onFavorite: (key: string) => void;
  onOpen: (entry: LibraryItem) => void;
  width: number;
  list: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { title, kind, currentVersion, archivedAt } = entry.published;
  const handleOpen = useCallback(() => onOpen(entry), [entry, onOpen]);
  const cardStyle = useMemo(() => [list ? styles.listRow : styles.row, { width }], [width, list]);
  const date = new Date(entry.mentionedAt).toLocaleString(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const details = [
    t(`artifactsLibrary.publishedKind.${kind}`),
    `v${currentVersion}`,
    date,
    ...(archivedAt ? [t("artifactsLibrary.archived")] : []),
  ].join(" · ");
  const badge = (
    <View style={styles.badge} testID="artifact-published-label">
      <Text style={styles.badgeText}>{t("artifactsLibrary.published")}</Text>
    </View>
  );
  const icon = <MaterialFileIcon fileName={PUBLISHED_FILE_NAMES[kind]} size={list ? 20 : 40} />;
  return (
    <View style={cardStyle} testID="artifact-library-row">
      <PressHighlight
        highlightStyle={styles.pressed}
        accessibilityRole="button"
        accessibilityLabel={t("artifactsLibrary.previewPublished", { name: title })}
        onPress={handleOpen}
        style={list ? styles.listFileArea : styles.file}
      >
        <View style={list ? styles.listIcon : styles.publishedThumbnail}>{icon}</View>
        <View
          style={list ? [styles.listFile, width < 720 && styles.listFileCompact] : styles.rowCopy}
        >
          <Text
            style={list ? [styles.name, styles.listLabel] : styles.name}
            numberOfLines={list ? 1 : 2}
          >
            {title}
          </Text>
          {badge}
          <Text style={list ? [styles.meta, styles.listLabel] : styles.meta}>
            {entry.serverName}
          </Text>
          <Text style={list ? [styles.meta, styles.listLabel] : styles.meta}>{details}</Text>
        </View>
      </PressHighlight>
      <View style={styles.rowActions}>
        <FavoriteButton
          entryKey={entry.key}
          name={title}
          favorite={favorite}
          onFavorite={onFavorite}
        />
      </View>
    </View>
  );
}

function ArtifactRow({
  entry,
  favorite,
  onFavorite,
  onOpen,
  onConversation,
  width,
  active,
  list,
}: {
  width: number;
  active: boolean;
  list: boolean;
  entry: LibraryArtifact;
  favorite: boolean;
  onFavorite: (key: string) => void;
  onOpen: (entry: LibraryArtifact) => void;
  onConversation: (entry: LibraryArtifact) => void;
}) {
  const { t, i18n } = useTranslation();
  const handleOpen = useCallback(() => onOpen(entry), [entry, onOpen]);
  const handleConversation = useCallback(() => onConversation(entry), [entry, onConversation]);
  const cardStyle = useMemo(() => [list ? styles.listRow : styles.row, { width }], [width, list]);
  const date = new Date(entry.mentionedAt).toLocaleString(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const actions = (
    <View style={styles.rowActions}>
      <FavoriteButton
        entryKey={entry.key}
        name={entry.artifact.label}
        favorite={favorite}
        onFavorite={onFavorite}
      />
      <ToolbarButton
        label={t("artifactsLibrary.conversation", { name: entry.artifact.label })}
        onPress={handleConversation}
        style={styles.iconButton}
      >
        <ThemedMessage size={18} uniProps={muted} />
      </ToolbarButton>
    </View>
  );
  if (list) {
    return (
      <View style={cardStyle} testID="artifact-library-row">
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={t("artifactsLibrary.preview", { name: entry.artifact.label })}
          highlightStyle={styles.pressed}
          onPress={handleOpen}
          style={styles.listFileArea}
        >
          <View style={styles.listIcon} testID="artifact-library-type-icon">
            <MaterialFileIcon fileName={entry.artifact.label} size={20} />
          </View>
          <View
            style={[styles.listFile, width < 720 && styles.listFileCompact]}
            testID="artifact-library-row-details"
          >
            <Text style={[styles.name, styles.listLabel]} numberOfLines={1}>
              {entry.artifact.label}
            </Text>
            <Text style={[styles.meta, styles.listLabel]}>{entry.projectName}</Text>
            <Text
              style={[
                styles.meta,
                styles.listWorkspace,
                width < 720 && styles.listWorkspaceCompact,
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
              testID="artifact-library-workspace"
            >
              {entry.workspaceName}
            </Text>
            <Text style={[styles.meta, styles.listLabel]}>{entry.serverName}</Text>
            <Text style={[styles.meta, styles.listLabel]}>
              {t(`artifactsLibrary.kind.${entry.artifact.kind}`)}
            </Text>
            <Text style={[styles.meta, styles.listLabel]}>{date}</Text>
          </View>
        </PressHighlight>
        {actions}
      </View>
    );
  }
  return (
    <View style={cardStyle} testID="artifact-library-row">
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={t("artifactsLibrary.preview", { name: entry.artifact.label })}
        highlightStyle={styles.pressed}
        onPress={handleOpen}
        style={styles.file}
      >
        <View style={styles.thumbnail}>
          {active ? (
            <LibraryArtifactThumbnail entry={entry} />
          ) : (
            <ArtifactThumbnailFallback label={entry.artifact.label} loading />
          )}
        </View>
        <View style={styles.rowCopy}>
          <Text style={styles.name} numberOfLines={2}>
            {entry.artifact.label}
          </Text>
          <Text style={styles.meta} numberOfLines={2}>
            {[entry.projectName, entry.workspaceName, entry.serverName].filter(Boolean).join(" · ")}
          </Text>
          <Text style={styles.meta}>
            {t(`artifactsLibrary.kind.${entry.artifact.kind}`)} · {date}
          </Text>
        </View>
      </PressHighlight>
      {actions}
    </View>
  );
}

export function ArtifactsLibrary({
  snapshot,
  onRefresh,
  onFindMore,
  onOpen,
  onConversation,
  onConnect,
  published = EMPTY_PUBLISHED_SNAPSHOT,
  onRetryPublished,
  keptFiles,
}: {
  snapshot: CatalogSnapshot;
  onRefresh: () => void;
  onFindMore?: () => void;
  onOpen: (entry: LibraryItem) => void;
  onConversation: (entry: LibraryArtifact) => void;
  onConnect: () => void;
  /** Published items from computers that keep a store. They are listed with the rest. */
  published?: PublishedSnapshot;
  onRetryPublished?: (serverId: string) => void;
  /** The files computers keep for you, shown above the list. */
  keptFiles?: ReactNode;
}) {
  const { t } = useTranslation();
  const filters = useArtifactPreferences((state) => state.filters);
  const favorites = useArtifactPreferences((state) => state.favorites);
  const toggleFavorite = useArtifactPreferences((state) => state.toggleFavorite);
  const [expanded, setExpanded] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(ARTIFACT_BATCH_SIZE);
  const limit = snapshot.limit ?? visibleLimit;
  const searchMore = useCallback(() => {
    setExpanded(true);
    setVisibleLimit(Infinity);
    onFindMore?.();
  }, [onFindMore]);
  const loading = snapshot.hosts.some((host) => host.status === "loading");
  const ordered = useMemo(
    () =>
      filterLibraryArtifacts(
        snapshot.entries,
        { ...DEFAULT_ARTIFACT_FILTERS, timeFrame: filters.timeFrame },
        [],
      ),
    [snapshot.entries, filters.timeFrame],
  );
  const scopedSnapshot = useMemo(() => ({ ...snapshot, entries: ordered }), [snapshot, ordered]);
  const latest = useStableArtifactOrder(ordered, loading, filters.timeFrame, limit);
  // The batch limit bounds history discovery. A published listing arrives whole.
  const merged = useMemo<LibraryItem[]>(
    () => [...latest, ...published.entries],
    [latest, published.entries],
  );
  const filtered = useMemo(
    () => filterLibraryArtifacts(merged, filters, favorites),
    [merged, filters, favorites],
  );
  const stableRows = useStableArtifactOrder(
    filtered,
    loading,
    JSON.stringify([filters, favorites, expanded]),
  );
  // A row keeps its place while history loads, but a published item shows its current state.
  const rows = useMemo(() => {
    const current = new Map<string, LibraryItem>(
      published.entries.map((entry) => [entry.key, entry]),
    );
    return stableRows.map((row) => current.get(row.key) ?? row);
  }, [stableRows, published.entries]);
  const publishedTotal = useMemo(
    () =>
      filterLibraryArtifacts(
        published.entries,
        {
          ...DEFAULT_ARTIFACT_FILTERS,
          timeFrame: filters.timeFrame,
          showArchived: filters.showArchived,
        },
        [],
      ).length,
    [published.entries, filters.timeFrame, filters.showArchived],
  );
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const [width, setWidth] = useState(0);
  const [visibleKeys, setVisibleKeys] = useState<Set<string>>(() => new Set());
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(Math.floor(event.nativeEvent.layout.width)),
    [],
  );
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<LibraryItem[]>[] }) => {
      const next = new Set(viewableItems.flatMap((token) => token.item.map(entryKey)));
      setVisibleKeys((previous) =>
        previous.size === next.size && [...next].every((key) => previous.has(key))
          ? previous
          : next,
      );
    },
    [],
  );
  const contentWidth = Math.min(1120, width);
  const columns = Math.max(1, Math.min(4, Math.floor((contentWidth - 32) / 240)));
  const cardWidth = Math.max(1, (contentWidth - 32 - (columns - 1) * 16) / columns);
  // One virtualized row owns each grid group or expanded list item. The list and
  // its controls keep their identity when Search more changes the presentation.
  const groups = useMemo(() => {
    const size = expanded ? 1 : columns;
    return Array.from({ length: Math.ceil(rows.length / size) }, (_, index) =>
      rows.slice(index * size, (index + 1) * size),
    );
  }, [rows, columns, expanded]);

  const renderRow = useCallback(
    ({ item }: { item: LibraryItem[] }) => (
      <View style={styles.gridRow}>
        {item.map((entry) =>
          isPublishedArtifact(entry) ? (
            <PublishedRow
              key={entry.key}
              entry={entry}
              width={expanded ? contentWidth - 32 : cardWidth}
              list={expanded}
              favorite={favoriteSet.has(entry.key)}
              onFavorite={toggleFavorite}
              onOpen={onOpen}
            />
          ) : (
            <ArtifactRow
              key={entry.key}
              entry={entry}
              width={expanded ? contentWidth - 32 : cardWidth}
              active={visibleKeys.has(entry.key)}
              list={expanded}
              favorite={favoriteSet.has(entry.key)}
              onFavorite={toggleFavorite}
              onOpen={onOpen}
              onConversation={onConversation}
            />
          ),
        )}
      </View>
    ),
    [
      favoriteSet,
      toggleFavorite,
      onOpen,
      onConversation,
      cardWidth,
      visibleKeys,
      expanded,
      contentWidth,
    ],
  );
  const toolbar = useMemo(
    () => (
      <LibraryControls
        snapshot={scopedSnapshot}
        published={published}
        total={scopedSnapshot.entries.length + publishedTotal}
        onRefresh={onRefresh}
        onSearchMore={
          snapshot.hasMore || loading || ordered.length > limit ? searchMore : undefined
        }
      >
        <PublishedNotices
          published={published}
          filters={filters}
          favorites={favorites}
          onRetry={onRetryPublished}
        />
        {keptFiles}
      </LibraryControls>
    ),
    [
      keptFiles,
      scopedSnapshot,
      published,
      publishedTotal,
      filters,
      favorites,
      onRetryPublished,
      snapshot.hasMore,
      ordered.length,
      onRefresh,
      limit,
      searchMore,
      loading,
    ],
  );
  const emptyKey = libraryEmptyState(snapshot, published, filters);
  const empty = useMemo(
    () => (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>{t(`artifactsLibrary.${emptyKey}`)}</Text>
        {snapshot.hosts.length === 0 ? (
          <Button onPress={onConnect}>{t("artifactsLibrary.openLibrary")}</Button>
        ) : null}
      </View>
    ),
    [t, emptyKey, snapshot.hosts.length, onConnect],
  );
  return (
    <View style={styles.container} onLayout={onLayout}>
      {width > 0 ? (
        <FlatList
          testID="artifacts-list"
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          data={groups}
          keyExtractor={groupKey}
          style={styles.container}
          contentContainerStyle={styles.content}
          ListHeaderComponent={toolbar}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={8}
          windowSize={3}
          renderItem={renderRow}
          ListEmptyComponent={empty}
        />
      ) : null}
    </View>
  );
}

function useStableArtifactOrder<T extends { key: string }>(
  entries: T[],
  loading: boolean,
  selection: string,
  limit = Infinity,
) {
  const [state, setState] = useState(() => ({
    entries,
    loading,
    selection,
    ordered: entries.slice(0, limit),
    limit,
  }));
  if (
    state.entries !== entries ||
    state.loading !== loading ||
    state.selection !== selection ||
    state.limit !== limit
  ) {
    const next = {
      entries,
      loading,
      selection,
      limit,
      ordered:
        loading && state.selection === selection
          ? retainArtifactOrder(entries, state.ordered, limit)
          : entries.slice(0, limit),
    };
    setState(next);
    return next.ordered;
  }
  return state.ordered;
}

const viewabilityConfig = { itemVisiblePercentThreshold: 10, minimumViewTime: 100 };
const entryKey = (entry: LibraryItem) => entry.key;
const groupKey = (entries: LibraryItem[]) => entries[0].key;
function libraryEmptyState(
  snapshot: CatalogSnapshot,
  published: PublishedSnapshot,
  filters: ArtifactFilters,
): string {
  if (snapshot.hosts.length === 0) return "connect";
  const hosts = [...snapshot.hosts, ...published.hosts];
  if (hosts.some((host) => host.status === "loading")) return "loading";
  const narrowed = Boolean(
    filters.query ||
    filters.serverId ||
    filters.projectId ||
    filters.workspaceId ||
    filters.kind !== "all" ||
    filters.favoritesOnly,
  );
  if (snapshot.hasMore) return narrowed ? "noMatches" : "moreAvailable";
  if (hosts.some((host) => host.status !== "ready")) return "incomplete";
  if (narrowed) return "noMatches";
  return filters.timeFrame === "all" ? "empty" : "emptyTimeFrame";
}

/** What the list cannot show about published items, and why. */
function PublishedNotices({
  published,
  filters,
  favorites,
  onRetry,
}: {
  published: PublishedSnapshot;
  filters: ArtifactFilters;
  favorites: string[];
  onRetry?: (serverId: string) => void;
}) {
  const { t } = useTranslation();
  const failed = published.hosts.filter(
    (host) => host.status === "error" && (!filters.serverId || filters.serverId === host.serverId),
  );
  const hidden = publishedHiddenCounts(published.entries, filters, favorites);
  if (!failed.length && !hidden.unlinked && !hidden.outsideTimeFrame) return null;
  return (
    <View style={styles.notices}>
      {failed.map((host) => (
        <PublishedFailure
          key={host.serverId}
          serverId={host.serverId}
          computer={host.serverName}
          message={host.message}
          onRetry={onRetry}
        />
      ))}
      {hidden.unlinked ? (
        <Text style={styles.meta}>
          {t("artifactsLibrary.publishedUnlinked", { count: hidden.unlinked })}
        </Text>
      ) : null}
      {hidden.outsideTimeFrame ? (
        <Text style={styles.meta}>
          {t("artifactsLibrary.publishedOutsideTimeFrame", { count: hidden.outsideTimeFrame })}
        </Text>
      ) : null}
    </View>
  );
}

function PublishedFailure({
  serverId,
  computer,
  message,
  onRetry,
}: {
  serverId: string;
  computer: string;
  message?: string;
  onRetry?: (serverId: string) => void;
}) {
  const { t } = useTranslation();
  const retry = useCallback(() => onRetry?.(serverId), [onRetry, serverId]);
  return (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={[styles.meta, styles.noticeText]}>
        {[t("artifactsLibrary.publishedLoadFailed", { computer }), message]
          .filter(Boolean)
          .join(" ")}
      </Text>
      <Button
        variant="outline"
        size="sm"
        onPress={retry}
        accessibilityLabel={t("artifactsLibrary.publishedRetry", { computer })}
      >
        {t("artifactsLibrary.retry")}
      </Button>
    </View>
  );
}

/** On a phone the search box has its own row, so its hint fits and the labelled filter lines up. */
function searchStyle(compact: boolean) {
  // Chosen here: a native stylesheet must not depend on breakpoints.
  return compact ? styles.compactSearch : styles.search;
}

function LibraryControls({
  snapshot,
  published,
  total,
  onRefresh,
  onSearchMore,
  children,
}: {
  snapshot: CatalogSnapshot;
  published: PublishedSnapshot;
  total: number;
  onRefresh: () => void;
  onSearchMore?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const filters = useArtifactPreferences((state) => state.filters);
  const setFilters = useArtifactPreferences((state) => state.setFilters);
  const clearFilters = useArtifactPreferences((state) => state.clearFilters);
  const compact = useIsCompactFormFactor();
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const toggleFilters = useCallback(() => setFiltersExpanded((value) => !value), []);
  const disclosureState = useMemo(() => ({ expanded: filtersExpanded }), [filtersExpanded]);
  const inputRef = useRef<EditingTextInputHandle>(null);
  const loading = snapshot.hosts.some((host) => host.status === "loading");
  const scopeEntries = snapshot.entries.filter(
    (entry) => !filters.serverId || filters.serverId === entry.serverId,
  );
  const projectOptions = [
    ...new Map(
      scopeEntries
        .filter((entry) => entry.projectId)
        .map((entry) => [
          artifactScopeKey(entry.serverId, entry.projectId),
          {
            value: artifactScopeKey(entry.serverId, entry.projectId),
            label: `${entry.projectName} · ${entry.serverName}`,
          },
        ]),
    ).values(),
  ].sort((a, b) => a.label.localeCompare(b.label));
  const workspaceOptions = [
    ...new Map(
      scopeEntries
        .filter(
          (entry) =>
            !filters.projectId ||
            artifactScopeKey(entry.serverId, entry.projectId) === filters.projectId,
        )
        .map((entry) => [
          artifactScopeKey(entry.serverId, entry.workspaceId),
          {
            value: artifactScopeKey(entry.serverId, entry.workspaceId),
            label: [entry.workspaceName, entry.projectName, entry.serverName]
              .filter(Boolean)
              .join(" · "),
          },
        ]),
    ).values(),
  ].sort((a, b) => a.label.localeCompare(b.label));
  const clear = useCallback(() => {
    inputRef.current?.replaceText("");
    clearFilters();
  }, [clearFilters]);
  const setQuery = useCallback((query: string) => setFilters({ query }), [setFilters]);
  const setTimeFrame = useCallback(
    (timeFrame: string) => setFilters({ timeFrame: timeFrame as ArtifactFilters["timeFrame"] }),
    [setFilters],
  );
  const setComputer = useCallback(
    (serverId: string) => setFilters({ serverId, projectId: "", workspaceId: "" }),
    [setFilters],
  );
  const setProject = useCallback(
    (projectId: string) => setFilters({ projectId, workspaceId: "" }),
    [setFilters],
  );
  const setWorkspace = useCallback(
    (workspaceId: string) => setFilters({ workspaceId }),
    [setFilters],
  );
  const setKind = useCallback(
    (kind: string) => setFilters({ kind: kind as ArtifactFilters["kind"] }),
    [setFilters],
  );
  const setSort = useCallback(
    (sort: string) => setFilters({ sort: sort as ArtifactFilters["sort"] }),
    [setFilters],
  );
  const setFavorites = useCallback(
    (value: string) => setFilters({ favoritesOnly: value === "favorites" }),
    [setFilters],
  );
  const toggleArchived = useCallback(
    () => setFilters({ showArchived: !filters.showArchived }),
    [setFilters, filters.showArchived],
  );
  const archivedState = useMemo(() => ({ selected: filters.showArchived }), [filters.showArchived]);
  const hasArchived =
    filters.showArchived || published.entries.some((entry) => entry.published.archivedAt);
  const offersPublished = published.hosts.length > 0 || filters.kind.startsWith("published");
  const publishedKinds = offersPublished
    ? [
        { value: "published", label: t("artifactsLibrary.publishedAll") },
        ...ARTIFACT_KINDS.map((kind) => ({
          value: `published:${kind}`,
          label: t("artifactsLibrary.publishedType", {
            kind: t(`artifactsLibrary.publishedKind.${kind}`),
          }),
        })),
      ]
    : [];
  const narrowed = Boolean(
    filters.query ||
    filters.showArchived ||
    filters.timeFrame !== DEFAULT_ARTIFACT_FILTERS.timeFrame ||
    filters.serverId ||
    filters.projectId ||
    filters.workspaceId ||
    filters.kind !== "all" ||
    filters.favoritesOnly,
  );
  // Same size as the Filter selects so the whole rail shares one control height.
  const controlSize = compact ? "md" : "sm";
  return (
    <View style={styles.toolbar}>
      <DestinationHeader
        title={t("artifactsLibrary.title")}
        subtitle={t("artifactsLibrary.subtitle")}
      />
      <View style={styles.searchControls}>
        <SearchField
          value={filters.query}
          onChangeText={setQuery}
          inputRef={inputRef}
          placeholder={t("artifactsLibrary.search")}
          clearAccessibilityLabel={t("artifactsLibrary.clearSearch")}
          style={searchStyle(compact)}
          size={controlSize}
          testID="artifacts-search"
        />
        <Filter
          label={t("artifactsLibrary.timeFrame")}
          value={filters.timeFrame}
          options={ARTIFACT_TIME_FRAMES.map((value) => ({
            value,
            label: t(`artifactsLibrary.timeFrames.${value}`),
          }))}
          onChange={setTimeFrame}
        />
        <Button
          variant="outline"
          size={controlSize}
          onPress={onRefresh}
          disabled={loading}
          leftIcon={RefreshCw}
        >
          {t("artifactsLibrary.refresh")}
        </Button>
        {onSearchMore ? (
          <Button variant="outline" size={controlSize} onPress={onSearchMore} disabled={loading}>
            {t("artifactsLibrary.searchMore")}
          </Button>
        ) : null}
      </View>
      {compact ? (
        <Button
          variant="outline"
          size={controlSize}
          leftIcon={SlidersHorizontal}
          onPress={toggleFilters}
          accessibilityState={disclosureState}
        >
          {t("artifactsLibrary.filters")}
        </Button>
      ) : null}
      <View style={compact && !filtersExpanded ? styles.hiddenFilters : styles.filters}>
        <Filter
          label={t("artifactsLibrary.computer")}
          value={filters.serverId}
          options={[
            { value: "", label: t("artifactsLibrary.allComputers") },
            ...snapshot.hosts.map((host) => ({ value: host.serverId, label: host.serverName })),
          ]}
          onChange={setComputer}
        />
        <Filter
          label={t("artifactsLibrary.project")}
          value={filters.projectId}
          options={[{ value: "", label: t("artifactsLibrary.allProjects") }, ...projectOptions]}
          onChange={setProject}
        />
        <Filter
          label={t("artifactsLibrary.workspace")}
          value={filters.workspaceId}
          options={[{ value: "", label: t("artifactsLibrary.allWorkspaces") }, ...workspaceOptions]}
          onChange={setWorkspace}
        />
        <Filter
          label={t("artifactsLibrary.type")}
          value={filters.kind}
          options={[
            { value: "all", label: t("artifactsLibrary.allTypes") },
            ...AGENT_ARTIFACT_KINDS.map((kind) => ({
              value: kind,
              label: t(`artifactsLibrary.kind.${kind}`),
            })),
            ...publishedKinds,
          ]}
          onChange={setKind}
        />
        <Filter
          label={t("artifactsLibrary.sort")}
          value={filters.sort}
          options={["latest", "oldest", "name"].map((sort) => ({
            value: sort,
            label: t(`artifactsLibrary.sortOrder.${sort}`),
          }))}
          onChange={setSort}
        />
      </View>
      <View style={styles.searchRow}>
        <SegmentedControl
          value={filters.favoritesOnly ? "favorites" : "all"}
          options={[
            { value: "all", label: `${t("artifactsLibrary.all")} (${total})` },
            { value: "favorites", label: t("artifactsLibrary.favorites") },
          ]}
          onValueChange={setFavorites}
        />
        {hasArchived ? (
          <Button
            variant={filters.showArchived ? "secondary" : "ghost"}
            size={controlSize}
            onPress={toggleArchived}
            accessibilityState={archivedState}
          >
            {t("artifactsLibrary.showArchived")}
          </Button>
        ) : null}
        {narrowed ? (
          <Button variant="ghost" size={controlSize} onPress={clear}>
            {t("artifactsLibrary.clearFilters")}
          </Button>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: {
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
    padding: theme.spacing[4],
    paddingBottom: theme.spacing[8],
  },
  toolbar: { gap: theme.spacing[4], paddingBottom: theme.spacing[3] },
  searchRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  searchControls: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: theme.spacing[2],
  },
  search: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 180,
    maxWidth: "100%",
  },
  compactSearch: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "100%",
    minWidth: 180,
    maxWidth: "100%",
  },
  hiddenFilters: { display: "none" },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3] },
  filter: { flexGrow: 1, flexBasis: 180, minWidth: 0 },
  gridRow: { flexDirection: "row", gap: theme.spacing[4], alignItems: "stretch" },
  thumbnail: {
    width: "100%",
    height: 180,
    overflow: "hidden",
    backgroundColor: theme.colors.surface1,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    gap: theme.spacing[2],
  },
  listIcon: { paddingLeft: theme.spacing[2] },
  listFileArea: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  listFile: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    minHeight: 44,
    gap: theme.spacing[4],
  },
  listFileCompact: {
    columnGap: theme.spacing[2],
    rowGap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
  },
  listLabel: { flexShrink: 1, maxWidth: "100%" },
  listWorkspace: { flex: 1, minWidth: 0 },
  listWorkspaceCompact: { flexBasis: "100%" },
  row: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
    marginBottom: theme.spacing[4],
    backgroundColor: theme.colors.surface0,
  },
  file: { flex: 1, minWidth: 0 },
  pressed: { backgroundColor: theme.colors.surface2 },
  rowCopy: { minWidth: 0, gap: theme.spacing[1], padding: theme.spacing[3] },
  publishedThumbnail: {
    width: "100%",
    height: 180,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface1,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: theme.spacing[2],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  badgeText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  notices: { gap: theme.spacing[2] },
  notice: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  noticeText: { flexShrink: 1 },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  rowActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: theme.spacing[2],
  },
  iconButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  empty: { paddingVertical: theme.spacing[8], gap: theme.spacing[4], alignItems: "center" },
  emptyTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
}));
