import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ScheduleRun, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { Button } from "@/components/ui/button";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";
import { prepareBotsSchedule } from "../amble-workflows/schedule-enrollment";
import {
  botsConversationTarget,
  botsWorkflowError,
  validateBotsConversationTarget,
} from "../amble-workflows/target";
import type { DotsData } from "../model";
import { timeLabel } from "./activity-model";
import { pushOutcomeText } from "./push-outcome";
import { uncertainSchedules } from "./schedule-uncertainty";

type Action = "pause" | "resume" | "run" | "delete";

type Translate = (key: string) => string;
type ScheduleClient = NonNullable<ReturnType<ReturnType<typeof getHostRuntimeStore>["getClient"]>>;

function confirmAction(action: "run" | "delete", t: Translate): Promise<boolean> {
  return confirmDialog({
    title: action === "run" ? t("Run this task now?") : t("Delete this schedule?"),
    message:
      action === "run"
        ? t(
            "Review the previous run and its effects before running again. Amble will send the saved instruction to this Bot's conversation.",
          )
        : t("Remove this recurrence. The conversation and previous work remain."),
    confirmLabel: action === "run" ? t("Run task") : t("Delete schedule"),
    destructive: action === "delete",
  });
}

function connectedClient(serverId: string): ScheduleClient {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client || !isHostRuntimeConnected(runtime.getSnapshot(serverId)))
    throw new Error("BOT_WORKFLOW_HOST_UNAVAILABLE");
  return client;
}

async function assertNotRunning(client: ScheduleClient, id: string): Promise<void> {
  const inspected = await client.scheduleInspect({ id });
  if (inspected.error || !inspected.schedule) throw new Error("BOT_SCHEDULE_UNAVAILABLE");
  if (inspected.schedule.runs.some((run) => run.status === "running" && !run.endedAt))
    throw new Error("BOT_SCHEDULE_STILL_RUNNING");
}

/** The saved runs a person reviews before another request; throws when they cannot be read. */
async function readRuns(serverId: string, id: string): Promise<ScheduleRun[]> {
  const result = await connectedClient(serverId).scheduleInspect({ id });
  if (result.error || result.schedule?.id !== id) throw new Error("BOT_SCHEDULE_UNAVAILABLE");
  return result.schedule.runs;
}

/** Registers the schedule's own saved conversation with the host Bot runtime. */
async function enrollConversation(input: {
  data: DotsData;
  schedule: ScheduleSummary;
  dotId: string;
  serverId: string;
  isCurrent(): boolean;
}): Promise<void> {
  const agentId = input.schedule.target.type === "agent" ? input.schedule.target.agentId : null;
  const chat = input.data.chats.find(
    (entry) =>
      entry.dotId === input.dotId && entry.serverId === input.serverId && entry.agentId === agentId,
  );
  const target = botsConversationTarget(
    chat ?? null,
    input.data.dots.find((entry) => entry.id === input.dotId) ?? null,
  );
  if (!target) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
  const runtime = getHostRuntimeStore();
  const validated = await validateBotsConversationTarget(target, {
    getClient: (id) => runtime.getClient(id),
    isConnected: (id) => isHostRuntimeConnected(runtime.getSnapshot(id)),
    isCurrent: input.isCurrent,
  });
  await prepareBotsSchedule(target, { validate: async () => validated });
}

/** Any failure once the request has been sent leaves its outcome unknown. */
async function sendScheduleAction(client: ScheduleClient, action: Action, id: string) {
  let result;
  try {
    if (action === "pause") result = await client.schedulePause({ id });
    else if (action === "resume") result = await client.scheduleResume({ id });
    else if (action === "run") result = await client.scheduleRunOnce({ id });
    else result = await client.scheduleDelete({ id });
  } catch {
    throw new Error("BOT_SCHEDULE_OUTCOME_UNKNOWN");
  }
  if (result.error) throw new Error("BOT_SCHEDULE_OUTCOME_UNKNOWN");
}

function SavedRuns({ runs }: { runs: readonly ScheduleRun[] }) {
  const { t } = useTranslation();
  if (!runs.length) return <Text style={styles.muted}>{t("No saved run receipts.")}</Text>;
  return (
    <View style={styles.runs}>
      {runs
        .slice(-5)
        .toReversed()
        .map((run) => (
          <View key={run.id} style={styles.runRow} testID={`bot-run-${run.id}`}>
            <Text style={styles.muted}>
              {[run.status, timeLabel(run.startedAt)].filter(Boolean).join(" · ")}
            </Text>
            {run.pushOutcome ? (
              <Text style={styles.muted} testID={`bot-run-push-${run.id}`}>
                {pushOutcomeText(t, run.pushOutcome)}
              </Text>
            ) : null}
          </View>
        ))}
    </View>
  );
}

