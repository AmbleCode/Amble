import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/shallow";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { settingsStyles } from "@/styles/settings";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import { DotMascot } from "../mascot";
import type { Dot, DotsData } from "../model";
import { botAgentLinks, cadenceLabel, schedulesByBot, timeLabel } from "./activity-model";

/** Reads one computer's schedules; null when it is offline or cannot answer. */
export type BotsScheduleLoader = (serverId: string) => Promise<ScheduleSummary[] | null>;

type LoadState = "idle" | "loading" | "ready" | "partial" | "unavailable";
type StoredSchedule = ScheduleSummary & { serverId: string };

/** Which bots are running now and when each last was, read from the live session. */
function useBotRunStates(data: DotsData) {
  const links = useMemo(() => botAgentLinks(data), [data]);
  // Strings keep the selector's shallow comparison stable; fresh objects would re-render forever.
  const encoded = useSessionStore(
    useShallow((state) =>
      links.map((link) => {
        const session = state.sessions[link.serverId];
        const agent = session?.agents.get(link.agentId);
        const last = agent?.lastActivityAt ? new Date(agent.lastActivityAt).getTime() : null;
        const running = !!session && selectAgentTurnPresentation(session, link.agentId).isActive;
        return `${link.dotId}|${running ? 1 : 0}|${last !== null && Number.isFinite(last) ? last : ""}`;
      }),
    ),
  );
  return useMemo(
    () =>
      new Map(
        encoded.map((entry) => {
          const [dotId, running, last] = entry.split("|");
          return [dotId, { running: running === "1", lastActiveAt: last ? Number(last) : null }];
        }),
      ),
    [encoded],
  );
}

/** Every schedule on the computers the bots have chatted on; an offline computer is reported. */
function useBotSchedules(
  data: DotsData,
  active: boolean,
  loadSchedules: BotsScheduleLoader | undefined,
) {
  const serverIds = useMemo(
    () => [...new Set(botAgentLinks(data).map((link) => link.serverId))].sort(),
    [data],
  );
  const serverKey = serverIds.join("|");
  const [schedules, setSchedules] = useState<StoredSchedule[]>([]);
  const [state, setState] = useState<LoadState>("idle");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!active || !serverKey) return undefined;
    if (!loadSchedules) {
      setState("unavailable");
      return undefined;
    }
    let current = true;
    setState("loading");
    void Promise.all(
      serverKey.split("|").map(async (serverId) => {
        try {
          const loaded = await loadSchedules(serverId);
          if (!loaded) return null;
          const stamped: StoredSchedule[] = [];
          for (const schedule of loaded) stamped.push(Object.assign({ serverId }, schedule));
          return stamped;
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (!current) return undefined;
      const loaded = results.filter((entry) => entry !== null);
      setSchedules(loaded.flat());
      if (loaded.length === results.length) setState("ready");
      else setState(loaded.length ? "partial" : "unavailable");
      return undefined;
    });
    return () => {
      current = false;
    };
  }, [active, serverKey, attempt, loadSchedules]);
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);
  return { schedules, state: serverKey ? state : ("ready" as LoadState), refresh };
}

