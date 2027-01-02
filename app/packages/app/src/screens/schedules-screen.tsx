// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import { ScrollView, Text, View } from "react-native";
import { useIsFocused } from "expo-router/react-navigation";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import Plus from "lucide-react-native/icons/plus";
import Search from "lucide-react-native/icons/search";
import { StyleSheet } from "react-native-unistyles";
import { MenuHeader } from "@/components/headers/menu-header";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ExternalLink } from "@/components/ui/external-link";
import { HostFilter } from "@/components/hosts/host-filter";
import { ALL_HOSTS_OPTION_ID } from "@/components/hosts/host-picker";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import { ScheduleTemplates } from "@/components/schedules/schedule-templates";
import { SchedulesTable, type ScheduleRowView } from "@/components/schedules/schedules-table";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FormTextInput } from "@/components/ui/form-field";
import {
  useBotsScheduleAgentKeys,
  withoutBotsSchedules,
} from "@/features/agent-session/bots/schedule-agents/index";
import { useAggregatedAgents } from "@/hooks/use-aggregated-agents";
import { useProjects } from "@/hooks/use-projects";
import {
  useSchedules,
  type AggregateLoadState,
  type AggregatedSchedule,
  type ScheduleHostWarning,
} from "@/hooks/use-schedules";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import {
  resolveSchedule,
  type ScheduleBucket,
  type ScheduleTargetAgent,
} from "@/schedules/schedule-derivation";
import { resolveSchedulesScreenBodyState, withoutWaiting } from "./schedules-screen-state";
import {
  buildProjectNameByCwd,
  buildScheduleProjectTargets,
} from "@/schedules/schedule-project-targets";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { InitialScheduleDraft } from "@/schedules/schedule-form-model";
import { buildScheduleTemplateDraft, type ScheduleTemplate } from "@/schedules/schedule-templates";
import {
  ScheduleCalendar,
  useScheduleDeepLink,
} from "@/features/events-and-schedules/schedules-ux/index";
import { WhenChooserSheet } from "@/features/events-and-schedules/when-chooser/index";
import { useWaitingRows, WaitingSection } from "@/features/queueing/send-later";
import { whenChooserResources } from "@/i18n/resources/when-chooser";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { resolveScheduleTitle } from "@/utils/schedule-format";

type FormState =
  | { mode: "closed" }
  | { mode: "create"; draft?: InitialScheduleDraft }
  | { mode: "edit"; serverId: string; schedule: ScheduleSummary };

type ScheduleViewMode = "table" | "calendar";

const VIEW_MODE_OPTIONS: { value: ScheduleViewMode; label: string; testID: string }[] = [
  { value: "table", label: "Table", testID: "schedules-view-table" },
  { value: "calendar", label: "Calendar", testID: "schedules-view-calendar" },
];
const EMPTY_SCHEDULES: AggregatedSchedule[] = [];
/** The list is a snapshot; a due run disappears without an action of ours. */
const REFRESH_MS = 15_000;

export function SchedulesScreen(): ReactElement {
  const isFocused = useIsFocused();

  if (!isFocused) {
    return <View style={styles.container} />;
  }

  return <SchedulesScreenContent />;
}

