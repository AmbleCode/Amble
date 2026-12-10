import { useCallback, useMemo, useState, useSyncExternalStore, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useAggregatedAgents } from "@/hooks/use-aggregated-agents";
import { useScheduleMutations } from "@/hooks/use-schedule-mutations";
import type { AggregatedSchedule } from "@/hooks/use-schedules";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import { useNowEverySecond } from "@/features/agent-session/bots/bot-dock/next-run-countdown";
import { LATER_BY_MS, cadenceAt, waitingRows, type WaitingAgent, type WaitingRow } from "./model";
import { WaitingRowView } from "./waiting-row";

/**
 * Everything waiting on a time or on usage, across chats and computers, from the saved one-time
 * schedules the host fires. A host that has not loaded its chats yet is not judged to have none.
 */
export function useWaitingRows(schedules: readonly AggregatedSchedule[]): WaitingRow[] {
  const { agents } = useAggregatedAgents({ includeArchived: false });
  const hosts = useHosts();
  const runtime = getHostRuntimeStore();
  const runtimeVersion = useSyncExternalStore(
    (onStoreChange) => runtime.subscribeAll(onStoreChange),
    () => runtime.getVersion(),
    () => runtime.getVersion(),
  );

  const directoryReady = useMemo(() => {
    void runtimeVersion;
    const ready = new Set<string>();
    for (const host of hosts) {
      if (runtime.getSnapshot(host.serverId)?.hasEverLoadedAgentDirectory) {
        ready.add(host.serverId);
      }
    }
    return ready;
  }, [hosts, runtime, runtimeVersion]);

  const agentMap = useMemo(() => {
    const map = new Map<string, WaitingAgent>();
    for (const agent of agents) {
      map.set(`${agent.serverId}:${agent.id}`, { title: agent.title, provider: agent.provider });
    }
    return map;
  }, [agents]);

  return useMemo(
    () => waitingRows({ schedules, agents: agentMap, agentDirectoryReady: directoryReady }),
    [schedules, agentMap, directoryReady],
  );
}

/**
 * The waiting chats as a section of Schedules. With none it draws nothing at all. It only moves a
 * time, pauses, cancels, edits or asks the host to send again; delivery stays in the schedule
 * service, which waits for the chat to be idle and for no approval to be pending.
 */
export function WaitingSection({
  rows,
  onEdit,
}: {
  rows: readonly WaitingRow[];
  onEdit: (schedule: AggregatedSchedule) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const now = useNowEverySecond(rows.some((row) => row.kind === "waiting"));
  if (rows.length === 0) return null;
  return (
    <View style={styles.section} testID="schedules-waiting">
      <View>
        <Text style={styles.title} accessibilityRole="header">
          {t("waiting.title")}
        </Text>
        <Text style={styles.subtitle}>{t("waiting.subtitle")}</Text>
      </View>
      {rows.map((row) => (
        <WaitingRowItem key={row.key} row={row} now={now} onEdit={onEdit} />
      ))}
    </View>
  );
}

function WaitingRowItem({
  row,
  now,
  onEdit,
}: {
  row: WaitingRow;
  now: number;
  onEdit: (schedule: AggregatedSchedule) => void;
}): ReactElement {
  const mutations = useScheduleMutations({ serverId: row.schedule.serverId });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = row.schedule.id;

  const run = useCallback(async (action: () => Promise<void>) => {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  }, []);

  // Moving a due time, not sending: the host's tick still waits for the chat to be idle.
  const sendNow = useCallback(
    () => void run(() => mutations.updateSchedule({ id, cadence: cadenceAt(Date.now()) })),
    [run, mutations, id],
  );
  // "+10m" adds ten minutes to the time already shown, not to the clock.
  const later = useCallback(() => {
    const scheduled = Date.parse(row.at);
    const base = Number.isFinite(scheduled) && scheduled > Date.now() ? scheduled : Date.now();
    return void run(() => mutations.updateSchedule({ id, cadence: cadenceAt(base + LATER_BY_MS) }));
  }, [run, mutations, id, row.at]);
  const cancel = useCallback(
    () => void run(() => mutations.deleteSchedule(id)),
    [run, mutations, id],
  );
  // A not-sent continuation is a new one-time message; the old record goes once the new one is
  // saved, so a failed create never loses the row.
  const sendAgain = useCallback(
    () =>
      void run(async () => {
        const target = row.schedule.target;
        if (target.type !== "agent") return;
        await mutations.createSchedule({
          name: null,
          prompt: row.schedule.prompt,
          cadence: cadenceAt(Date.now()),
          target: { type: "agent", agentId: target.agentId },
          maxRuns: 1,
        });
        await mutations.deleteSchedule(id);
      }),
    [run, mutations, id, row.schedule.prompt, row.schedule.target],
  );

  // A paused message leaves this section for the table, where it is resumed.
  const pause = useCallback(
    () => void run(() => mutations.pauseSchedule(id)),
    [run, mutations, id],
  );
  const edit = useCallback(() => onEdit(row.schedule), [onEdit, row.schedule]);

  return (
    <View style={styles.rowWrap}>
      <WaitingRowView
        row={row}
        now={now}
        pending={pending}
        onCancel={cancel}
        onSendNow={sendNow}
        onLater={later}
        onPause={pause}
        onEdit={edit}
        onSendAgain={sendAgain}
      />
      {error ? (
        <Text style={styles.rowError} numberOfLines={2}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    gap: theme.spacing[2],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  rowWrap: {
    gap: theme.spacing[1],
  },
  rowError: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[2],
  },
}));
