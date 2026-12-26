import { useCallback, useMemo, type ReactElement } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { useRouter } from "expo-router";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import MoreVertical from "lucide-react-native/icons/ellipsis-vertical";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAggregatedAgents } from "@/hooks/use-aggregated-agents";
import { useProjects } from "@/hooks/use-projects";
import { useSchedules } from "@/hooks/use-schedules";
import { useHosts } from "@/runtime/host-runtime";
import { resolveSchedule, type ScheduleTargetAgent } from "@/schedules/schedule-derivation";
import {
  buildProjectNameByCwd,
  buildScheduleProjectTargets,
} from "@/schedules/schedule-project-targets";
import { buildSchedulesRoute } from "@/utils/host-routes";
import { formatCadence, formatNextRun, resolveScheduleTitle } from "@/utils/schedule-format";
import type { Theme } from "@/styles/theme";

const ThemedCalendar = withUnistyles(CalendarClock);
const ThemedMoreVertical = withUnistyles(MoreVertical);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const UPCOMING_LIMIT = 3;

interface UpcomingSchedule {
  key: string;
  title: string;
  target: string;
  computer: string | null;
  nextRun: string;
  timezone: string | null;
  cadence: string;
}

/**
 * The Activity overview's Upcoming card: the next few active schedules, beside the activity list on
 * desktop and stacked beneath it on compact screens.
 *
 * It reuses the existing schedule query, and "Manage schedules" routes to the existing Schedules
 * screen, which owns creation. Loading and error states are shown as themselves rather than as an
 * empty list.
 *
 * `serverId` scopes the card to the computer the Activity filter selected, so the side panel
 * answers the same question as the list beside it. A project filter does not narrow this card:
 * a schedule stores a working directory, and the Activity project filter is keyed by project id,
 * so the two are not the same identity.
 */
export function ActivityUpcoming({ serverId = null }: { serverId?: string | null }): ReactElement {
  const { t } = useTranslation();
  const router = useRouter();
  const { loadState, isError } = useSchedules();
  const { agents } = useAggregatedAgents({ includeArchived: true });
  const { projects } = useProjects();
  const hosts = useHosts();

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

  const hostLabelById = useMemo(
    () => new Map(hosts.map((host) => [host.serverId, host.label] as const)),
    [hosts],
  );

  const upcoming = useMemo<UpcomingSchedule[]>(() => {
    if (loadState.status !== "loaded") {
      return [];
    }
    const now = Date.now();
    return loadState.data
      .filter((schedule) => schedule.status === "active" && schedule.nextRunAt)
      .filter((schedule) => serverId === null || schedule.serverId === serverId)
      .map((schedule) => {
        const resolved = resolveSchedule({
          schedule,
          serverId: schedule.serverId,
          now,
          agentsByKey,
          projectNameByCwd,
          agentDataLoaded: true,
          t,
        });
        return {
          schedule,
          resolved,
          nextRunAt: schedule.nextRunAt ? Date.parse(schedule.nextRunAt) : Number.POSITIVE_INFINITY,
        };
      })
      .filter((entry) => entry.resolved.bucket === "runnable")
      .sort((left, right) => left.nextRunAt - right.nextRunAt)
      .slice(0, UPCOMING_LIMIT)
      .map(({ schedule, resolved }) => ({
        key: `${schedule.serverId}:${schedule.id}`,
        title: resolveScheduleTitle(schedule),
        target: resolved.target.label,
        computer:
          hosts.length > 1
            ? (hostLabelById.get(schedule.serverId) ?? schedule.serverName ?? null)
            : null,
        nextRun: formatNextRun(schedule.nextRunAt),
        timezone: schedule.cadence.type === "cron" ? (schedule.cadence.timezone ?? null) : null,
        cadence: formatCadence(schedule.cadence),
      }));
  }, [agentsByKey, hostLabelById, hosts.length, loadState, projectNameByCwd, serverId, t]);

  const openManage = useCallback(() => router.push(buildSchedulesRoute()), [router]);

  const headerMenuStyle = useCallback(
    ({ pressed, hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.headerMenu,
      (Boolean(hovered) || pressed) && styles.headerMenuHovered,
    ],
    [],
  );

  let body: ReactElement;
  if (loadState.status !== "loaded") {
    body = (
      <Text style={styles.stateText} testID="activity-upcoming-loading">
        {isError ? t("activity.offline") : t("activity.loading")}
      </Text>
    );
  } else if (upcoming.length === 0) {
    body = (
      <Text style={styles.stateText} testID="activity-upcoming-empty">
        {t("activity.upcoming.empty")}
      </Text>
    );
  } else {
    body = (
      <>
        {upcoming.map((entry) => (
          <View key={entry.key} style={styles.row} testID="activity-upcoming-row">
            <ThemedCalendar size={16} uniProps={mutedIconMapping} />
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {entry.title}
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {[entry.target, entry.cadence].filter(Boolean).join(" · ")}
              </Text>
              {entry.computer || entry.nextRun ? (
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {[entry.computer, entry.nextRun, entry.timezone].filter(Boolean).join(" · ")}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </>
    );
  }

  return (
    <View style={styles.container} testID="activity-upcoming">
      <View style={styles.header}>
        <Text style={styles.heading}>{t("activity.upcoming.title")}</Text>
        <DropdownMenu>
          <DropdownMenuTrigger
            testID="activity-upcoming-menu"
            accessibilityRole="button"
            accessibilityLabel={t("sidebar.sections.schedules")}
            style={headerMenuStyle}
          >
            <ThemedMoreVertical size={16} uniProps={mutedIconMapping} />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="bottom" align="end" width={220}>
            <DropdownMenuItem testID="activity-upcoming-scheduled-tasks" onSelect={openManage}>
              {t("sidebar.sections.schedules")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </View>

      {body}

      <View style={styles.divider} />

      <View style={styles.actions}>
        <Button
          variant="ghost"
          size="sm"
          testID="activity-upcoming-manage"
          leftIcon={CalendarClock}
          onPress={openManage}
          style={styles.manageButton}
        >
          {t("activity.upcoming.manage")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  headerMenu: {
    alignItems: "center",
    justifyContent: "center",
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.md,
  },
  headerMenuHovered: { backgroundColor: theme.colors.surface2 },
  stateText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  rowBody: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  rowMeta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  divider: { height: theme.borderWidth[1], backgroundColor: theme.colors.border },
  actions: { gap: theme.spacing[1] },
  manageButton: { alignSelf: "flex-start" },
}));