function SchedulesScreenContent(): ReactElement {
  const { t } = useTranslation();
  const { loadState, hostWarnings, isError, refetch } = useSchedules();
  const botsAgentKeys = useBotsScheduleAgentKeys();
  const loadedSchedules = loadState.status === "loaded" ? loadState.data : EMPTY_SCHEDULES;
  // Bots keep their schedules in the Bots tab.
  const schedules = useMemo(
    () => withoutBotsSchedules(loadedSchedules, botsAgentKeys),
    [loadedSchedules, botsAgentKeys],
  );
  // Every one-time message waiting on a chat, a Bot's included.
  const waiting = useWaitingRows(loadedSchedules);
  useEffect(() => {
    if (loadState.status !== "loaded") return undefined;
    const timer = setInterval(refetch, REFRESH_MS);
    return () => clearInterval(timer);
  }, [loadState.status, refetch]);
  const { agents } = useAggregatedAgents({ includeArchived: true });
  const { projects } = useProjects();
  const hosts = useHosts();
  const runtime = getHostRuntimeStore();
  const runtimeVersion = useSyncExternalStore(
    (onStoreChange) => runtime.subscribeAll(onStoreChange),
    () => runtime.getVersion(),
    () => runtime.getVersion(),
  );

  // Per-host agent-directory readiness from the runtime, not the aggregate agent
  // flag: the aggregate `isInitialLoad` flips false as soon as *any* host has
  // agents, so a still-loading host would falsely mark its agent-target
  // schedules "gone". `hasEverLoadedAgentDirectory` is true only once that
  // host's directory has loaded at least once.
  const agentDirReadyHosts = useMemo(() => {
    void runtimeVersion;
    const ready = new Set<string>();
    for (const host of hosts) {
      if (runtime.getSnapshot(host.serverId)?.hasEverLoadedAgentDirectory) {
        ready.add(host.serverId);
      }
    }
    return ready;
  }, [hosts, runtime, runtimeVersion]);

  const [form, setForm] = useState<FormState>({ mode: "closed" });
  const [whenChooserOpen, setWhenChooserOpen] = useState(false);
  const [selectedHost, setSelectedHost] = useState(ALL_HOSTS_OPTION_ID);
  const [statusFilter, setStatusFilter] = useState<ScheduleBucket>("runnable");

  useEffect(() => {
    if (
      selectedHost !== ALL_HOSTS_OPTION_ID &&
      !hosts.some((host) => host.serverId === selectedHost)
    ) {
      setSelectedHost(ALL_HOSTS_OPTION_ID);
    }
  }, [hosts, selectedHost]);

  const openCreate = useCallback(() => setForm({ mode: "create" }), []);
  const openWhenChooser = useCallback(() => setWhenChooserOpen(true), []);
  const closeWhenChooser = useCallback(() => setWhenChooserOpen(false), []);
  const openTemplate = useCallback((template: ScheduleTemplate) => {
    setForm({ mode: "create", draft: buildScheduleTemplateDraft(template, getDeviceTimeZone()) });
  }, []);
  const openEdit = useCallback((schedule: AggregatedSchedule) => {
    setForm({ mode: "edit", serverId: schedule.serverId, schedule });
  }, []);
  const closeForm = useCallback(() => setForm({ mode: "closed" }), []);
  useScheduleDeepLink({ schedules, loaded: loadState.status === "loaded", onOpen: openEdit });
  const agentsByKey = useMemo(() => {
    const map = new Map<string, ScheduleTargetAgent>();
    for (const agent of agents) {
      map.set(`${agent.serverId}:${agent.id}`, { title: agent.title, provider: agent.provider });
    }
    return map;
  }, [agents]);

  const projectNameByCwd = useMemo(
    () => buildProjectNameByCwd(buildScheduleProjectTargets(projects)),
    [projects],
  );

  // Resolve every schedule's derived state and target line once, then partition
  // by the host and status filters. Sorted newest-first for a stable order
  // across hosts.
  const resolvedRows = useMemo(() => {
    const now = Date.now();
    return schedules.map((schedule) => ({
      schedule,
      resolved: resolveSchedule({
        schedule,
        serverId: schedule.serverId,
        now,
        agentsByKey,
        projectNameByCwd,
        agentDataLoaded: agentDirReadyHosts.has(schedule.serverId),
        t,
      }),
    }));
  }, [schedules, agentsByKey, projectNameByCwd, agentDirReadyHosts, t]);

  const visibleRows = useMemo<ScheduleRowView[]>(() => {
    const singleHost = hosts.length <= 1;
    return resolvedRows
      .filter(
        ({ schedule, resolved }) =>
          (selectedHost === ALL_HOSTS_OPTION_ID || schedule.serverId === selectedHost) &&
          resolved.bucket === statusFilter,
      )
      .sort((a, b) => Date.parse(b.schedule.createdAt) - Date.parse(a.schedule.createdAt))
      .map(({ schedule, resolved }) => ({
        schedule,
        targetLabel: resolved.target.label,
        provider: resolved.target.provider,
        state: resolved.state,
        serverName: schedule.serverName,
        singleHost,
      }));
  }, [resolvedRows, selectedHost, statusFilter, hosts.length]);

  const showLoadError = isError && loadState.status !== "loaded";
  const showHostFilter = hosts.length > 1;
  const hostWaiting = useMemo(
    () =>
      waiting.filter(
        (row) => selectedHost === ALL_HOSTS_OPTION_ID || row.schedule.serverId === selectedHost,
      ),
    [waiting, selectedHost],
  );
  // The table leaves out what the Waiting section lists. A not-sent message stays under Ended,
  // where it can be deleted.
  const waitingKeys = useMemo(
    () => new Set(waiting.filter((row) => row.kind === "waiting").map((row) => row.key)),
    [waiting],
  );

  const newSchedule = useMemo(
    () => (
      <Button
        variant="outline"
        size="sm"
        leftIcon={Plus}
        onPress={openCreate}
        testID="schedules-new"
      >
        {t("schedules.new")}
      </Button>
    ),
    [openCreate, t],
  );

  return (
    <View style={styles.container}>
      <MenuHeader title={t("schedules.title")} rightContent={newSchedule} />
      <SchedulesScreenBody
        rows={visibleRows}
        waiting={hostWaiting}
        waitingKeys={waitingKeys}
        loadState={loadState}
        hostWarnings={hostWarnings}
        showLoadError={showLoadError}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        showHostFilter={showHostFilter}
        hosts={hosts}
        selectedHost={selectedHost}
        onSelectHost={setSelectedHost}
        onRetry={refetch}
        onCreate={openCreate}
        onOpenWhenChooser={openWhenChooser}
        onTemplate={openTemplate}
        onEdit={openEdit}
      />
      <WhenChooserSheet
        visible={whenChooserOpen}
        onClose={closeWhenChooser}
        onChooseTimer={openCreate}
        selectedHostId={selectedHost === ALL_HOSTS_OPTION_ID ? null : selectedHost}
      />
      <ScheduleFormSheet
        serverId={form.mode === "edit" ? form.serverId : undefined}
        visible={form.mode === "create" || form.mode === "edit"}
        onClose={closeForm}
        mode={form.mode === "edit" ? "edit" : "create"}
        schedule={form.mode === "edit" ? form.schedule : undefined}
        initialDraft={form.mode === "create" ? form.draft : undefined}
      />
    </View>
  );
}

