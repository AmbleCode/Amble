import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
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
}

function RemoteAppRow({
  serverId,
  source,
  onOpen,
  quickAccess = false,
  projects,
}: {
  serverId: string;
  source: StreamSource;
  onOpen(source: StreamSource, focus: boolean): void;
  quickAccess?: boolean;
  /** Present on the computer-wide surface, where rows name their project scope. */
  projects?: readonly StreamAppProjectOption[];
}) {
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
  if (quickAccess)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        disabled={disabled}
        onPress={select}
        style={remoteAppStyles.quickAccessRow}
        testID={`quick-access-app-${source.sourceId}`}
      >
        <StreamAppIcon source={source} />
        <View style={remoteAppStyles.sectionContent}>
          <Text style={remoteAppStyles.sectionRowTitle} numberOfLines={1}>
            {source.title}
          </Text>
          <Text
            style={remoteAppStyles.sectionNote}
            accessibilityRole={launch.error ? "alert" : undefined}
          >
            {presentation.detail}
          </Text>
          {scopeLine}
        </View>
        <Text style={remoteAppStyles.retryText}>{presentation.action}</Text>
      </Pressable>
    );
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
    />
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
}) {
  const visibleSources = filterSources(sources, query);
  const availability = availabilityNote(supported, isConnected, lanRequired, failed, iosV1Disabled);
  const note = sourcesNote(sources, quickAccess, projectId);
  const showRows = !availability && !note && visibleSources.length > 0;
  let listStyle: typeof remoteAppStyles.quickAccessList | undefined;
  if (quickAccess) listStyle = remoteAppStyles.quickAccessList;
  const boundedListStyle =
    quickAccess && listMaxHeight ? [listStyle, { maxHeight: listMaxHeight }] : listStyle;

  return (
    <View style={remoteAppStyles.section} testID="remote-apps-section">
      {!quickAccess && <Text style={remoteAppStyles.sectionTitle}>Remote apps</Text>}
      {searchable && !availability && (
        <EditingTextInput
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
      {!availability && note ? <Text style={remoteAppStyles.sectionNote}>{note}</Text> : null}
      {!availability && !note && visibleSources.length === 0 && (
        <Text style={remoteAppStyles.sectionNote}>No Quick Access apps match this search.</Text>
      )}
      {showRows && (
        <ScrollView style={boundedListStyle} nestedScrollEnabled>
          {visibleSources.map((source) => (
            <RemoteAppRow
              key={`${serverId}:${source.sourceId}`}
              serverId={serverId}
              source={source}
              onOpen={onOpen}
              quickAccess={quickAccess}
              projects={projects}
            />
          ))}
        </ScrollView>
      )}
      {!availability && discovery}
    </View>
  );
}
