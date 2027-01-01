import { useCallback, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Activity from "lucide-react-native/icons/activity";
import CheckCircle2 from "lucide-react-native/icons/circle-check";
import Circle from "lucide-react-native/icons/circle";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleDashed from "lucide-react-native/icons/circle-dashed";
import FolderOpen from "lucide-react-native/icons/folder-open";
import Monitor from "lucide-react-native/icons/monitor";
import Play from "lucide-react-native/icons/play";
import Plug from "lucide-react-native/icons/plug";
import Smartphone from "lucide-react-native/icons/smartphone";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { DestinationHeader } from "@/components/headers/destination-header";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ALL_HOSTS_OPTION_ID } from "@/components/hosts/host-picker";
import { ComputerSelector } from "@/components/hosts/computer-selector";
import { ProjectIconView } from "@/components/project-icon-view";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { SharedWithYouSection } from "@/features/mobile-viewer/client-preview/shared-with-you";
import { getIsElectron, isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";
import { formatTimeAgo } from "@/utils/time";
import {
  LIBRARY_FILTERS,
  latestProjectWork,
  libraryProjectPrimaryAction,
  libraryProjectComputers,
  libraryProjectRowStatusKey,
  type LibraryFilter,
  type LibraryProjectView,
  type LibraryStatusKey,
} from "./model";

const ThemedFolderOpen = withUnistyles(FolderOpen);
const ThemedPlug = withUnistyles(Plug);
const ThemedSmartphone = withUnistyles(Smartphone);

const foregroundIconMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const DESKTOP_ROW_ICON_SIZE = 40;

const STATUS_VARIANT: Record<LibraryStatusKey, StatusBadgeVariant> = {
  scripts: "muted",
  working: "success",
  needsInput: "warning",
  ready: "warning",
  failed: "error",
  idle: "muted",
  unknown: "muted",
};

export interface LibraryHostOption {
  serverId: string;
  label: string;
}

export interface LibraryContentProps {
  isCompact: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  filter: LibraryFilter;
  onFilterChange: (value: LibraryFilter) => void;
  projects: readonly LibraryProjectView[];
  totalProjectCount: number;
  iconDataByViewKey: ReadonlyMap<string, string | null>;
  /** Display host names by serverId; used for real project context, never as identity. */
  hostNamesByServerId?: ReadonlyMap<string, string>;
  /** Computers offered by the desktop Library header selector. */
  hostFilterHosts?: readonly LibraryHostOption[];
  /** Selected computer id (`ALL_HOSTS_OPTION_ID` for every computer). */
  selectedHostId?: string;
  onSelectHost?: (id: string) => void;
  /** Online computers in view, shown in the header summary. Derived from the host runtime. */
  connectedHostCount?: number;
  /** In-view computers with a real connection problem, shown in the header summary. */
  attentionHostCount?: number;
  isLoading: boolean;
  hasHosts: boolean;
  /** Opens the existing connection methods, independently of the project picker. */
  onAddComputer: () => void;
  onCreateProject: () => void;
  /** Existing chat creation composer, gated by the selected computer's capabilities. */
  chatComposer?: ReactNode;
  /** Expand the retained embedded editor while preserving Library state. */
  chatComposerFullscreen?: boolean;
  /** Shown instead of the empty list and setup shortcuts while there are no projects. */
  startTiles?: ReactNode;
  /** Existing platform-specific options that do not require a connected computer. */
  noComputerActions?: ReactNode;
  onSetupProviders: () => void;
  /** Opens the existing local-owner pairing owner; null when this install has no local host. */
  onPairDevice: (() => void) | null;
  onOpenProject: (project: LibraryProjectView) => void;
  onOpenProjectDetails: (project: LibraryProjectView) => void;
  onRefresh: () => void;
  /** Secondary project actions from their existing owners; rendered in the row's trailing slot. */
  renderProjectActions?: (project: LibraryProjectView) => ReactNode;
  /** Per-computer connection notices, composed by the screen from the host runtime. */
  connectionNotices?: ReactNode;
  hostCard?: ReactNode;
  /** Optional first-session help button, owned by product-help. */
  firstLoadHelp?: ReactNode;
  community: ReactNode;
}

function attentionCountForStatus(project: LibraryProjectView, key: LibraryStatusKey): number {
  if (key === "needsInput") return project.needsInputCount;
  if (key === "failed") return project.failedCount;
  if (key === "ready") return project.readyCount;
  return 0;
}

/** The identity fallback letter for a project without a discovered icon. */
function projectInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}

