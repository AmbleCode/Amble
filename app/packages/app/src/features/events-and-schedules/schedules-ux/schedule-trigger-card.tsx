import { useCallback, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { Text, View } from "react-native";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import Pause from "lucide-react-native/icons/pause";
import Pencil from "lucide-react-native/icons/pencil";
import Play from "lucide-react-native/icons/play";
import Undo2 from "lucide-react-native/icons/undo-2";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import { Button } from "@/components/ui/button";
import { useScheduleMutations } from "@/hooks/use-schedule-mutations";
import { useSchedules, type AggregatedSchedule } from "@/hooks/use-schedules";
import { resolveSchedule, type ScheduleDerivedState } from "@/schedules/schedule-derivation";
import type { Theme } from "@/styles/theme";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  formatCadence,
  formatNextRun,
  resolveScheduleTitle,
  scheduleProductName,
} from "@/utils/schedule-format";
import {
  parseScheduleTrigger,
  resolveScheduleLookup,
  type ScheduleTrigger,
  type ScheduleTriggerKind,
} from "./trigger-card-model";

const ThemedCalendarClock = withUnistyles(CalendarClock);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const EMPTY_AGENTS = new Map<string, { title: string | null; provider: string | null }>();
const EMPTY_PROJECTS = new Map<string, string>();

interface ScheduleToolRowProps {
  serverId: string | null | undefined;
  toolName: string;
  status: string;
  detail?: ToolCallDetail;
  /** Read-only transcripts (shared or archived views) never offer schedule actions. */
  readOnly: boolean;
  children: ReactNode;
}

/**
 * Wraps a timeline tool call. Only a finished schedule tool call gets a card under it; every other
 * call renders exactly as before.
 */
export function ScheduleToolRow({
  serverId,
  toolName,
  status,
  detail,
  readOnly,
  children,
}: ScheduleToolRowProps): ReactNode {
  const trigger = useMemo(
    () => (readOnly || !serverId ? null : parseScheduleTrigger(toolName, status, detail)),
    [readOnly, serverId, toolName, status, detail],
  );
  if (!trigger || !serverId) return children;
  return (
    <>
      {children}
      <ScheduleTriggerCard serverId={serverId} trigger={trigger} />
    </>
  );
}

function stateLabel(t: (key: string) => string, state: ScheduleDerivedState): string {
  switch (state) {
    case "active":
      return t("Active");
    case "paused":
      return t("Paused");
    case "expired":
      return t("Expired");
    case "finished":
      return t("Finished");
    case "targetGone":
      return t("Target gone");
  }
}

function headline(t: (key: string) => string, kind: ScheduleTriggerKind, noun: string): string {
  switch (kind) {
    case "created":
      return `${t("Created")} ${noun}`;
    case "updated":
      return `${t("Updated")} ${noun}`;
    case "paused":
      return `${t("Paused")} ${noun}`;
    case "resumed":
      return `${t("Resumed")} ${noun}`;
  }
}