function SchedulesScreenBody({
  rows,
  waiting,
  waitingKeys,
  loadState,
  hostWarnings,
  showLoadError,
  statusFilter,
  onStatusFilterChange,
  showHostFilter,
  hosts,
  selectedHost,
  onSelectHost,
  onRetry,
  onCreate,
  onOpenWhenChooser,
  onTemplate,
  onEdit,
}: {
  rows: ScheduleRowView[];
  waiting: ReturnType<typeof useWaitingRows>;
  waitingKeys: ReadonlySet<string>;
  loadState: AggregateLoadState<AggregatedSchedule>;
  hostWarnings: ScheduleHostWarning[];
  showLoadError: boolean;
  statusFilter: ScheduleBucket;
  onStatusFilterChange: (value: ScheduleBucket) => void;
  showHostFilter: boolean;
  hosts: ReturnType<typeof useHosts>;
  selectedHost: string;
  onSelectHost: (serverId: string) => void;
  onRetry: () => void;
  onCreate: () => void;
  onOpenWhenChooser: () => void;
  onTemplate: (template: ScheduleTemplate) => void;
  onEdit: (schedule: AggregatedSchedule) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const statusOptions = useMemo<{ value: ScheduleBucket; label: string; testID: string }[]>(
    () => [
      { value: "runnable", label: t("schedules.active"), testID: "schedules-filter-active" },
      { value: "ended", label: t("schedules.ended"), testID: "schedules-filter-ended" },
    ],
    [t],
  );
  const bodyState = resolveSchedulesScreenBodyState({
    loadState: withoutWaiting(loadState, waitingKeys),
    showLoadError,
  });
  const [viewMode, setViewMode] = useState<ScheduleViewMode>("table");
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const toggleSearch = useCallback(() => setSearchOpen((open) => !open), []);
  const searchAccessibility = useMemo(() => ({ expanded: searchOpen }), [searchOpen]);
  const query = searchOpen ? search.trim().toLocaleLowerCase() : "";
  const searchedRows = rows.filter(({ schedule, targetLabel, serverName }) =>
    [resolveScheduleTitle(schedule), schedule.prompt, targetLabel, serverName].some((value) =>
      value.toLocaleLowerCase().includes(query),
    ),
  );

  const waitingShown = waiting.filter(({ schedule, title, serverName }) =>
    [title, schedule.prompt, serverName].some((value) => value.toLocaleLowerCase().includes(query)),
  );
  const tableRows = searchedRows.filter(
    ({ schedule }) => !waitingKeys.has(`${schedule.serverId}:${schedule.id}`),
  );

  let content: ReactElement | null;
  if (bodyState.kind === "loading") {
    content = (
      <View style={styles.centered}>
        <LoadingSpinner size="large" color={styles.spinner.color} />
      </View>
    );
  } else if (bodyState.kind === "load-error") {
    content = (
      <View style={styles.centered}>
        <Text style={styles.message}>{t("schedules.loadFailed")}</Text>
        <Button variant="ghost" onPress={onRetry} testID="schedules-retry">
          {t("schedules.retry")}
        </Button>
      </View>
    );
  } else if (bodyState.kind === "empty") {
    content = (
      <View style={styles.centered}>
        <SchedulesEmptyState
          testID="schedules-empty"
          onCreate={onCreate}
          onOpenWhenChooser={onOpenWhenChooser}
          title={
            hostWarnings.length > 0 ? "No tasks available from connected computers" : undefined
          }
        />
      </View>
    );
  } else if (statusFilter === "runnable" && waitingShown.length > 0 && tableRows.length === 0) {
    // The Waiting section is the active list: no "nothing here" under it.
    content = null;
  } else {
    content = (
      <SchedulesFilteredList
        rows={viewMode === "calendar" ? searchedRows : tableRows}
        query={query}
        statusFilter={statusFilter}
        viewMode={viewMode}
        onCreate={onCreate}
        onOpenWhenChooser={onOpenWhenChooser}
        onEdit={onEdit}
      />
    );
  }

  return (
    <View style={[styles.body, isCompact && styles.bodyCompact]}>
      <View style={styles.filterRow}>
        {showHostFilter ? (
          <HostFilter
            hosts={hosts}
            selectedHost={selectedHost}
            onSelectHost={onSelectHost}
            triggerTestID="schedules-host-filter-trigger"
          />
        ) : null}
        <SegmentedControl
          value={viewMode}
          onValueChange={setViewMode}
          options={VIEW_MODE_OPTIONS}
          testID="schedules-view-mode"
        />
        <SegmentedControl
          value={statusFilter}
          onValueChange={onStatusFilterChange}
          options={statusOptions}
          testID="schedules-status-filter"
        />
        <Button
          variant="ghost"
          size="sm"
          leftIcon={Search}
          accessibilityLabel={searchOpen ? "Hide task search" : "Search tasks"}
          accessibilityState={searchAccessibility}
          onPress={toggleSearch}
          testID="schedules-search-toggle"
        />
        <Button
          variant="ghost"
          size="sm"
          onPress={onOpenWhenChooser}
          testID="schedules-when-chooser"
        >
          {t("whenChooser.button", { defaultValue: whenChooserResources.en.button })}
        </Button>
      </View>
      {searchOpen ? (
        <FormTextInput
          initialValue={search}
          onChangeText={setSearch}
          size={isCompact ? "md" : "sm"}
          placeholder="Search tasks, projects, or computers"
          accessibilityLabel="Search scheduled tasks"
          testID="schedules-search"
          autoFocus
        />
      ) : null}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        testID="schedules-list"
      >
        {hostWarnings.length > 0 ? <ScheduleHostWarningsBanner warnings={hostWarnings} /> : null}
        <WaitingSection rows={waitingShown} onEdit={onEdit} />
        {content}
        {bodyState.kind === "empty" ? (
          <View style={styles.suggestions}>
            <ScheduleTemplates onSelect={onTemplate} />
          </View>
        ) : null}
        <View style={styles.help}>
          <ExternalLink
            href="https://www.amblecode.com/docs/troubleshooting.html#schedules"
            label="Schedules help"
          />
        </View>
      </ScrollView>
    </View>
  );
}

function SchedulesFilteredList({
  rows,
  query,
  statusFilter,
  viewMode,
  onCreate,
  onOpenWhenChooser,
  onEdit,
}: {
  rows: ScheduleRowView[];
  query: string;
  statusFilter: ScheduleBucket;
  viewMode: ScheduleViewMode;
  onCreate: () => void;
  onOpenWhenChooser: () => void;
  onEdit: (schedule: AggregatedSchedule) => void;
}): ReactElement {
  if (rows.length > 0 && viewMode === "calendar") {
    return <ScheduleCalendar rows={rows} onEditSchedule={onEdit} />;
  }
  if (rows.length > 0) return <SchedulesTable rows={rows} onEditSchedule={onEdit} />;
  if (query) {
    return (
      <View style={styles.centered} testID="schedules-search-empty">
        <Text style={styles.message}>No matching tasks</Text>
      </View>
    );
  }
  if (statusFilter === "ended") return <SchedulesEndedEmptyState />;
  return (
    <View style={styles.filterEmpty}>
      <SchedulesEmptyState
        testID="schedules-empty"
        onCreate={onCreate}
        onOpenWhenChooser={onOpenWhenChooser}
        title="No active tasks in this view"
        description="Choose another filter or create a task"
      />
    </View>
  );
}

function SchedulesEmptyState({
  onCreate,
  onOpenWhenChooser,
  testID,
  title,
  description,
}: {
  onCreate: () => void;
  onOpenWhenChooser?: () => void;
  testID?: string;
  title?: string;
  description?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.emptyState} testID={testID}>
      <CalendarClock size={styles.emptyIcon.width} color={styles.emptyIcon.color} />
      <View style={styles.emptyTextStack}>
        <Text style={styles.emptyTitle}>{title ?? t("schedules.empty")}</Text>
        <Text style={styles.emptyDescription}>{description ?? t("schedules.emptyHint")}</Text>
      </View>
      <View style={styles.emptyActions}>
        <Button variant="outline" leftIcon={Plus} onPress={onCreate} testID="schedules-empty-new">
          {t("schedules.new")}
        </Button>
        {onOpenWhenChooser ? (
          <Button variant="ghost" onPress={onOpenWhenChooser} testID="schedules-empty-when-chooser">
            {t("whenChooser.button", { defaultValue: whenChooserResources.en.button })}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function SchedulesEndedEmptyState(): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.filterEmpty}>
      <View style={styles.endedEmptyState}>
        <CalendarClock size={styles.emptyIcon.width} color={styles.emptyIcon.color} />
        <Text style={styles.emptyTitle}>{t("schedules.noEnded")}</Text>
      </View>
    </View>
  );
}

function hostWarningText(warning: ScheduleHostWarning, t: TFunction): string {
  if (warning.reason === "stalled") {
    return t("botsProactivity.stalled", { time: new Date(warning.since ?? "").toLocaleString() });
  }
  return warning.reason === "connecting"
    ? t("schedules.connecting")
    : t("schedules.hostLoadFailed");
}

export function ScheduleHostWarningsBanner({
  warnings,
}: {
  warnings: ScheduleHostWarning[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.errorsBanner} testID="schedules-host-errors">
      {warnings.map((warning) => (
        <Text key={warning.serverId} style={styles.errorsBannerText}>
          {`${warning.serverName}: ${hostWarningText(warning, t)}`}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  body: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[6],
    paddingTop: theme.spacing[4],
    gap: theme.spacing[3],
  },
  bodyCompact: {
    paddingHorizontal: theme.spacing[3],
    paddingTop: 0,
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[6],
    paddingVertical: theme.spacing[8],
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[3],
    paddingTop: theme.spacing[3],
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  scrollContent: {
    gap: theme.spacing[3],
    paddingTop: theme.spacing[4],
    paddingBottom: theme.spacing[6],
  },
  errorsBanner: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    gap: theme.spacing[1],
  },
  errorsBannerText: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  filterEmpty: {
    flexGrow: 1,
    paddingVertical: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    alignItems: "center",
    gap: theme.spacing[4],
    maxWidth: 420,
    width: "100%",
  },
  emptyActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
  endedEmptyState: {
    alignItems: "center",
    gap: theme.spacing[3],
  },
  emptyTextStack: {
    alignItems: "center",
    gap: theme.spacing[2],
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
    textAlign: "center",
  },
  emptyDescription: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  // Static color holder read by the spinner; keeps the muted token without
  // useUnistyles (banned in new code).
  spinner: {
    color: theme.colors.foregroundMuted,
  },
  emptyIcon: {
    color: theme.colors.foregroundMuted,
    width: theme.iconSize.lg,
  },
  suggestions: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  help: { alignItems: "flex-start", paddingVertical: theme.spacing[4] },
}));
