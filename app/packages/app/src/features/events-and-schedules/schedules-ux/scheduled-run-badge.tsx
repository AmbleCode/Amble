import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useSchedules } from "@/hooks/use-schedules";
import { useSessionStore } from "@/stores/session-store";
import type { Theme } from "@/styles/theme";
import { resolveScheduleTitle } from "@/utils/schedule-format";
import { resolveScheduledTurn, scheduleIdFromLabels } from "./scheduled-turn-model";

const ThemedCalendarClock = withUnistyles(CalendarClock);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

interface ScheduledTurnMarkProps {
  serverId: string;
  agentId: string;
  text: string;
  /** True for the first user message in the loaded transcript. */
  isFirstUserMessage: boolean;
  /** True while older history is still unloaded. */
  hasOlderHistory: boolean;
  children: ReactNode;
}

/**
 * Draws a "Scheduled run" header above the user turn a schedule started. Ordinary conversations
 * never read the schedule list: the check is the agent's own label first.
 */
export function ScheduledTurnMark(props: ScheduledTurnMarkProps): ReactNode {
  const labels = useSessionStore(
    (state) => state.sessions[props.serverId]?.agents?.get(props.agentId)?.labels,
  );
  if (!scheduleIdFromLabels(labels)) return props.children;
  return <MarkedTurn {...props} labels={labels} />;
}

function MarkedTurn({
  serverId,
  text,
  isFirstUserMessage,
  hasOlderHistory,
  labels,
  children,
}: ScheduledTurnMarkProps & { labels: Record<string, string> | undefined }): ReactNode {
  const { loadState } = useSchedules();
  const scheduleId = scheduleIdFromLabels(labels);
  const schedule = useMemo(() => {
    if (loadState.status !== "loaded" || !scheduleId) return null;
    return (
      loadState.data.find((entry) => entry.serverId === serverId && entry.id === scheduleId) ?? null
    );
  }, [loadState, scheduleId, serverId]);
  const marked = resolveScheduledTurn({
    labels,
    isFirstUserMessage,
    hasOlderHistory,
    text,
    schedulePrompt: schedule?.prompt ?? null,
  });
  if (!marked) return children;

  return (
    <>
      <ScheduledRunHeader
        serverId={serverId}
        scheduleId={marked.scheduleId}
        scheduleName={schedule ? resolveScheduleTitle(schedule) : null}
        listLoaded={loadState.status === "loaded"}
      />
      {children}
    </>
  );
}

function ScheduledRunHeader({
  serverId,
  scheduleId,
  scheduleName,
  listLoaded,
}: {
  serverId: string;
  scheduleId: string;
  scheduleName: string | null;
  listLoaded: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.header} testID="scheduled-run-header">
      <ThemedCalendarClock size={14} uniProps={mutedIconMapping} />
      <Text style={styles.label}>{t("Scheduled run")}</Text>
      <ScheduleReference
        serverId={serverId}
        scheduleId={scheduleId}
        scheduleName={scheduleName}
        listLoaded={listLoaded}
      />
    </View>
  );
}

/** A link to the schedule while it exists; a plain statement once it is gone; nothing while unknown. */
function ScheduleReference({
  serverId,
  scheduleId,
  scheduleName,
  listLoaded,
}: {
  serverId: string;
  scheduleId: string;
  scheduleName: string | null;
  listLoaded: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const open = useCallback(() => {
    router.push({ pathname: "/schedules", params: { serverId, scheduleId } });
  }, [serverId, scheduleId]);

  if (scheduleName) {
    return (
      <PressHighlight
        onPress={open}
        accessibilityRole="link"
        accessibilityLabel={`${t("Scheduled run")}: ${scheduleName}, ${t("open schedule")}`}
        style={styles.link}
        highlightStyle={styles.linkPressed}
        testID="scheduled-run-link"
      >
        <Text style={styles.linkText} numberOfLines={1}>
          {scheduleName}
        </Text>
      </PressHighlight>
    );
  }
  if (listLoaded) return <Text style={styles.label}>{`· ${t("schedule no longer exists")}`}</Text>;
  return null;
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[1],
  },
  label: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  link: {
    minHeight: 24,
    justifyContent: "center",
    flexShrink: 1,
    borderRadius: theme.borderRadius.md,
  },
  linkPressed: { backgroundColor: theme.colors.surface2 },
  linkText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    textDecorationLine: "underline",
  },
}));
