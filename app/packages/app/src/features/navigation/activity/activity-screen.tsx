import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { ScrollView, Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useIsFocused } from "expo-router/react-navigation";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleDashed from "lucide-react-native/icons/circle-dashed";
import CircleX from "lucide-react-native/icons/circle-x";
import FileText from "lucide-react-native/icons/file-text";
import FolderTree from "lucide-react-native/icons/folder-tree";
import Inbox from "lucide-react-native/icons/inbox";
import Monitor from "lucide-react-native/icons/monitor";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { MenuHeader } from "@/components/headers/menu-header";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { DestinationHeader } from "@/components/headers/destination-header";
import { ALL_HOSTS_OPTION_ID } from "@/components/hosts/host-picker";
import { ComputerSelector } from "@/components/hosts/computer-selector";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProjectIconView } from "@/components/project-icon-view";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { clearAgentAttentionOnSelect } from "@/workspace/clear-agent-attention";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { projectDisplayNameFromProjectId } from "@/utils/project-display-name";
import type { Theme } from "@/styles/theme";
import { useActivityItems } from "./hooks";
import { useActivityAvailability } from "./availability";
import { useActivityViewFilter } from "./view-filter-store";
import {
  activityProjectKey,
  activityProjectOptions,
  filterActivityItems,
  groupActivityByProject,
  groupActivitySections,
  scopeActivityItems,
  type ActivityFilter,
  type ActivityItem,
  type ActivityProjectOption,
  type ActivitySectionId,
  type ActivitySection,
  type ActivityState,
} from "./model";
import { buildActivityHeadline, type ActivityHeadline } from "./headline";
import { ActivityUpcoming } from "./upcoming";
import { ActivityAgentContextMenu } from "./agent-context-menu";
import { PendingInputAnswerInPlace } from "@/features/navigation/pending-input";
import { useActivityAgentActions, type ActivityAgentAction } from "./agent-actions";
import {
  LiveWirePanel,
  useLiveWireProjectOptions,
  type LiveWireRow,
} from "@/features/events-and-schedules/live-wire";

const ThemedFolderTree = withUnistyles(FolderTree);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedInbox = withUnistyles(Inbox);
const ThemedMonitor = withUnistyles(Monitor);
const ThemedCircleAlert = withUnistyles(CircleAlert);
const ThemedCircleX = withUnistyles(CircleX);
const ThemedFileText = withUnistyles(FileText);
const ThemedCircleDashed = withUnistyles(CircleDashed);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const accentIconMapping = (theme: Theme) => ({ color: theme.colors.accent });
const warningIconMapping = (theme: Theme) => ({ color: theme.colors.statusWarning });
const dangerIconMapping = (theme: Theme) => ({ color: theme.colors.statusDanger });
const runningIconMapping = (theme: Theme) => ({ color: theme.colors.statusDotRunning });

const ALL_PROJECTS = "__all_projects__";
const MAX_CONTENT_WIDTH = 1120;
const UPCOMING_PANEL_WIDTH = 300;
const ACTIVITY_LIST_MIN_WIDTH = 420;
const ROW_CELL_MAX_WIDTH = 180;

type FilterValue = ActivityFilter;

const STATE_LABEL_KEY: Record<ActivityState, string> = {
  needs_input: "activity.state.needsInput",
  failed: "activity.state.failed",
  ready: "activity.state.ready",
  running: "activity.state.running",
};

const ACTION_LABEL_KEY: Partial<Record<ActivityState, string>> = {
  needs_input: "activity.action.respond",
  ready: "activity.action.review",
  failed: "activity.action.open",
};

const EMPTY_BODY_KEY: Record<FilterValue, string> = {
  overview: "activity.empty.overview",
  needs_attention: "activity.empty.needsAttention",
  working: "activity.empty.working",
};

const SECTION_TITLE_KEY: Record<ActivitySectionId, string> = {
  needs_input: "activity.sectionNeedsInput",
  review: "activity.sectionReady",
  working: "activity.sectionWorking",
};

const SECTION_STATE: Record<ActivitySectionId, ActivityState> = {
  needs_input: "needs_input",
  review: "ready",
  working: "running",
};