function ScheduleLine({ schedule }: { schedule: ScheduleSummary }) {
  const { t } = useTranslation();
  const next = timeLabel(schedule.nextRunAt);
  const last = timeLabel(schedule.lastRunAt);
  const title = schedule.name?.trim() || schedule.prompt.trim().slice(0, 80);
  const active = schedule.status === "active";
  return (
    <View
      style={[settingsStyles.row, settingsStyles.rowBorder, styles.scheduleRow]}
      testID={`bot-activity-schedule-${schedule.id}`}
    >
      <View style={styles.scheduleIcon}>
        <CalendarClock size={16} color={styles.iconColor.color} />
      </View>
      <View style={styles.text}>
        <Text style={settingsStyles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={settingsStyles.rowHint} numberOfLines={2}>
          {[
            cadenceLabel(schedule.cadence),
            last ? t("Last ran {{time}}", { time: last }) : t("Has not run yet"),
            active && next ? t("Next {{time}}", { time: next }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
      <View style={styles.status}>
        <View style={[styles.dot, active ? styles.dotActive : styles.dotMuted]} />
        <Text style={styles.statusLabel}>{active ? t("Active") : t("Paused")}</Text>
      </View>
    </View>
  );
}

function BotActivityRow({
  dot,
  running,
  lastActiveAt,
  schedules,
  openBot,
  openRoutines,
}: {
  dot: Dot;
  running: boolean;
  lastActiveAt: number | null;
  schedules: readonly (ScheduleSummary & { serverId: string })[];
  openBot(dotId: string): void;
  openRoutines?(dotId: string): void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => openBot(dot.id), [openBot, dot.id]);
  const openDotRoutines = useCallback(() => openRoutines?.(dot.id), [openRoutines, dot.id]);
  const name = dot.name.trim() || t("Unnamed bot");
  const last = timeLabel(lastActiveAt);
  let lastText = t("Not run yet");
  if (running) lastText = t("Running now");
  else if (last) lastText = t("Last active {{time}}", { time: last });
  return (
    <View style={settingsStyles.card} testID={`bot-activity-bot-${dot.id}`}>
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={t("Open bot {{name}}", { name })}
        onPress={open}
        style={[settingsStyles.row, styles.botRow]}
      >
        <DotMascot identity={dot.id} small />
        <View style={styles.text}>
          <Text style={settingsStyles.rowTitle} numberOfLines={1}>
            {name}
          </Text>
          <Text style={running ? styles.running : settingsStyles.rowHint} numberOfLines={1}>
            {lastText}
          </Text>
        </View>
        {/* Only work in progress is flagged; a column of "Idle" says nothing. */}
        {running ? (
          <View style={styles.status}>
            <View style={[styles.dot, styles.dotActive]} />
            <Text style={styles.statusLabel}>{t("Running")}</Text>
          </View>
        ) : null}
      </PressHighlight>
      {schedules.map((schedule) => (
        <ScheduleLine key={`${schedule.serverId}:${schedule.id}`} schedule={schedule} />
      ))}
      {openRoutines && schedules.length ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <Button
            size="sm"
            variant="ghost"
            onPress={openDotRoutines}
            testID={`bot-activity-routines-${dot.id}`}
          >
            {t("Manage in Routines")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Scheduled & activity for every bot: who is running now, when each last ran, and each bot's
 * schedules, read only; they are changed in that Bot's Routines. `onlyDotId` scopes the page to one Bot.
 */
export function BotsActivityPage({
  data,
  active,
  openBot,
  openRoutines,
  loadSchedules,
  onlyDotId,
}: {
  data: DotsData;
  active: boolean;
  openBot(dotId: string): void;
  /** Routines is where schedules are changed; this page only shows them. */
  openRoutines?(dotId: string): void;
  loadSchedules?: BotsScheduleLoader;
  onlyDotId?: string | null;
}) {
  const { t } = useTranslation();
  const runStates = useBotRunStates(data);
  const { schedules, state, refresh } = useBotSchedules(data, active, loadSchedules);
  const byBot = useMemo(() => schedulesByBot(data, schedules), [data, schedules]);
  const rows = useMemo(
    () =>
      data.dots
        .filter((dot) => !onlyDotId || dot.id === onlyDotId)
        .map((dot) => ({
          dot,
          running: runStates.get(dot.id)?.running ?? false,
          lastActiveAt: runStates.get(dot.id)?.lastActiveAt ?? null,
          schedules: byBot.get(dot.id) ?? [],
        }))
        .sort(
          (a, b) =>
            Number(b.running) - Number(a.running) || (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0),
        ),
    [data.dots, runStates, byBot, onlyDotId],
  );
  const runningCount = rows.filter((row) => row.running).length;
  return (
    <View style={styles.page} testID="bot-activity-page">
      <View style={styles.summaryRow}>
        <Text style={styles.summary} accessibilityLiveRegion="polite">
          {t("{{count}} running now", { count: runningCount })}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={RefreshCw}
          accessibilityLabel={t("Refresh schedules")}
          onPress={refresh}
          disabled={state === "loading"}
        />
      </View>
      {state === "partial" && (
        <Text style={styles.muted}>
          {t("Some computers are offline, so their schedules are not shown.")}
        </Text>
      )}
      {state === "unavailable" && (
        <Text style={styles.muted}>
          {t("Schedules are unavailable until a computer is connected.")}
        </Text>
      )}
      {rows.length ? (
        rows.map((row) => (
          <BotActivityRow key={row.dot.id} {...row} openBot={openBot} openRoutines={openRoutines} />
        ))
      ) : (
        <Text style={styles.muted}>{t("No bots yet.")}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: { gap: theme.spacing[3] },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginLeft: theme.spacing[1],
  },
  summary: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  botRow: { gap: theme.spacing[3] },
  scheduleRow: { gap: theme.spacing[3], alignItems: "flex-start" },
  scheduleIcon: { width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  iconColor: { color: theme.colors.foregroundMuted },
  text: { flex: 1, minWidth: 0 },
  status: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  dot: { width: 8, height: 8, borderRadius: theme.borderRadius.full },
  dotActive: { backgroundColor: theme.colors.statusDotSuccess },
  dotMuted: { backgroundColor: theme.colors.foregroundMuted },
  statusLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  running: {
    color: theme.colors.statusSuccess,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