/**
 * Pause, resume, run now, edit and delete for one schedule of a Bot. These are the same host
 * schedule RPCs and form every other schedule uses; Resume and Run now first register the
 * Bot's conversation with the host Bot runtime, exactly as creating a schedule does. A request
 * whose outcome is unknown blocks further changes until its saved runs have been inspected.
 */
export function BotScheduleControls({
  schedule,
  serverId,
  dotId,
  data,
  onChanged,
}: {
  schedule: ScheduleSummary;
  serverId: string;
  dotId: string;
  data: DotsData;
  onChanged(): void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [runs, setRuns] = useState<ScheduleRun[] | null>(null);
  const key = `${serverId}:${schedule.id}`;
  const uncertain = useSyncExternalStore(uncertainSchedules.subscribe, () =>
    uncertainSchedules.has(key),
  );
  const alive = useRef(true);
  const latest = useRef({ data, schedule });
  latest.current = { data, schedule };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const scheduleId = schedule.id;
  const paused = schedule.status === "paused";
  const act = useCallback(
    async (action: Action) => {
      if (busy || uncertainSchedules.has(key)) return;
      setBusy(true);
      setError("");
      try {
        const client = connectedClient(serverId);
        if ((action === "run" || action === "delete") && !(await confirmAction(action, t))) return;
        if (action === "run") await assertNotRunning(client, scheduleId);
        if (action === "run" || action === "resume")
          await enrollConversation({
            data: latest.current.data,
            schedule: latest.current.schedule,
            dotId,
            serverId,
            isCurrent: () => alive.current,
          });
        setRuns(null);
        try {
          await sendScheduleAction(client, action, scheduleId);
        } catch (sent) {
          // Recorded even if this row has gone away: the request may have taken effect.
          uncertainSchedules.add(key);
          throw sent;
        }
        if (alive.current) onChanged();
      } catch (caught) {
        if (alive.current) setError(botsWorkflowError(caught));
      } finally {
        if (alive.current) setBusy(false);
      }
    },
    [busy, dotId, key, onChanged, scheduleId, serverId, t],
  );
  const inspect = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    // Only a request that was already unknown when this read began is cleared by it.
    const inspected = uncertainSchedules.token(key);
    try {
      const saved = await readRuns(serverId, scheduleId);
      uncertainSchedules.clear(key, inspected);
      if (!alive.current) return;
      setRuns(saved);
      onChanged();
    } catch (caught) {
      if (!alive.current) return;
      setError(botsWorkflowError(caught));
      // A delete that did take effect cannot be inspected; reload so its row can leave.
      onChanged();
    } finally {
      if (alive.current) setBusy(false);
    }
  }, [busy, key, onChanged, scheduleId, serverId]);
  const inspectRuns = useCallback(() => void inspect(), [inspect]);
  const toggle = useCallback(() => void act(paused ? "resume" : "pause"), [act, paused]);
  const run = useCallback(() => void act("run"), [act]);
  const remove = useCallback(() => void act("delete"), [act]);
  const edit = useCallback(() => setEditing(true), []);
  const closeEdit = useCallback(() => {
    setEditing(false);
    onChanged();
  }, [onChanged]);
  const blocked = busy || uncertain;
  return (
    <View style={styles.root} testID={`bot-activity-schedule-controls-${scheduleId}`}>
      <View style={styles.row}>
        <Button size="sm" variant="outline" disabled={busy} onPress={inspectRuns}>
          {t("Inspect runs")}
        </Button>
        <Button size="sm" variant="outline" disabled={blocked} onPress={toggle}>
          {paused ? t("Resume") : t("Pause")}
        </Button>
        <Button size="sm" variant="outline" disabled={blocked} onPress={run}>
          {t("Run now")}
        </Button>
        <Button size="sm" variant="outline" disabled={blocked} onPress={edit}>
          {t("Edit")}
        </Button>
        <Button size="sm" variant="ghost" disabled={blocked} onPress={remove}>
          {t("Delete")}
        </Button>
      </View>
      {(uncertain || !!error) && (
        <Text accessibilityRole="alert" style={styles.error}>
          {uncertain
            ? t(
                "The last action's outcome is uncertain. Inspect runs before making another request. (BOT_SCHEDULE_OUTCOME_UNKNOWN)",
              )
            : t(error)}
        </Text>
      )}
      {runs && <SavedRuns runs={runs} />}
      {editing && (
        <ScheduleFormSheet
          visible
          mode="edit"
          serverId={serverId}
          schedule={schedule}
          allowBotRunOn
          onClose={closeEdit}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[3],
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  runs: { gap: theme.spacing[1] },
  runRow: { gap: 2 },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