/**
 * The Activity page: what needs a person or is working, from the live agent directory.
 *
 * Rows open the existing agent (which runs its existing attention-clear lifecycle); nothing is
 * acknowledged by mounting or browsing. It is a developer surface, so it is only reachable through
 * the developer navigation; app-only viewer authorization is unchanged.
 */
export function ActivityScreen(): ReactElement {
  const isFocused = useIsFocused();
  if (!isFocused) {
    return <View style={styles.container} />;
  }
  return <ActivityScreenContent />;
}

function paramString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0]?.trim() ?? "";
  }
  return value?.trim() ?? "";
}

function activityHostOptionTestID(option: string): string {
  return `activity-computer-option-${option}`;
}

// The screen composes independently owned loading, scope and activity states in one retained view.
// oxlint-disable-next-line complexity
function ActivityScreenContent(): ReactElement {
  const { t } = useTranslation();
  const router = useRouter();
  const compact = useIsCompactFormFactor();
  const params = useLocalSearchParams<{
    serverId?: string;
    projectId?: string;
    workspaceId?: string;
    filter?: string;
  }>();
  const items = useActivityItems();
  const hosts = useHosts();
  const [filter, setFilter] = useState<FilterValue>("overview");
  const [panel, setPanel] = useState<"activity" | "live-wire">("activity");
  const paramServerId = paramString(params.serverId);
  const paramProjectId = paramString(params.projectId);
  const paramWorkspaceId = paramString(params.workspaceId);
  const paramFilter = paramString(params.filter);
  // The computer + project filter is stored, not component state, so it survives navigating away
  // and back, and so a deep link and the selectors share one source of truth.
  const serverId = useActivityViewFilter((state) => state.serverId);
  const storedProjectKey = useActivityViewFilter((state) => state.projectKey);
  const workspaceId = useActivityViewFilter((state) => state.workspaceId ?? null);
  const clearWorkspace = useActivityViewFilter((state) => state.clearWorkspace);
  const workspaceName = useSessionStore((state) =>
    serverId && workspaceId ? state.sessions[serverId]?.workspaces.get(workspaceId)?.name : null,
  );
  const selectComputer = useActivityViewFilter((state) => state.selectComputer);
  const selectProject = useActivityViewFilter((state) => state.selectProject);
  const applyScope = useActivityViewFilter((state) => state.applyScope);
  const clearViewFilter = useActivityViewFilter((state) => state.clear);
  const reconcileViewFilter = useActivityViewFilter((state) => state.reconcile);

  // A project badge opens this list scoped to that computer + project. A plain visit keeps the
  // stored filter, so the selection is preserved rather than reset on every mount.
  useEffect(() => {
    if (!paramServerId) return;
    applyScope({
      serverId: paramServerId,
      projectKey: paramProjectId ? activityProjectKey(paramServerId, paramProjectId) : null,
      workspaceId: paramWorkspaceId || null,
    });
    if (paramFilter === "needs_attention") {
      setFilter("needs_attention");
      setPanel("activity");
    }
  }, [applyScope, paramProjectId, paramServerId, paramWorkspaceId, paramFilter]);

  const hostServerIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  // A computer that left the host list falls back to every computer, never an empty selection.
  useEffect(() => {
    reconcileViewFilter(hostServerIds);
  }, [hostServerIds, reconcileViewFilter]);

  const hostFilter = serverId ?? ALL_HOSTS_OPTION_ID;
  const projectFilter = storedProjectKey ?? ALL_PROJECTS;

  const hostLabelById = useMemo(
    () => new Map(hosts.map((host) => [host.serverId, hostDisplayName(host)] as const)),
    [hosts],
  );
  const hostOptions = useMemo(
    () => hosts.map((host) => ({ serverId: host.serverId, label: hostDisplayName(host) })),
    [hosts],
  );
  const showHost = hosts.length > 1 || serverId !== null;

  const liveWireProjects = useLiveWireProjectOptions(hostServerIds, serverId);
  const projectOptions = useMemo(() => {
    const options = activityProjectOptions(items, serverId);
    if (panel !== "live-wire") return options;
    return [
      ...new Map([...options, ...liveWireProjects].map((option) => [option.key, option])).values(),
    ];
  }, [items, serverId, panel, liveWireProjects]);
  const scopedItems = useMemo(
    () => scopeActivityItems(items, { serverId, projectKey: storedProjectKey, workspaceId }),
    [items, serverId, storedProjectKey, workspaceId],
  );

  const attentionItems = useMemo(
    () => filterActivityItems(scopedItems, "needs_attention"),
    [scopedItems],
  );
  const workingItems = useMemo(() => filterActivityItems(scopedItems, "working"), [scopedItems]);
  const allSections = useMemo(() => groupActivitySections(scopedItems), [scopedItems]);
  // The filter picks which of the ordered sections render; project sub-groups stay inside each.
  const sections = useMemo(() => {
    if (filter === "overview") {
      return allSections;
    }
    const wantWorking = filter === "working";
    return allSections.filter((section) => (section.id === "working") === wantWorking);
  }, [filter, allSections]);
  const selectedServerIds = useMemo(
    () => (serverId === null ? hosts.map((host) => host.serverId) : [serverId]),
    [hosts, serverId],
  );
  const availability = useActivityAvailability(selectedServerIds, scopedItems.length);
  // The headline counts the whole scope, whichever list filter is showing.
  const headline = useMemo(
    () => buildActivityHeadline(allSections, availability),
    [allSections, availability],
  );

  const filteredEmpty = sections.length === 0;
  const settlesEmpty = availability === "empty" || availability === "ready";
  const isScoped = serverId !== null || storedProjectKey !== null || workspaceId !== null;
  const showEmpty = filteredEmpty && settlesEmpty && !isScoped;
  // A scoped view with nothing in it is not "all caught up". Say so, and offer the way back.
  const showNoMatch = filteredEmpty && settlesEmpty && isScoped;
  const showNoticeCard =
    availability === "loading" || availability === "offline" || availability === "no-hosts";

  const handleSelectHost = useCallback(
    (nextServerId: string) => {
      selectComputer(nextServerId === ALL_HOSTS_OPTION_ID ? null : nextServerId);
    },
    [selectComputer],
  );
  const handleSelectProject = useCallback(
    (nextProjectKey: string) => {
      selectProject(nextProjectKey === ALL_PROJECTS ? null : nextProjectKey);
    },
    [selectProject],
  );
  const clearScope = useCallback(() => {
    clearViewFilter();
  }, [clearViewFilter]);
  const showAllComputers = useCallback(() => selectComputer(null), [selectComputer]);

  const openItem = useCallback(
    (item: ActivityItem) => {
      clearAgentAttentionOnSelect(item.serverId, item.agentId);
      router.push(buildAgentHref(item));
    },
    [router],
  );
  const openLiveWire = useCallback(
    (row: LiveWireRow) => {
      clearAgentAttentionOnSelect(row.serverId, row.agentId);
      router.push(buildHostAgentDetailRoute(row.serverId, row.agentId, row.workspaceId) as Href);
    },
    [router],
  );

  // Overview leads the concept: the full picture first, then the narrower attention lists.
  const filterOptions = useMemo(
    () => [
      {
        value: "overview" as const,
        label: t("activity.filter.overview"),
        testID: "activity-filter-overview",
      },
      {
        value: "needs_attention" as const,
        label: withCount(t("activity.filter.needsAttention"), attentionItems.length),
        testID: "activity-filter-needs-attention",
      },
      {
        value: "working" as const,
        label: withCount(t("activity.filter.working"), workingItems.length),
        testID: "activity-filter-working",
      },
    ],
    [attentionItems.length, t, workingItems.length],
  );

  return (
    <View style={styles.container} testID="activity-screen">
      <MenuHeader borderless title={t("activity.title")} />
      <ScrollView contentContainerStyle={styles.scrollBody}>
        <View style={[styles.content, !compact && styles.contentWide]}>
          <View style={compact ? styles.mainColumn : styles.mainColumnWide}>
            <DestinationHeader
              title={
                panel === "activity" && headline ? headlineTitle(t, headline) : t("activity.title")
              }
              subtitle={
                panel === "activity" && headline
                  ? headlineSubtitle(t, headline)
                  : t("activity.subtitle")
              }
              testID="activity-title"
            />

            <SegmentedControl
              size={compact ? "md" : "sm"}
              options={[
                { value: "activity" as const, label: t("activity.title"), testID: "activity-tab" },
                {
                  value: "live-wire" as const,
                  label: t("activity.liveWire.title", { defaultValue: "Live Wire" }),
                  testID: "activity-live-wire-tab",
                },
              ]}
              style={styles.panelSwitch}
              value={panel}
              onValueChange={setPanel}
            />
            <View style={styles.filterBar}>
              {panel === "activity" ? (
                <SegmentedControl
                  size={compact ? "md" : "sm"}
                  options={filterOptions}
                  value={filter}
                  onValueChange={setFilter}
                />
              ) : null}
              <View style={styles.filterControls}>
                {showHost ? (
                  <ComputerSelector
                    hosts={hostOptions}
                    value={hostFilter}
                    onSelect={handleSelectHost}
                    allComputersLabel={t("activity.filter.allComputers")}
                    // Matches the project filter beside it, which is a md control at every width.
                    size="md"
                    searchable
                    triggerTestID="activity-computer-filter"
                    hostOptionTestID={activityHostOptionTestID}
                  />
                ) : null}
                {projectOptions.length > 1 || storedProjectKey !== null ? (
                  <ActivityProjectFilter
                    options={projectOptions}
                    value={projectFilter}
                    onChange={handleSelectProject}
                  />
                ) : null}
                {panel === "activity" && workspaceId ? (
                  <ActivityWorkspaceScope
                    name={workspaceName || scopedItems[0]?.workspaceName}
                    compact={compact}
                    onShowAll={clearWorkspace}
                  />
                ) : null}
                {isScoped ? <ActivityClearScope onPress={clearScope} /> : null}
              </View>
            </View>

            {panel === "live-wire" ? (
              <LiveWirePanel
                serverIds={hostServerIds}
                serverId={serverId}
                projectKey={storedProjectKey}
                hostLabels={hostLabelById}
                availability={availability}
                onOpen={openLiveWire}
              />
            ) : (
              <>
                <ActivityGroupedSections
                  sections={sections}
                  showHost={showHost}
                  hostLabels={hostLabelById}
                  onOpen={openItem}
                />

                {showNoticeCard ? <ActivityNoticeCard availability={availability} /> : null}
                {availability === "stale" ? <ActivityNoticeCard availability="stale" /> : null}
                {showEmpty ? <ActivityEmptyState filter={filter} /> : null}
                {showNoMatch ? (
                  <ActivityNoMatchState
                    computer={
                      serverId
                        ? (hostLabelById.get(serverId) ?? serverId)
                        : t("activity.filter.allComputers")
                    }
                    scopeLabel={
                      workspaceId
                        ? workspaceName ||
                          scopedItems[0]?.workspaceName ||
                          t("activity.filter.selectedWorkspace")
                        : (projectOptions.find((option) => option.key === storedProjectKey)
                            ?.label ??
                          (storedProjectKey
                            ? projectDisplayNameFromProjectId(
                                storedProjectKey.split("\u0000")[1] ?? "",
                              )
                            : null) ??
                          t("activity.filter.allProjects"))
                    }
                    onShowAll={showAllComputers}
                  />
                ) : null}
              </>
            )}
          </View>

          <View style={[styles.sideColumn, !compact && styles.sideColumnWide]}>
            <ActivityUpcoming serverId={serverId} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function ActivityWorkspaceScope({
  name,
  compact,
  onShowAll,
}: {
  name?: string | null;
  compact: boolean;
  onShowAll: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.filterControls} testID="activity-workspace-scope">
      <Text style={[styles.sectionTitle, styles.workspaceScopeLabel]}>
        {name ? t("activity.filter.workspace", { name }) : t("activity.filter.selectedWorkspace")}
      </Text>
      <Button variant="ghost" size={compact ? "md" : "sm"} onPress={onShowAll}>
        {t("activity.filter.allWorkspaces")}
      </Button>
    </View>
  );
}

/** The same sections and row actions serve Activity and focused workspace attention. */
export function ActivityGroupedSections({
  sections,
  showHost,
  hostLabels,
  onOpen,
  dense = false,
  showProjectHeaders = true,
}: {
  sections: readonly ActivitySection[];
  showHost: boolean;
  hostLabels: ReadonlyMap<string, string>;
  onOpen: (item: ActivityItem) => void;
  dense?: boolean;
  showProjectHeaders?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { onAction, renameModal } = useActivityAgentActions();
  return (
    <>
      {sections.map((section) => (
        <View key={section.id} style={styles.section} testID={`activity-section-${section.id}`}>
          <ActivitySectionHeader
            title={t(SECTION_TITLE_KEY[section.id])}
            sectionId={section.id}
            count={section.items.length}
          />
          {groupActivityByProject(section.items).map((group) => {
            const firstItem = group.items[0]!;
            const label = group.projectName || firstItem.workspaceName || firstItem.workspaceId;
            return (
              <View key={group.key} style={styles.group} testID="activity-group">
                {showProjectHeaders ? (
                  <View style={styles.groupHeader} testID="activity-project-heading">
                    <ProjectIconView
                      iconDataUri={null}
                      initial={(label || "?").trim().charAt(0).toUpperCase()}
                      projectViewKey={`${firstItem.serverId}:${firstItem.projectId || firstItem.workspaceId}`}
                      size={18}
                      textStyle={styles.projectIconText}
                    />
                    <Text style={styles.groupTitle} numberOfLines={1}>
                      {label}
                    </Text>
                    {showHost && hostLabels.get(group.serverId) ? (
                      <View style={styles.rowCell} testID="activity-group-host">
                        <ThemedMonitor size={16} uniProps={mutedIconMapping} />
                        <Text style={styles.rowCellText} numberOfLines={1}>
                          {hostLabels.get(group.serverId)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
                {group.items.map((item, index) => (
                  <ActivityRow
                    key={item.key}
                    item={item}
                    // A group is one computer, so its header names it once; rows name it only
                    // where there is no header.
                    showHost={showHost && !showProjectHeaders}
                    showProject={!showProjectHeaders}
                    hostLabel={hostLabels.get(item.serverId) ?? null}
                    onOpen={onOpen}
                    onAction={onAction}
                    dense={dense}
                    separated={index > 0}
                  />
                ))}
              </View>
            );
          })}
        </View>
      ))}
      {renameModal}
    </>
  );
}

function ActivitySectionHeader({
  title,
  sectionId,
  count,
}: {
  title: string;
  sectionId: ActivitySectionId;
  count: number;
}): ReactElement {
  return (
    <View
      style={styles.sectionHeader}
      accessibilityRole="header"
      accessibilityLabel={withCount(title, count)}
    >
      <ActivityStateIcon state={SECTION_STATE[sectionId]} />
      <Text style={styles.sectionTitle}>{title}</Text>
      <StatusBadge label={String(count)} size="xs" />
    </View>
  );
}

function withCount(label: string, count: number): string {
  return count > 0 ? `${label} · ${count}` : label;
}

function headlineTitle(t: TFunction, headline: ActivityHeadline): string {
  return headline.needs > 0
    ? t("activity.headline.needs", { count: headline.needs })
    : t("activity.headline.clear");
}

function headlineSubtitle(t: TFunction, headline: ActivityHeadline): string {
  const parts = [
    headline.review > 0 ? t("activity.headline.review", { count: headline.review }) : null,
    headline.working > 0 ? t("activity.headline.working", { count: headline.working }) : null,
  ].filter((part): part is string => part !== null);
  // With nothing else to say, the page's own subtitle already names the scope.
  if (parts.length === 0) return t("activity.subtitle");
  return [...parts, t("activity.headline.scope")].join(" · ");
}

function buildAgentHref(item: ActivityItem): Href {
  return buildHostAgentDetailRoute(item.serverId, item.agentId, item.workspaceId) as Href;
}

type ActivityNoticeKind = "no-hosts" | "loading" | "offline" | "stale";

const NOTICE_TEST_ID: Record<ActivityNoticeKind, string> = {
  loading: "activity-loading",
  stale: "activity-stale",
  "no-hosts": "activity-no-hosts",
  offline: "activity-offline",
};

/**
 * Honest loading/offline/stale notice. A host that has not hydrated is unknown, and a
 * disconnected host is unavailable, so the page never claims "all clear" for it.
 */
export function ActivityNoticeCard({
  availability,
}: {
  availability: ActivityNoticeKind;
}): ReactElement {
  const { t } = useTranslation();
  const testID = NOTICE_TEST_ID[availability];
  return (
    <View style={styles.noticeCard} testID={testID} accessibilityLiveRegion="polite">
      <Text style={styles.noticeText}>
        {availability === "no-hosts" ? t("activity.noHosts") : t(`activity.${availability}`)}
      </Text>
    </View>
  );
}

function ActivityEmptyState({ filter }: { filter: FilterValue }): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.emptyCard} testID="activity-empty">
      <View style={styles.emptyIcon}>
        <ThemedInbox size={22} uniProps={accentIconMapping} />
      </View>
      <Text style={styles.emptyTitle}>{t("activity.empty.title")}</Text>
      <Text style={styles.emptyBody}>{t(EMPTY_BODY_KEY[filter])}</Text>
    </View>
  );
}

/**
 * A scoped view with no rows is not "all caught up": another computer or project may still need
 * attention. Name the filtered state and put the way back on the card.
 */
export function ActivityNoMatchState({
  computer,
  scopeLabel,
  onShowAll,
  dense = false,
}: {
  computer: string;
  scopeLabel: string;
  onShowAll?: () => void;
  dense?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={[styles.emptyCard, dense && styles.emptyDense]} testID="activity-no-match">
      {!dense ? (
        <View style={styles.emptyIcon}>
          <ThemedInbox size={22} uniProps={accentIconMapping} />
        </View>
      ) : null}
      <Text style={dense ? styles.emptyDenseTitle : styles.emptyTitle}>
        {t("activity.filter.noMatchScope", { computer, project: scopeLabel })}
      </Text>
      {onShowAll ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("activity.filter.showAllComputers")}
          onPress={onShowAll}
          style={clearActionStyle}
          testID="activity-show-all-computers"
        >
          <Text style={styles.clearActionText}>{t("activity.filter.showAllComputers")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function clearActionStyle({
  pressed,
  hovered = false,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.clearAction, (Boolean(hovered) || pressed) && styles.clearActionHovered];
}

function ActivityClearScope({ onPress }: { onPress: () => void }): ReactElement {
  const { t } = useTranslation();
  const label = t("activity.filter.clear");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="activity-clear-scope"
      onPress={onPress}
      style={clearActionStyle}
    >
      <Text style={styles.clearActionText}>{label}</Text>
    </Pressable>
  );
}

function activityFilterTriggerStyle({
  pressed,
  hovered = false,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [
    styles.filterTrigger,
    Boolean(hovered) && styles.filterTriggerHovered,
    pressed && styles.filterTriggerPressed,
  ];
}

function ActivityProjectFilter({
  options,
  value,
  onChange,
}: {
  options: ActivityProjectOption[];
  value: string;
  onChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const selected = options.find((option) => option.key === value) ?? null;
  const selectAll = useCallback(() => onChange(ALL_PROJECTS), [onChange]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        testID="activity-project-filter"
        accessibilityRole="button"
        accessibilityLabel={t("activity.filter.project")}
        style={activityFilterTriggerStyle}
      >
        <ThemedFolderTree size={14} uniProps={mutedIconMapping} />
        <Text style={styles.filterTriggerText} numberOfLines={1}>
          {selected?.label ?? t("activity.filter.allProjects")}
        </Text>
        <ThemedChevronDown size={14} uniProps={mutedIconMapping} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" width={240}>
        <DropdownMenuItem testID="activity-project-filter-all" onSelect={selectAll}>
          {t("activity.filter.allProjects")}
        </DropdownMenuItem>
        {options.map((option) => (
          <ActivityProjectOptionItem key={option.key} option={option} onSelect={onChange} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ActivityProjectOptionItem({
  option,
  onSelect,
}: {
  option: ActivityProjectOption;
  onSelect: (value: string) => void;
}): ReactElement {
  const handleSelect = useCallback(() => onSelect(option.key), [onSelect, option.key]);
  return (
    <DropdownMenuItem testID={`activity-project-option-${option.key}`} onSelect={handleSelect}>
      {option.label}
    </DropdownMenuItem>
  );
}

function ActivityStateIcon({ state }: { state: ActivityState }): ReactElement {
  switch (state) {
    case "needs_input":
      return <ThemedCircleAlert size={16} uniProps={warningIconMapping} />;
    case "failed":
      return <ThemedCircleX size={16} uniProps={dangerIconMapping} />;
    case "ready":
      return <ThemedFileText size={16} uniProps={mutedIconMapping} />;
    default:
      return <ThemedCircleDashed size={16} uniProps={runningIconMapping} />;
  }
}

function rowStatusStyle(state: ActivityState) {
  switch (state) {
    case "needs_input":
      return styles.rowStatusNeedsInput;
    case "failed":
      return styles.rowStatusFailed;
    case "ready":
      return styles.rowStatusReady;
    default:
      return styles.rowStatusRunning;
  }
}

function activityRowTitle(item: ActivityItem): string {
  return item.title?.trim() || item.taskProgress?.currentTask || item.workspaceName || item.agentId;
}

function activityProjectLabel(item: ActivityItem): string {
  return item.projectName || item.workspaceName || item.workspaceId || item.projectId;
}

function buildActivityRowSubtitle(item: ActivityItem, t: TFunction): string[] {
  const parts: string[] = [];
  if (item.pendingPermissionCount > 0) {
    parts.push(t("activity.pending", { count: item.pendingPermissionCount }));
  }
  if (item.taskProgress) {
    const progress = t("activity.tasks", {
      completed: item.taskProgress.completed,
      total: item.taskProgress.total,
    });
    parts.push(
      item.taskProgress.currentTask ? `${progress} · ${item.taskProgress.currentTask}` : progress,
    );
  }
  return parts;
}

function ActivityRow({
  item,
  showHost,
  showProject,
  hostLabel,
  onOpen,
  onAction,
  dense = false,
  separated = false,
}: {
  item: ActivityItem;
  showHost: boolean;
  /** False under a project header, which already names the project. */
  showProject: boolean;
  hostLabel: string | null;
  onOpen: (item: ActivityItem) => void;
  onAction: (item: ActivityItem, action: ActivityAgentAction) => void;
  dense?: boolean;
  separated?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setHovered(true), []);
  const handlePointerLeave = useCallback(() => setHovered(false), []);
  const handlePress = useCallback(() => onOpen(item), [item, onOpen]);
  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.row,
      dense && styles.rowDense,
      separated && styles.rowSeparated,
      (hovered || pressed) && styles.rowPressed,
    ],
    [dense, separated, hovered],
  );
  const title = activityRowTitle(item);
  const projectLabel = activityProjectLabel(item);
  const projectGlyph = (projectLabel || "?").trim().charAt(0).toUpperCase();
  const subtitleParts = buildActivityRowSubtitle(item, t);
  const showHostCell = showHost && Boolean(hostLabel);
  const actionKey = ACTION_LABEL_KEY[item.state];
  return (
    <View onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave}>
      <ActivityAgentContextMenu
        item={item}
        onAction={onAction}
        accessibilityRole="button"
        accessibilityLabel={`${item.projectName ? `${item.projectName}. ` : ""}${title}. ${t(STATE_LABEL_KEY[item.state])}`}
        testID="activity-row"
        onPress={handlePress}
        style={rowStyle}
      >
        <View style={styles.rowIcon}>
          <View style={styles.rowIconTile}>
            <ActivityStateIcon state={item.state} />
          </View>
        </View>
        <View style={styles.rowMain}>
          <Text style={styles.rowTitle} numberOfLines={2} testID="activity-row-title">
            {title}
          </Text>
          <View style={styles.rowContext}>
            {/* The state is words as well as an icon, so colour is never the only signal. */}
            <Text
              style={[styles.rowStatus, rowStatusStyle(item.state)]}
              testID="activity-row-status"
            >
              {t(STATE_LABEL_KEY[item.state])}
            </Text>
            {showHostCell ? (
              <View style={styles.rowCell}>
                <ThemedMonitor size={16} uniProps={mutedIconMapping} />
                <Text style={styles.rowCellText} numberOfLines={1}>
                  {hostLabel}
                </Text>
              </View>
            ) : null}
            {showProject ? (
              <View style={styles.rowCell}>
                <ProjectIconView
                  iconDataUri={null}
                  initial={projectGlyph}
                  projectViewKey={`${item.serverId}:${item.projectId || item.workspaceId}`}
                  size={18}
                  textStyle={styles.projectIconText}
                />
                <Text style={styles.rowCellText} numberOfLines={1}>
                  {projectLabel}
                </Text>
              </View>
            ) : null}
          </View>
          {subtitleParts.length > 0 ? (
            <Text style={styles.rowSecondary} numberOfLines={2}>
              {subtitleParts.join(" · ")}
            </Text>
          ) : null}
          {item.lastError ? <Text style={styles.rowError}>{item.lastError}</Text> : null}
        </View>
        {actionKey ? (
          <View style={styles.rowAction} testID="activity-row-action">
            <Text style={styles.rowActionText}>{t(actionKey)}</Text>
            <ThemedChevronRight size={14} uniProps={mutedIconMapping} />
          </View>
        ) : null}
      </ActivityAgentContextMenu>
      {item.state === "needs_input" && item.pendingPermissionCount > 0 ? (
        <PendingInputAnswerInPlace serverId={item.serverId} agentId={item.agentId} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollBody: { paddingVertical: theme.spacing[6], paddingHorizontal: theme.spacing[4] },
  content: {
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
    gap: theme.spacing[6],
  },
  // Upcoming sits beside the list only while both fit; a narrow desktop window wraps it below.
  contentWide: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start" },
  mainColumn: { flex: 1, minWidth: 0, gap: theme.spacing[6] },
  mainColumnWide: {
    flexGrow: 999,
    flexShrink: 1,
    flexBasis: ACTIVITY_LIST_MIN_WIDTH,
    minWidth: 0,
    gap: theme.spacing[6],
  },
  sideColumn: { width: "100%" },
  sideColumnWide: { flexGrow: 1, flexShrink: 0, flexBasis: UPCOMING_PANEL_WIDTH, width: "auto" },
  // The column would otherwise stretch the track far past its two tabs.
  panelSwitch: { alignSelf: "flex-start" },
  filterBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  filterControls: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    flexShrink: 1,
    gap: theme.spacing[2],
  },
  workspaceScopeLabel: { flexShrink: 1, maxWidth: "100%" },
  filterTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[1.5],
    minHeight: CONTROL_HEIGHTS.md,
    paddingVertical: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  filterTriggerHovered: { backgroundColor: theme.colors.surface2 },
  filterTriggerPressed: { backgroundColor: theme.colors.surface3 },
  filterTriggerText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  clearAction: {
    minHeight: CONTROL_HEIGHTS.md,
    justifyContent: "center",
    paddingVertical: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  clearActionHovered: { backgroundColor: theme.colors.surface2 },
  clearActionText: {
    color: theme.colors.accent,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  section: { gap: theme.spacing[3] },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  group: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  groupTitle: {
    flex: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: CONTROL_HEIGHTS.md,
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
  },
  rowDense: { paddingHorizontal: theme.spacing[2] },
  rowSeparated: {
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  rowPressed: { backgroundColor: theme.colors.interactionHighlight },
  rowCell: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexShrink: 1,
    maxWidth: ROW_CELL_MAX_WIDTH,
  },
  rowCellText: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.normal,
  },
  projectIconText: { fontSize: 10, fontWeight: theme.fontWeight.semibold },
  rowMain: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  rowContext: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  rowIcon: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    alignSelf: "flex-start",
  },
  rowIconTile: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
  rowStatus: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.medium },
  rowStatusNeedsInput: { color: theme.colors.statusWarning },
  rowStatusFailed: { color: theme.colors.statusDanger },
  rowStatusReady: { color: theme.colors.foregroundMuted },
  rowStatusRunning: { color: theme.colors.statusDotRunning },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  rowSecondary: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  emptyDense: {
    paddingVertical: theme.spacing[4],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    alignItems: "flex-start",
  },
  emptyDenseTitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  rowError: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  rowAction: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: theme.spacing[1],
    minHeight: CONTROL_HEIGHTS.sm,
  },
  rowActionText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  noticeCard: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  noticeText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  emptyCard: {
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[8],
    paddingHorizontal: theme.spacing[6],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  emptyBody: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
    maxWidth: 420,
  },
}));
