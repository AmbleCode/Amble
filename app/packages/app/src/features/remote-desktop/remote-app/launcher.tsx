import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, View, type StyleProp, type ViewStyle } from "react-native";
import AppWindow from "lucide-react-native/icons/app-window";
import Plus from "lucide-react-native/icons/plus";
import { withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { FormTextInput } from "@/components/ui/form-field";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import {
  REMOTE_APP_LAN_ONLY_ON_APPLE,
  REMOTE_APP_LAN_REQUIRED_MESSAGE,
  REMOTE_APP_IOS_V1_DISABLED,
  REMOTE_APP_IOS_V1_MESSAGE,
  isLanActiveConnection,
} from "./policy";
import { useAppLaunch } from "./use-app-launch";
import { StreamAppIcon } from "./app-icon";
import { useStreamAppSources } from "./use-stream-app-sources";
import { remoteAppStyles } from "./styles";
import { useTileGrid } from "./tile-grid";
import {
  StreamAppProjectScopeLine,
  useStreamAppProjects,
  useStreamAppProjectScopeText,
  type StreamAppProjectOption,
} from "./project-scope";

/**
 * Host-configured remote apps (opaque source ids) offered as preview launcher
 * rows. Only rendered when the host advertises `streamRemoteApp`; an empty or
 * failing list shows the empty note instead of a dead control. Opening is
 * injected so this module never reaches into the preview opener directly.
 *
 * Store policy: iOS V1 does not list or open a specific-app stream. Whole
 * desktop remains a separate source; see `./policy`.
 */

export interface RemoteAppsSectionProps {
  children?: ReactNode;
  serverId: string;
  /** Project picker context; omitted on the computer-wide Remote Desktop surface. */
  projectId?: string;
  onOpen(source: StreamSource, focus: boolean): void;
  /** Policy override seam; production reads the platform constant. */
  appleLanOnly?: boolean;
  searchable?: boolean;
  quickAccess?: boolean;
  listMaxHeight?: number;
  /** Retain a host's search when its chooser is replaced by an active viewer. */
  initialSearchQuery?: string;
  onSearchQueryChange?(query: string): void;
  /**
   * Quick Access only: the existing Edit apps flow. With it, an empty list offers "Add apps"
   * instead of a bare note. Saving apps stays with that flow and the host.
   */
  onAddApps?(): void;
}

const QUICK_ACCESS_TILE_MIN = 160;
const QUICK_ACCESS_TILE_GAP = 12;
const QUICK_ACCESS_MAX_COLUMNS = 4;
const MutedAppWindow = withUnistyles(AppWindow, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

function RemoteAppRow({
  serverId,
  source,
  onOpen,
  quickAccess = false,
  projects,
  tileStyle: gridTileStyle,
}: {
  serverId: string;
  source: StreamSource;
  onOpen(source: StreamSource, focus: boolean): void;
  quickAccess?: boolean;
  /** Present on the computer-wide surface, where rows name their project scope. */
  projects?: readonly StreamAppProjectOption[];
  /** Quick Access tile sizing from the grid. */
  tileStyle?: ViewStyle;
}) {
  const [hovered, setHovered] = useState(false);
  const hoverIn = useCallback(() => setHovered(true), []);
  const hoverOut = useCallback(() => setHovered(false), []);
  const launch = useAppLaunch(serverId, source, onOpen);
  const scope = useStreamAppProjectScopeText(source.projectIds, projects ?? NO_PROJECTS);
  const canStart = source.launchAvailable === true;
  const closed = source.available === false;
  const disabled = launch.starting || (closed && !canStart);
  const accessibilityState = useMemo(
    () => ({ disabled, busy: launch.starting }),
    [disabled, launch.starting],
  );
  const presentation = appRowPresentation(source, canStart, launch.starting, launch.error);
  const accessibilityLabel = projects
    ? `${presentation.label}, ${scope.spoken}`
    : presentation.label;
  const scopeLine = projects ? (
    <StreamAppProjectScopeLine
      projectIds={source.projectIds}
      projects={projects}
      testID={`stream-app-scope-${source.sourceId}`}
    />
  ) : null;
  const select = useCallback(() => {
    if (closed) {
      if (canStart) void launch.start();
    } else onOpen(source, true);
  }, [closed, canStart, launch, onOpen, source]);
  if (quickAccess) {
    const tileStyle = [
      remoteAppStyles.quickAccessTile,
      gridTileStyle,
      hovered && !disabled && remoteAppStyles.quickAccessTileHovered,
      disabled && remoteAppStyles.quickAccessTileDisabled,
    ];
    return (
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        disabled={disabled}
        onPress={select}
        onHoverIn={hoverIn}
        onHoverOut={hoverOut}
        style={tileStyle}
        highlightStyle={remoteAppStyles.quickAccessTilePressed}
        testID={`quick-access-app-${source.sourceId}`}
      >
        <View style={remoteAppStyles.quickAccessTileHeader}>
          <View style={remoteAppStyles.quickAccessIconTile}>
            <StreamAppIcon source={source} />
          </View>
          <Text
            style={[
              remoteAppStyles.quickAccessAction,
              canStart && closed && remoteAppStyles.quickAccessActionStart,
            ]}
            numberOfLines={1}
          >
            {presentation.action}
          </Text>
        </View>
        <View style={remoteAppStyles.sectionContent}>
          <Text style={remoteAppStyles.quickAccessTitle} numberOfLines={1}>
            {source.title}
          </Text>
          <Text
            style={remoteAppStyles.sectionNote}
            numberOfLines={launch.error ? undefined : 2}
            accessibilityRole={launch.error ? "alert" : undefined}
          >
            {presentation.detail}
          </Text>
          {scopeLine}
        </View>
      </PressHighlight>
    );
  }
  return (
    <View style={remoteAppStyles.sectionRow}>
      <View style={remoteAppStyles.sectionContent}>
        <Text style={remoteAppStyles.sectionRowTitle}>{source.title}</Text>
        <Text
          style={remoteAppStyles.sectionNote}
          accessibilityRole={launch.error ? "alert" : undefined}
        >
          {presentation.detail}
        </Text>
        {scopeLine}
      </View>
      <Button
        size="sm"
        accessibilityLabel={presentation.label}
        onPress={select}
        disabled={disabled}
      >
        {presentation.action}
      </Button>
    </View>
  );
}

const NO_PROJECTS: readonly StreamAppProjectOption[] = [];

function appRowPresentation(
  source: StreamSource,
  canStart: boolean,
  starting: boolean,
  error: string | null,
) {
  let label = `Open ${source.title}`;
  let action = "View";
  let detail = sourceDetail(source);
  if (source.available === false) {
    label = `${source.title} is not open on this computer`;
    action = "Not open";
    if (canStart) {
      label = `Start ${source.title}`;
      action = "Start";
      detail = "Start this app on the connected computer.";
    }
  }
  if (starting) {
    action = "Starting...";
    detail = "Waiting for the app window...";
  }
  return { label, action, detail: error ?? detail };
}

function sourcesNote(
  sources: StreamSource[] | null,
  quickAccess: boolean,
  projectId?: string,
): string {
  if (sources === null) {
    if (quickAccess) return "Checking Quick Access apps…";
    return "Loading remote apps...";
  }
  if (sources.length === 0) {
    if (projectId) return "No streamable apps are available for this project.";
    if (quickAccess) return "No Quick Access apps are saved on this computer.";
    return "No streamable apps are configured on this host.";
  }
  return "";
}

function sourceDetail(source: StreamSource): string {
  if (source.available === false) return "Open this app on the computer to make it available.";
  if (source.detail) return source.detail;
  if (source.kind === "unity-project") return "Unity project";
  if (source.kind === "command") return "App command";
  return "Desktop app";
}

function availabilityNote(
  supported: boolean,
  connected: boolean,
  lanRequired: boolean,
  failed: boolean,
  iosV1Disabled = false,
): string {
  if (iosV1Disabled) return REMOTE_APP_IOS_V1_MESSAGE;
  if (!supported) return "This computer cannot share Quick Access apps with this client yet.";
  if (!connected) return "Connect to this computer to view its Quick Access apps.";
  if (lanRequired) return REMOTE_APP_LAN_REQUIRED_MESSAGE;
  if (failed) return "Quick Access apps could not be checked. Reconnect and try again.";
  return "";
}

function filterSources(sources: StreamSource[] | null, query: string): StreamSource[] {
  if (!sources) return [];
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return sources;
  return sources.filter((source) =>
    [source.title, source.detail ?? ""].some((value) => value.toLocaleLowerCase().includes(needle)),
  );
}

export function RemoteAppsSection({
  children,
  serverId,
  projectId,
  onOpen,
  appleLanOnly,
  searchable = false,
  quickAccess = false,
  listMaxHeight,
  initialSearchQuery = "",
  onSearchQueryChange,
  onAddApps,
}: RemoteAppsSectionProps) {
  const supported = useHostFeature(serverId, "streamRemoteApp");
  const isConnected = useHostRuntimeIsConnected(serverId);
  const activeConnection = useHostRuntimeSnapshot(serverId)?.activeConnection ?? null;
  const lanRequired =
    (appleLanOnly ?? REMOTE_APP_LAN_ONLY_ON_APPLE) && !isLanActiveConnection(activeConnection);
  const { sources, failed } = useStreamAppSources(
    serverId,
    !REMOTE_APP_IOS_V1_DISABLED && supported && !lanRequired,
  );
  const projects = useStreamAppProjects(serverId);
  const [query, setQuery] = useState(initialSearchQuery);
  const lastServerId = useRef(serverId);
  const currentSources = lastServerId.current === serverId ? sources : null;
  const projectSources = useMemo(
    () =>
      currentSources?.filter(
        (source) => !projectId || !source.projectIds || source.projectIds.includes(projectId),
      ) ?? null,
    [currentSources, projectId],
  );
  const currentFailed = lastServerId.current === serverId && failed;
  const currentQuery = lastServerId.current === serverId ? query : "";
  const updateQuery = useCallback(
    (next: string) => {
      setQuery(next);
      onSearchQueryChange?.(next);
    },
    [onSearchQueryChange],
  );

  useEffect(() => {
    if (lastServerId.current !== serverId) {
      lastServerId.current = serverId;
      setQuery("");
    }
  }, [serverId]);

  if (!supported && !quickAccess && !REMOTE_APP_IOS_V1_DISABLED) return null;
  return (
    <RemoteAppsResults
      discovery={children}
      serverId={serverId}
      projectId={projectId}
      supported={supported}
      isConnected={isConnected}
      lanRequired={lanRequired}
      failed={currentFailed}
      sources={projectSources}
      projects={projectId ? undefined : projects}
      query={currentQuery}
      onQuery={updateQuery}
      onOpen={onOpen}
      searchable={searchable}
      quickAccess={quickAccess}
      listMaxHeight={listMaxHeight}
      iosV1Disabled={REMOTE_APP_IOS_V1_DISABLED}
      onAddApps={onAddApps}
    />
  );
}

/** The saved-apps empty state: what is missing and the one action that fixes it. */
function QuickAccessEmpty({ note, onAddApps }: { note: string; onAddApps?(): void }) {
  return (
    <View style={remoteAppStyles.quickAccessEmpty} testID="quick-access-empty">
      <View style={remoteAppStyles.quickAccessEmptyGlyph}>
        <MutedAppWindow size={18} />
      </View>
      <View style={remoteAppStyles.quickAccessEmptyCopy}>
        <Text style={remoteAppStyles.quickAccessTitle}>{note}</Text>
        <Text style={remoteAppStyles.sectionNote}>
          Add the apps you use most to open them here in one step
        </Text>
        {onAddApps ? (
          <View style={remoteAppStyles.quickAccessEmptyActions}>
            <Button size="sm" leftIcon={Plus} onPress={onAddApps}>
              Add apps
            </Button>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Which parts of the results show, from the host's answer and the search. */
function resultsLayout({
  availability,
  note,
  sources,
  visibleCount,
  searchable,
  quickAccess,
  hasDiscovery,
  projectId,
}: {
  availability: string;
  note: string;
  sources: StreamSource[] | null;
  visibleCount: number;
  searchable: boolean;
  quickAccess: boolean;
  hasDiscovery: boolean;
  projectId?: string;
}) {
  const ready = !availability;
  const hasSaved = Boolean(sources && sources.length > 0);
  // The computer-wide Quick Access list with nothing saved offers the one fix, Add apps.
  const emptyState = quickAccess && ready && !projectId && sources !== null && !hasSaved;
  return {
    // Search filters saved apps and installed-app discovery; with neither there is nothing to search.
    showSearch: searchable && ready && (!quickAccess || hasSaved || hasDiscovery),
    emptyState,
    showNote: ready && Boolean(note) && !emptyState,
    noMatches: ready && !note && visibleCount === 0,
    showRows: ready && !note && visibleCount > 0,
  };
}

function RemoteAppsList({
  serverId,
  sources,
  projects,
  onOpen,
  quickAccess,
  listMaxHeight,
}: {
  serverId: string;
  sources: StreamSource[];
  projects?: readonly StreamAppProjectOption[];
  onOpen(source: StreamSource, focus: boolean): void;
  quickAccess: boolean;
  listMaxHeight?: number;
}) {
  const grid = useTileGrid({
    minTile: QUICK_ACCESS_TILE_MIN,
    gap: QUICK_ACCESS_TILE_GAP,
    maxColumns: QUICK_ACCESS_MAX_COLUMNS,
  });
  let listStyle: StyleProp<ViewStyle>;
  if (quickAccess)
    listStyle = listMaxHeight
      ? [remoteAppStyles.quickAccessList, { maxHeight: listMaxHeight }]
      : remoteAppStyles.quickAccessList;
  return (
    <ScrollView
      style={listStyle}
      contentContainerStyle={quickAccess ? remoteAppStyles.quickAccessGrid : undefined}
      onLayout={quickAccess ? grid.onLayout : undefined}
      nestedScrollEnabled
    >
      {sources.map((source) => (
        <RemoteAppRow
          key={`${serverId}:${source.sourceId}`}
          serverId={serverId}
          source={source}
          onOpen={onOpen}
          quickAccess={quickAccess}
          projects={projects}
          tileStyle={grid.itemStyle}
        />
      ))}
    </ScrollView>
  );
}

function RemoteAppsResults({
  discovery,
  serverId,
  projectId,
  supported,
  isConnected,
  lanRequired,
  failed,
  sources,
  projects,
  query,
  onQuery,
  onOpen,
  searchable,
  quickAccess,
  listMaxHeight,
  iosV1Disabled,
  onAddApps,
}: {
  discovery?: ReactNode;
  serverId: string;
  supported: boolean;
  isConnected: boolean;
  lanRequired: boolean;
  failed: boolean;
  sources: StreamSource[] | null;
  projects?: readonly StreamAppProjectOption[];
  query: string;
  onQuery(value: string): void;
  onOpen(source: StreamSource, focus: boolean): void;
  searchable: boolean;
  quickAccess: boolean;
  listMaxHeight?: number;
  iosV1Disabled: boolean;
  projectId?: string;
  onAddApps?(): void;
}) {
  const visibleSources = filterSources(sources, query);
  const availability = availabilityNote(supported, isConnected, lanRequired, failed, iosV1Disabled);
  const note = sourcesNote(sources, quickAccess, projectId);
  const layout = resultsLayout({
    availability,
    note,
    sources,
    visibleCount: visibleSources.length,
    searchable,
    quickAccess,
    hasDiscovery: Boolean(discovery),
    projectId,
  });

  return (
    <View
      style={quickAccess ? remoteAppStyles.quickAccessSection : remoteAppStyles.section}
      testID="remote-apps-section"
    >
      {!quickAccess && <Text style={remoteAppStyles.sectionTitle}>Remote apps</Text>}
      {layout.showSearch && (
        <FormTextInput
          key={serverId}
          accessibilityLabel="Search Quick Access apps"
          placeholder={discovery ? "Search apps on this computer" : "Search Quick Access apps"}
          initialValue={query}
          onChangeText={onQuery}
          style={remoteAppStyles.searchInput}
        />
      )}
      {availability ? (
        <Text
          style={remoteAppStyles.sectionNote}
          accessibilityRole={lanRequired || failed ? "alert" : undefined}
        >
          {availability}
        </Text>
      ) : null}
      {layout.emptyState ? <QuickAccessEmpty note={note} onAddApps={onAddApps} /> : null}
      {layout.showNote ? <Text style={remoteAppStyles.sectionNote}>{note}</Text> : null}
      {layout.noMatches && (
        <Text style={remoteAppStyles.sectionNote}>No Quick Access apps match this search.</Text>
      )}
      {layout.showRows && (
        <RemoteAppsList
          serverId={serverId}
          sources={visibleSources}
          projects={projects}
          onOpen={onOpen}
          quickAccess={quickAccess}
          listMaxHeight={listMaxHeight}
        />
      )}
      {!availability && discovery}
    </View>
  );
}