function formatAbsoluteNextRun(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Live card for a schedule an agent created or changed. What it shows and offers always comes from
 * the host's current schedule list, never from the tool call's old output, so a schedule that has
 * since been deleted is reported as gone and offers no actions.
 */
function ScheduleTriggerCard({
  serverId,
  trigger,
}: {
  serverId: string;
  trigger: ScheduleTrigger;
}): ReactElement {
  const { t } = useTranslation();
  const { loadState, hostWarnings } = useSchedules();
  const live = useMemo<AggregatedSchedule | null>(() => {
    if (loadState.status !== "loaded") return null;
    return (
      loadState.data.find(
        (schedule) => schedule.serverId === serverId && schedule.id === trigger.scheduleId,
      ) ?? null
    );
  }, [loadState, serverId, trigger.scheduleId]);
  const lookup = resolveScheduleLookup({
    loadStatus: loadState.status,
    hostFailed: hostWarnings.some(
      (warning) => warning.reason === "request-failed" && warning.serverId === serverId,
    ),
    found: live !== null,
  });

  const reportedName = trigger.reported ? resolveScheduleTitle(trigger.reported) : null;
  let body: ReactElement;
  if (lookup.status === "found" && live) {
    body = <LiveScheduleBody serverId={serverId} schedule={live} kind={trigger.kind} />;
  } else {
    let message: string;
    if (lookup.status === "checking") message = t("Checking this schedule");
    else if (lookup.status === "host-unavailable")
      message = t("Could not check this schedule right now");
    else message = t("This schedule no longer exists");
    body = (
      <View style={styles.stack}>
        {reportedName ? (
          <Text style={styles.title} numberOfLines={2}>
            {reportedName}
          </Text>
        ) : null}
        <Text style={styles.muted} testID="schedule-trigger-card-state">
          {message}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={styles.card}
      accessibilityRole="summary"
      accessibilityLabel={t("Schedule")}
      testID={`schedule-trigger-card-${trigger.scheduleId}`}
    >
      <View style={styles.leading}>
        <ThemedCalendarClock size={16} uniProps={mutedIconMapping} />
      </View>
      {body}
    </View>
  );
}

function LiveScheduleBody({
  serverId,
  schedule,
  kind,
}: {
  serverId: string;
  schedule: AggregatedSchedule;
  kind: ScheduleTriggerKind;
}): ReactElement {
  const { t } = useTranslation();
  const mutations = useScheduleMutations({ serverId });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"pause" | "resume" | "undo" | null>(null);
  const [failed, setFailed] = useState(false);

  const state = useMemo(
    () =>
      resolveSchedule({
        schedule,
        serverId,
        now: Date.now(),
        agentsByKey: EMPTY_AGENTS,
        projectNameByCwd: EMPTY_PROJECTS,
        agentDataLoaded: false,
        t,
      }).state,
    [schedule, serverId, t],
  );
  const noun = scheduleProductName(schedule).toLowerCase();
  const nextRun = state === "active" ? formatAbsoluteNextRun(schedule.nextRunAt) : null;
  const relative = state === "active" ? formatNextRun(schedule.nextRunAt) : "";
  const canToggle = state === "active" || state === "paused";
  const canUndo = kind === "created";

  const run = useCallback(
    async (action: "pause" | "resume" | "undo", task: () => Promise<void>) => {
      setBusy(action);
      setFailed(false);
      try {
        await task();
      } catch {
        setFailed(true);
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const openEdit = useCallback(() => setEditing(true), []);
  const closeEdit = useCallback(() => setEditing(false), []);
  const toggle = useCallback(() => {
    if (state === "paused") void run("resume", () => mutations.resumeSchedule(schedule.id));
    else void run("pause", () => mutations.pauseSchedule(schedule.id));
  }, [mutations, run, schedule.id, state]);
  const undo = useCallback(() => {
    void (async () => {
      const confirmed = await confirmDialog({
        title: `${t("Delete")} ${noun}`,
        message: `${t("Delete")} "${resolveScheduleTitle(schedule)}"? ${t("This cannot be undone")}`,
        confirmLabel: t("Delete"),
        destructive: true,
      });
      if (!confirmed) return;
      await run("undo", () => mutations.deleteSchedule(schedule.id));
    })();
  }, [mutations, noun, run, schedule, t]);

  const title = resolveScheduleTitle(schedule);
  return (
    <View style={styles.stack}>
      <Text style={styles.eyebrow}>{headline(t, kind, noun)}</Text>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.muted}>
        {[formatCadence(schedule.cadence), stateLabel(t, state)].join(" · ")}
      </Text>
      {nextRun ? (
        <Text style={styles.muted} testID="schedule-trigger-card-next">
          {`${t("Next run")} ${nextRun}${relative ? ` (${relative})` : ""}`}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          variant="outline"
          size="sm"
          leftIcon={Pencil}
          onPress={openEdit}
          disabled={busy !== null}
          accessibilityLabel={`${t("Edit")} ${title}`}
          testID="schedule-trigger-edit"
        >
          {t("Edit")}
        </Button>
        {canToggle ? (
          <Button
            variant="outline"
            size="sm"
            leftIcon={state === "paused" ? Play : Pause}
            onPress={toggle}
            disabled={busy !== null}
            accessibilityLabel={`${state === "paused" ? t("Resume") : t("Pause")} ${title}`}
            testID="schedule-trigger-toggle"
          >
            {state === "paused" ? t("Resume") : t("Pause")}
          </Button>
        ) : null}
        {canUndo ? (
          <Button
            variant="outline"
            size="sm"
            leftIcon={Undo2}
            onPress={undo}
            disabled={busy !== null}
            accessibilityLabel={`${t("Undo")}: ${t("delete")} ${title}`}
            testID="schedule-trigger-undo"
          >
            {t("Undo")}
          </Button>
        ) : null}
      </View>
      {failed ? (
        <Text style={styles.error} accessibilityRole="alert" testID="schedule-trigger-error">
          {t("That did not work, try again")}
        </Text>
      ) : null}
      <ScheduleFormSheet
        serverId={serverId}
        visible={editing}
        onClose={closeEdit}
        mode="edit"
        schedule={schedule}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    marginTop: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  leading: { paddingTop: theme.spacing[1] },
  stack: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  eyebrow: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
  },
}));