/**
 * The project's row status. A project whose computers are all offline reports Unavailable
 * instead of a stale idle/working label from cached data: the row keeps the last-known
 * conversation with its timestamp, but never claims live state it cannot see.
 */
function StatusBadges({
  project,
  hideIdle = false,
  compact = false,
}: {
  project: LibraryProjectView;
  hideIdle?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const key = libraryProjectRowStatusKey(project);
  // Show the real agent count on the attention badge. Multiple distinct agents can need a
  // person at once, and the count must not be hidden behind the latest-workspace summary.
  const count =
    key === "working" ? (project.workingCount ?? 0) : attentionCountForStatus(project, key);
  const statusLabel =
    key === "scripts" && project.runningAppService
      ? t("library.status.appRunning")
      : t(`library.status.${key}`);
  // Phone rows carry short status forms so the badge fits the narrow rail. They are translated
  // like the desktop label rather than hardcoded, so a non-English client reads its own status.
  const compactKey = key === "unknown" && project.onlineHostCount === 0 ? "unknownOffline" : key;
  const compactLabel = t(`library.status.compact.${compactKey}`, { defaultValue: statusLabel });
  const visibleStatusLabel = compact ? compactLabel : statusLabel;
  const label = count > 1 ? `${visibleStatusLabel} · ${count}` : visibleStatusLabel;
  const variant = STATUS_VARIANT[key];
  // Leading slots are elements, so they are built once rather than inline in the prop.
  const leading = useMemo(() => {
    const Icon = statusGlyph(key);
    return <Icon size={12} color={statusGlyphColor(variant)} />;
  }, [key, variant]);
  const scriptsLeading = useMemo(
    () => <Play size={12} color={statusGlyphColor(STATUS_VARIANT.scripts)} />,
    [],
  );
  return (
    <>
      {!(hideIdle && key === "idle") ? (
        <StatusBadge label={label} variant={variant} leading={leading} />
      ) : null}
      {/* A running script is not proof the app or preview is up, and it must not hide a
          permission request or a failure. Agent work and scripts are separate signals, so
          both stay visible when both are true. */}
      {project.runningScripts && key !== "scripts" ? (
        <StatusBadge
          label={t(
            project.runningAppService ? "library.status.appRunning" : "library.status.scripts",
          )}
          variant={STATUS_VARIANT.scripts}
          leading={scriptsLeading}
        />
      ) : null}
    </>
  );
}

/** The concept gives each status a glyph. The label and variant stay the real project state. */
function statusGlyph(key: LibraryStatusKey) {
  if (key === "needsInput" || key === "failed") return CircleAlert;
  if (key === "ready") return CheckCircle2;
  if (key === "scripts") return Play;
  if (key === "working") return Activity;
  if (key === "idle") return Circle;
  return CircleDashed;
}

function statusGlyphColor(variant: StatusBadgeVariant): string {
  if (variant === "success") return styles.statusGlyphSuccess.color;
  if (variant === "warning") return styles.statusGlyphWarning.color;
  if (variant === "error") return styles.statusGlyphError.color;
  return styles.statusGlyphMuted.color;
}

/**
 * Host context only: an offline count or a multi-computer count, else the real computer name.
 * It is never a workspace count — that is appended by the caller with correct plural.
 */
function projectContextLabel(
  project: LibraryProjectView,
  hostNamesByServerId: ReadonlyMap<string, string> | undefined,
  t: ReturnType<typeof useTranslation>["t"],
): string | null {
  const computers = libraryProjectComputers(project);
  if (project.onlineHostCount < computers.length) {
    return t("library.card.offlineHosts", { n: computers.length - project.onlineHostCount });
  }
  if (computers.length > 1) {
    return t("library.card.hostCountMany", { n: computers.length });
  }
  const serverId = project.hosts[0]?.serverId;
  const hostName = serverId ? hostNamesByServerId?.get(serverId)?.trim() : undefined;
  return hostName || null;
}

function workspaceCountLabel(
  project: LibraryProjectView,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  return project.workspaceCount === 1
    ? t("library.card.workspaceCountOne", { n: project.workspaceCount })
    : t("library.card.workspaceCountMany", { n: project.workspaceCount });
}

function LibraryConversation({
  composer,
  fullscreen,
}: {
  composer: ReactNode;
  fullscreen: boolean;
}) {
  if (!composer) return null;
  return (
    <View style={fullscreen ? styles.fullscreen : undefined}>
      <RetainedPanelActivity active>
        <View style={fullscreen && styles.fullscreen}>{composer}</View>
      </RetainedPanelActivity>
    </View>
  );
}

function libraryLayoutStyles(isCompact: boolean, isEmpty: boolean, fullscreen: boolean) {
  return {
    scroll: [
      styles.scroll,
      !isCompact && styles.scrollDesktop,
      isEmpty && styles.scrollEmpty,
      fullscreen && styles.fullscreenScroll,
    ],
    header: fullscreen ? styles.hidden : styles.header,
    content: [
      styles.content,
      isEmpty && styles.contentEmpty,
      fullscreen && styles.fullscreenContent,
    ],
    siblings: fullscreen ? styles.hidden : styles.content,
  };
}

export function LibraryContent({
  isCompact,
  query,
  onQueryChange,
  filter,
  onFilterChange,
  projects,
  totalProjectCount,
  iconDataByViewKey,
  hostNamesByServerId,
  hostFilterHosts,
  selectedHostId = ALL_HOSTS_OPTION_ID,
  onSelectHost,
  connectedHostCount = 0,
  attentionHostCount = 0,
  isLoading,
  hasHosts,
  onAddComputer,
  onCreateProject,
  chatComposer,
  chatComposerFullscreen = false,
  startTiles,
  noComputerActions,
  onSetupProviders,
  onPairDevice,
  onOpenProject,
  onOpenProjectDetails,
  onRefresh,
  renderProjectActions,
  connectionNotices,
  hostCard,
  firstLoadHelp,
  community,
}: LibraryContentProps) {
  const { t } = useTranslation();
  const isEmpty = totalProjectCount === 0 && !isLoading;
  const layout = libraryLayoutStyles(isCompact, isEmpty, chatComposerFullscreen);
  const filters = LIBRARY_FILTERS.map((value) => ({
    value,
    label: t(`library.filters.${value}`),
    testID: `library-filter-${value}`,
  }));

  return (
    <View style={styles.container} testID="library-screen">
      <ScrollView
        contentContainerStyle={layout.scroll}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!chatComposerFullscreen}
        testID="library-scroll"
      >
        <View style={layout.header}>
          <LibraryHeader
            isCompact={isCompact}
            hostFilterHosts={hostFilterHosts}
            selectedHostId={selectedHostId}
            onSelectHost={onSelectHost}
            connectedHostCount={connectedHostCount}
            attentionHostCount={attentionHostCount}
            firstLoadHelp={firstLoadHelp}
          />

          {hostCard ? <View style={styles.hostCard}>{hostCard}</View> : null}

          {connectionNotices ? (
            <View style={styles.notices} testID="library-connection-notices">
              {connectionNotices}
            </View>
          ) : null}

          {totalProjectCount > 0 ? (
            <View style={styles.controls}>
              <SearchField
                value={query}
                onChangeText={onQueryChange}
                placeholder={
                  isCompact ? t("library.searchPlaceholderCompact") : t("library.searchPlaceholder")
                }
                clearAccessibilityLabel={t("library.searchClear")}
                testID="library-search"
                clearTestID="library-search-clear"
                size={isCompact ? "sm" : "md"}
                style={styles.search}
              />
              <SegmentedControl
                options={filters}
                value={filter}
                onValueChange={onFilterChange}
                variant="grouped"
                size={isCompact ? "sm" : "md"}
                testID="library-filters"
              />
            </View>
          ) : null}
        </View>
        <View style={layout.content}>
          <View style={layout.siblings}>
            {startTiles ?? (
              <LibraryBody
                isCompact={isCompact}
                projects={projects}
                totalProjectCount={totalProjectCount}
                filter={filter}
                isLoading={isLoading}
                hasHosts={hasHosts}
                onAddComputer={onAddComputer}
                iconDataByViewKey={iconDataByViewKey}
                hostNamesByServerId={hostNamesByServerId}
                onCreateProject={onCreateProject}
                noComputerActions={noComputerActions}
                onOpenProject={onOpenProject}
                onOpenProjectDetails={onOpenProjectDetails}
                onRefresh={onRefresh}
                renderProjectActions={renderProjectActions}
              />
            )}
          </View>
          <LibraryConversation composer={chatComposer} fullscreen={chatComposerFullscreen} />
          <View style={layout.siblings}>
            {/* Apps other people shared with this device. A shared app is a different grant from
            a project this device develops, so it sits in its own section and opens through
            the app-only viewer route, never a workspace. */}
            <SharedWithYouSection />

            {hasHosts && !startTiles ? (
              <SetupShortcuts
                isCompact={isCompact}
                showAddProject={totalProjectCount > 0}
                onAddProject={onCreateProject}
                onSetupProviders={onSetupProviders}
                onPairDevice={onPairDevice}
              />
            ) : null}

            <View style={styles.community}>{community}</View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * The desktop header: title/subtitle, then the computer selector and the real connection
 * summary. The summary is text, so an unavailable computer never reads as connected.
 */
function LibraryHeader({
  firstLoadHelp,
  isCompact,
  hostFilterHosts,
  selectedHostId,
  onSelectHost,
  connectedHostCount,
  attentionHostCount,
}: {
  isCompact: boolean;
  firstLoadHelp?: ReactNode;
  hostFilterHosts?: readonly LibraryHostOption[];
  selectedHostId?: string;
  onSelectHost?: (id: string) => void;
  connectedHostCount?: number;
  attentionHostCount?: number;
}) {
  const { t } = useTranslation();
  const showHostSelector =
    !isCompact && hostFilterHosts !== undefined && hostFilterHosts.length > 0;

  return (
    <>
      <DestinationHeader
        title={t("library.title")}
        subtitle={t("library.subtitle")}
        actionsAlignment="start"
        actions={
          <>
            {showHostSelector ? (
              <>
                <LibraryHostSelector
                  hosts={hostFilterHosts}
                  value={selectedHostId ?? ALL_HOSTS_OPTION_ID}
                  onSelect={onSelectHost}
                />
                <ConnectionSummary
                  connectedCount={connectedHostCount ?? 0}
                  attentionCount={attentionHostCount ?? 0}
                />
              </>
            ) : null}
            {isCompact ? null : firstLoadHelp}
          </>
        }
      />
      {isCompact ? firstLoadHelp : null}
    </>
  );
}

/**
 * The desktop header's computer selector. It delegates to the shared `ComputerSelector` (the same
 * selector Activity uses) and supplies only the Library's label, search and option test ids.
 */
function LibraryHostSelector({
  hosts,
  value,
  onSelect,
}: {
  hosts: readonly LibraryHostOption[];
  value: string;
  onSelect?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const allComputersLabel = t("library.allComputers");
  const hostOptionTestID = useCallback((serverId: string) => `library-host-option-${serverId}`, []);

  return (
    <ComputerSelector
      hosts={hosts}
      value={value}
      onSelect={onSelect}
      allComputersLabel={allComputersLabel}
      searchable
      desktopMinWidth={220}
      triggerTestID="library-host-selector"
      hostOptionTestID={hostOptionTestID}
    />
  );
}

/** Online count plus the real number of computers that need attention. Never colour alone. */
function ConnectionSummary({
  connectedCount,
  attentionCount,
}: {
  connectedCount: number;
  attentionCount: number;
}) {
  const { t } = useTranslation();
  const connectedLabel = t("library.connected", { n: connectedCount });
  const attentionLabel =
    attentionCount === 1
      ? t("library.connection.needsAttentionOne", { n: attentionCount })
      : t("library.connection.needsAttentionMany", { n: attentionCount });
  return (
    <View style={styles.summary} testID="library-connection-summary">
      <View style={styles.summaryItem} accessible accessibilityLabel={connectedLabel}>
        <View style={styles.connectedDot} />
        <Text style={styles.summaryText}>{connectedLabel}</Text>
      </View>
      {attentionCount > 0 ? (
        <View style={styles.summaryItem} accessible accessibilityLabel={attentionLabel}>
          <View style={styles.attentionDot} />
          <Text style={styles.summaryText}>{attentionLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The project surface below the controls: one compact list of project rows with subtle
 * separators, and the distinct loading / no-host / no-project / no-match states.
 */
function LibraryBody({
  isCompact,
  projects,
  totalProjectCount,
  filter,
  isLoading,
  hasHosts,
  onAddComputer,
  iconDataByViewKey,
  hostNamesByServerId,
  onCreateProject,
  noComputerActions,
  onOpenProject,
  onOpenProjectDetails,
  onRefresh,
  renderProjectActions,
}: {
  isCompact: boolean;
  projects: readonly LibraryProjectView[];
  totalProjectCount: number;
  filter: LibraryFilter;
  isLoading: boolean;
  hasHosts: boolean;
  onAddComputer: () => void;
  iconDataByViewKey: ReadonlyMap<string, string | null>;
  hostNamesByServerId?: ReadonlyMap<string, string>;
  onCreateProject: () => void;
  noComputerActions?: ReactNode;
  onOpenProject: (project: LibraryProjectView) => void;
  onOpenProjectDetails: (project: LibraryProjectView) => void;
  onRefresh: () => void;
  renderProjectActions?: (project: LibraryProjectView) => ReactNode;
}) {
  const { t } = useTranslation();
  const listedComputer = projects[0]?.hosts[0]?.serverId;
  const omitComputer =
    isCompact &&
    !!listedComputer &&
    projects.every((project) => project.hosts.every((host) => host.serverId === listedComputer));

  // Directory hydration is per computer. Keep already-known projects available while a
  // second computer loads, otherwise the list and its scroll range disappear mid-browse.
  if (isLoading && totalProjectCount === 0) {
    return (
      <View style={styles.centered}>
        <LoadingSpinner size="large" color={styles.spinnerColor.color} />
      </View>
    );
  }
  if (!hasHosts) {
    const isBrowserClient = isWeb && !getIsElectron();
    return (
      <LibraryEmptyState
        title={t(
          isBrowserClient ? "library.states.browserHostTitle" : "library.states.noHostsTitle",
        )}
        description={t(
          isBrowserClient
            ? "library.states.browserHostDescription"
            : "library.states.noHostsDescription",
        )}
        actionLabel={t(
          isBrowserClient ? "library.actions.connectHost" : "library.actions.addComputer",
        )}
        onAction={onAddComputer}
        secondaryActions={noComputerActions}
        testID="library-empty-hosts"
      />
    );
  }
  if (totalProjectCount === 0) {
    return (
      <LibraryEmptyState
        title={t("library.states.noProjectsTitle")}
        description={t("library.states.noProjectsDescription")}
        actionLabel={t("library.setup.addProject.title")}
        onAction={onCreateProject}
        testID="library-empty-projects"
      />
    );
  }
  if (projects.length === 0) {
    const isRunningFilter = filter === "running";
    return (
      <LibraryEmptyState
        title={t(isRunningFilter ? "library.states.noRunningTitle" : "library.states.noMatchTitle")}
        description={t(
          isRunningFilter
            ? "library.states.noRunningDescription"
            : "library.states.noMatchDescription",
        )}
        actionLabel={null}
        onAction={onRefresh}
        testID="library-empty-match"
      />
    );
  }
  return (
    <View style={styles.list} testID="library-projects">
      {projects.map((project, index) => (
        <ProjectRow
          key={project.viewKey}
          project={project}
          isCompact={isCompact}
          omitComputer={omitComputer}
          isFirst={index === 0}
          iconDataUri={iconDataByViewKey.get(project.viewKey) ?? null}
          hostNamesByServerId={hostNamesByServerId}
          onOpenProject={onOpenProject}
          onOpenProjectDetails={onOpenProjectDetails}
          renderProjectActions={renderProjectActions}
        />
      ))}
    </View>
  );
}

/**
 * One project row. The row runs the primary action: Open when a
 * computer is online, Details when none is, so the unavailable case is never a dead press.
 */
// Responsive row structure preserves one primary action through all three width plans.
// oxlint-disable-next-line complexity
function ProjectRow({
  project,
  isCompact,
  omitComputer,
  isFirst,
  iconDataUri,
  hostNamesByServerId,
  onOpenProject,
  onOpenProjectDetails,
  renderProjectActions,
}: {
  project: LibraryProjectView;
  isCompact: boolean;
  omitComputer: boolean;
  isFirst: boolean;
  iconDataUri: string | null;
  hostNamesByServerId?: ReadonlyMap<string, string>;
  onOpenProject: (project: LibraryProjectView) => void;
  onOpenProjectDetails: (project: LibraryProjectView) => void;
  renderProjectActions?: (project: LibraryProjectView) => ReactNode;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const compactRow = isCompact || width < 900;
  const mediumRow = !compactRow && width < 1200;
  const [hovered, setHovered] = useState(false);
  const primaryAction = libraryProjectPrimaryAction(project);
  const handlePrimary = useCallback(() => {
    if (primaryAction === "details") onOpenProjectDetails(project);
    else onOpenProject(project);
  }, [onOpenProject, onOpenProjectDetails, primaryAction, project]);
  const handleHoverIn = useCallback(() => setHovered(true), []);
  const handleHoverOut = useCallback(() => setHovered(false), []);
  const context = projectContextLabel(project, hostNamesByServerId, t);
  const work = latestProjectWork(project);
  const primaryLabel =
    primaryAction === "open" ? t("library.card.openAction") : t("library.card.detailsAction");

  if (isCompact) {
    const computer = omitComputer
      ? null
      : libraryProjectComputers(project)
          .map((host) => hostNamesByServerId?.get(host.serverId))
          .filter((name): name is string => Boolean(name))
          .join(", ") || context;
    return (
      <View
        style={[
          styles.row,
          styles.phoneRow,
          !isFirst && styles.rowBorder,
          hovered && styles.rowHovered,
        ]}
        testID={`library-project-row-${project.viewKey}`}
      >
        <Pressable
          onPress={handlePrimary}
          onHoverIn={handleHoverIn}
          onHoverOut={handleHoverOut}
          accessibilityRole="button"
          accessibilityLabel={t(
            primaryAction === "open" ? "library.card.open" : "library.card.details",
            { name: project.name },
          )}
          testID={`library-project-primary-${project.viewKey}`}
          style={styles.phoneRowMain}
        >
          <ProjectIconView
            iconDataUri={iconDataUri}
            initial={projectInitial(project.name)}
            projectViewKey={project.viewKey}
            size={36}
            textStyle={styles.rowIconText}
          />
          <View style={styles.phoneIdentity} testID={`library-project-identity-${project.viewKey}`}>
            <Text style={styles.rowTitle} numberOfLines={2}>
              {project.name}
            </Text>
            {computer ? (
              <Text style={[styles.rowContext, styles.phoneComputer]} numberOfLines={2}>
                {computer}
              </Text>
            ) : null}
            <View style={styles.phoneMetaRow}>
              <View style={styles.phoneMetaText}>
                <Text style={styles.rowContext}>{workspaceCountLabel(project, t)}</Text>
                {work?.at ? (
                  <Text style={styles.rowContext}>· {formatTimeAgo(work.at)}</Text>
                ) : null}
              </View>
              <View style={styles.phoneStatus} testID={`library-project-status-${project.viewKey}`}>
                <StatusBadges project={project} hideIdle compact />
              </View>
            </View>
            {work?.preview ? (
              <Text
                style={styles.phoneWork}
                numberOfLines={1}
                testID={`library-project-work-${project.viewKey}`}
              >
                {work.preview}
              </Text>
            ) : null}
          </View>
        </Pressable>
        {renderProjectActions ? renderProjectActions(project) : null}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.row,
        !isFirst && styles.rowBorder,
        hovered && styles.rowHovered,
        compactRow && styles.rowCompact,
      ]}
      testID={`library-project-row-${project.viewKey}`}
    >
      <Pressable
        onPress={handlePrimary}
        onHoverIn={handleHoverIn}
        onHoverOut={handleHoverOut}
        accessibilityRole="button"
        accessibilityLabel={t(
          primaryAction === "open" ? "library.card.open" : "library.card.details",
          { name: project.name },
        )}
        testID={`library-project-primary-${project.viewKey}`}
        style={[
          styles.rowMain,
          compactRow && styles.rowMainCompact,
          mediumRow && styles.rowMainMedium,
        ]}
      >
        <ProjectIconView
          iconDataUri={iconDataUri}
          initial={projectInitial(project.name)}
          projectViewKey={project.viewKey}
          size={compactRow ? 36 : DESKTOP_ROW_ICON_SIZE}
          textStyle={styles.rowIconText}
        />
        <View
          style={[styles.identity, compactRow && styles.identityCompact]}
          testID={`library-project-identity-${project.viewKey}`}
        >
          <Text style={styles.rowTitle} numberOfLines={compactRow ? 2 : 1}>
            {project.name}
          </Text>
          <Text style={styles.rowContext} numberOfLines={1}>
            {context ? `${context} · ` : ""}
            {workspaceCountLabel(project, t)}
          </Text>
        </View>
        {mediumRow ? (
          <View
            style={[styles.statusCell, styles.statusCellMedium]}
            testID={`library-project-status-${project.viewKey}`}
          >
            <StatusBadges project={project} />
          </View>
        ) : null}
        <View
          style={[styles.work, mediumRow && styles.workMedium, compactRow && styles.workCompact]}
          testID={`library-project-work-${project.viewKey}`}
        >
          <Text style={styles.workValue} numberOfLines={compactRow || mediumRow ? 2 : 1}>
            {work ? work.preview : t("library.card.noRecentTask")}
          </Text>
          {work?.at ? (
            <Text style={styles.workMeta} numberOfLines={1}>
              {formatTimeAgo(work.at)}
            </Text>
          ) : null}
        </View>
        {!mediumRow ? (
          <View
            style={[styles.statusCell, compactRow && styles.statusCellCompact]}
            testID={`library-project-status-${project.viewKey}`}
          >
            <StatusBadges project={project} />
          </View>
        ) : null}
      </Pressable>
      <View
        style={[
          styles.rowActions,
          mediumRow && styles.rowActionsMedium,
          compactRow && styles.rowActionsCompact,
        ]}
      >
        <Text
          accessible={false}
          importantForAccessibility="no"
          pointerEvents="none"
          style={styles.rowActionLabel}
          testID={`library-project-cue-${project.viewKey}`}
        >
          {primaryLabel}
        </Text>
        {renderProjectActions ? renderProjectActions(project) : null}
      </View>
    </View>
  );
}

interface SetupShortcut {
  key: string;
  icon: ComponentType<{ size: number; uniProps: (theme: Theme) => { color: string } }>;
  title: string;
  description: string;
  onPress: () => void;
}

/**
 * The four setup shortcuts beneath the list. Each opens the existing owner it names: the full
 * add-project flow (folder, clone, blank project and import), the import-session sheet, the
 * host provider settings, and local-owner pairing. Nothing here starts a provider or preview.
 */
function SetupShortcuts({
  isCompact,
  showAddProject,
  onAddProject,
  onSetupProviders,
  onPairDevice,
}: {
  isCompact: boolean;
  showAddProject: boolean;
  onAddProject: () => void;
  onSetupProviders: () => void;
  onPairDevice: (() => void) | null;
}) {
  const { t } = useTranslation();
  const shortcuts: SetupShortcut[] = [
    ...(showAddProject
      ? [
          {
            key: "add-project",
            icon: ThemedFolderOpen,
            title: t("library.setup.addProject.title"),
            description: t("library.setup.addProject.description"),
            onPress: onAddProject,
          },
        ]
      : []),
    {
      key: "setup-providers",
      icon: ThemedPlug,
      title: t("library.setup.setupProviders.title"),
      description: t("library.setup.setupProviders.description"),
      onPress: onSetupProviders,
    },
    // Pairing is this install's local owner. Without one the shortcut is absent rather than a
    // disabled control with nothing behind it.
    ...(onPairDevice
      ? [
          {
            key: "pair-device",
            icon: ThemedSmartphone,
            title: t("library.setup.pairDevice.title"),
            description: t("library.setup.pairDevice.description"),
            onPress: onPairDevice,
          },
        ]
      : []),
  ];

  return (
    <View style={styles.setupSection} testID="library-setup">
      <View style={styles.setupGrid}>
        {shortcuts.map((shortcut) => (
          <SetupShortcutCard key={shortcut.key} shortcut={shortcut} isCompact={isCompact} />
        ))}
      </View>
    </View>
  );
}

function SetupShortcutCard({
  shortcut,
  isCompact,
}: {
  shortcut: SetupShortcut;
  isCompact: boolean;
}) {
  const Icon = shortcut.icon;
  const handlePress = useCallback(() => shortcut.onPress(), [shortcut]);
  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={shortcut.title}
      testID={`library-setup-${shortcut.key}`}
      style={[styles.setupCard, isCompact && styles.setupCardCompact]}
    >
      <Icon size={20} uniProps={foregroundIconMapping} />
      <View style={styles.setupText}>
        <Text style={styles.setupTitle}>{shortcut.title}</Text>
        <Text style={styles.setupDescription}>{shortcut.description}</Text>
      </View>
    </Pressable>
  );
}

function LibraryEmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryActions,
  testID,
}: {
  title: string;
  description: string;
  actionLabel: string | null;
  onAction: () => void;
  secondaryActions?: ReactNode;
  testID: string;
}) {
  return (
    <View style={styles.empty} testID={testID}>
      <Monitor size={28} color={styles.chevronColor.color} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDescription}>{description}</Text>
      {actionLabel ? (
        <Button variant="default" size="md" onPress={onAction} testID={`${testID}-action`}>
          {actionLabel}
        </Button>
      ) : null}
      {secondaryActions}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  hidden: { display: "none" },
  fullscreen: { flex: 1, minHeight: 0 },
  fullscreenScroll: { flex: 1, minHeight: 0, padding: 0, gap: 0, maxWidth: "100%" },
  fullscreenContent: { flex: 1, minHeight: 0, gap: 0, justifyContent: "flex-start" },
  container: { flex: 1, backgroundColor: theme.colors.surface0 },
  scroll: {
    padding: theme.spacing[4],
    paddingBottom: theme.spacing[8],
    gap: theme.spacing[6],
  },
  scrollDesktop: {
    width: "100%",
    maxWidth: 1080,
    alignSelf: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[6],
  },
  scrollEmpty: { flexGrow: 1 },
  content: { gap: theme.spacing[6] },
  contentEmpty: { flexGrow: 1, justifyContent: "center" },
  header: {
    gap: theme.spacing[3],
  },
  headerText: { flex: 1, minWidth: 200, gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["4xl"],
    fontWeight: theme.fontWeight.bold,
  },
  subtitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[3],
  },
  summary: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: theme.spacing[3] },
  summaryItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  summaryText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  connectedDot: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.statusSuccess,
  },
  attentionDot: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.statusWarning,
  },
  notices: { gap: theme.spacing[3] },
  hostCard: { gap: theme.spacing[2] },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[3],
  },
  search: { maxWidth: "100%", flexGrow: 1, minWidth: 200 },
  list: {
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    minHeight: 72,
    backgroundColor: "transparent",
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  rowHovered: { backgroundColor: theme.colors.surface2 },
  rowCompact: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[1] },
  phoneRow: { paddingHorizontal: theme.spacing[3], gap: theme.spacing[1], minHeight: 76 },
  phoneRowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    minHeight: 76,
  },
  phoneIdentity: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  phoneMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
    minWidth: 0,
  },
  phoneComputer: { minWidth: 0 },
  phoneMetaText: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1] },
  phoneStatus: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1], flexShrink: 0 },
  phoneWork: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  rowMainCompact: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: theme.spacing[2],
    paddingBottom: 0,
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: "auto",
  },
  rowMainMedium: { flexWrap: "wrap", alignContent: "center" },
  rowIconText: { fontSize: theme.fontSize.base, fontWeight: theme.fontWeight.medium },
  identity: { flex: 1, minWidth: 160, gap: theme.spacing[1] },
  identityCompact: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", minWidth: 0 },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  rowContext: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  work: { flex: 1.4, minWidth: 180, gap: theme.spacing[1] },
  workMedium: { flexBasis: "100%", flexGrow: 0, paddingLeft: 40 + theme.spacing[4] },
  workCompact: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", minWidth: 0 },
  workValue: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  workMeta: { color: theme.colors.foregroundExtraMuted, fontSize: theme.fontSize.sm },
  statusCell: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    // Reserve the same trailing column in every desktop row. Badge combinations can wrap
    // within it without moving the name or latest-conversation columns beside them.
    flexBasis: "24%",
    flexShrink: 0,
  },
  statusCellCompact: { flexBasis: "auto", flexShrink: 0 },
  statusCellMedium: { flexBasis: "auto", flexShrink: 1, minWidth: 0 },
  rowActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexBasis: "16%",
    flexShrink: 0,
    justifyContent: "flex-end",
  },
  rowActionsMedium: {
    alignSelf: "flex-start",
    marginTop: theme.spacing[3],
    minHeight: DESKTOP_ROW_ICON_SIZE,
  },
  rowActionsCompact: {
    flexBasis: "auto",
    alignSelf: "flex-end",
    paddingBottom: theme.spacing[3],
  },
  rowActionLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  setupSection: { gap: theme.spacing[3] },
  setupGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: theme.spacing[3],
  },
  setupCard: {
    flexGrow: 1,
    flexBasis: 200,
    minWidth: 160,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  setupCardCompact: { flexBasis: 150 },
  setupText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  setupTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  setupDescription: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  centered: { alignItems: "center", justifyContent: "center", padding: theme.spacing[8] },
  spinnerColor: { color: theme.colors.foregroundMuted },
  chevronColor: { color: theme.colors.foregroundMuted },
  statusGlyphSuccess: { color: theme.colors.statusSuccess },
  statusGlyphWarning: { color: theme.colors.statusWarning },
  statusGlyphError: { color: theme.colors.statusDanger },
  statusGlyphMuted: { color: theme.colors.foregroundMuted },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[8],
    gap: theme.spacing[2],
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  emptyDescription: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
    maxWidth: 360,
  },
  community: { alignItems: "center", paddingTop: theme.spacing[4] },
}));
