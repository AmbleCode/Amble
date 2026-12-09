import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useIsFocused } from "expo-router/react-navigation";
import { CalendarClock } from "lucide-react-native";
import { StyleSheet } from "react-native-unistyles";
import { useAggregatedAgents } from "@/hooks/use-aggregated-agents";
import { useScheduleMutations } from "@/hooks/use-schedule-mutations";
import { useSchedules, type AggregatedSchedule } from "@/hooks/use-schedules";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import { MenuHeader } from "@/components/headers/menu-header";
import { DestinationHeader } from "@/components/headers/destination-header";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useNowEverySecond } from "@/features/agent-session/bots/bot-dock/next-run-countdown";
import { LATER_BY_MS, cadenceAt, waitingRows, type WaitingAgent, type WaitingRow } from "./model";
import { WaitingRowView } from "./waiting-row";

const REFRESH_MS = 15_000;
const EMPTY: AggregatedSchedule[] = [];

type FormState =
  | { mode: "closed" }
  | { mode: "edit"; serverId: string; schedule: AggregatedSchedule };

/**
 * Everything waiting on a time or on usage, across chats and computers. Built on the same saved
 * one-time schedules the host fires: the screen only moves a time, cancels, edits, or asks the
 * host to send again. Delivery stays in the schedule service, which waits for the chat to be idle
 * and for no approval to be pending.
 */
export function WaitingScreen(): ReactElement {
  const isFocused = useIsFocused();
  if (!isFocused) return <View style={styles.container} />;
  return <WaitingScreenContent />;
}

function WaitingScreenContent(): ReactElement {
  const { t } = useTranslation();
  const { loadState, hostWarnings, refetch } = useSchedules();
  const hostErrors = hostWarnings.filter((warning) => warning.reason === "request-failed");
  const { agents } = useAggregatedAgents({ includeArchived: false });
  const hosts = useHosts();
  const runtime = getHostRuntimeStore();
  const runtimeVersion = useSyncExternalStore(
    (onStoreChange) => runtime.subscribeAll(onStoreChange),
    () => runtime.getVersion(),
    () => runtime.getVersion(),
  );
  const [form, setForm] = useState<FormState>({ mode: "closed" });

  // The list is a snapshot; a due run disappears without an action of ours.
  useEffect(() => {
    if (loadState.status !== "loaded") return undefined;
    const timer = setInterval(refetch, REFRESH_MS);
    return () => clearInterval(timer);
  }, [loadState.status, refetch]);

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

  const rows = useMemo(
    () =>
      waitingRows({
        schedules: loadState.status === "loaded" ? loadState.data : EMPTY,
        agents: agentMap,
        agentDirectoryReady: directoryReady,
      }),
    [loadState, agentMap, directoryReady],
  );
  const now = useNowEverySecond(rows.some((row) => row.kind === "waiting"));

  const openEdit = useCallback((row: WaitingRow) => {
    setForm({
      mode: "edit",
      serverId: row.schedule.serverId,
      schedule: row.schedule,
    });
  }, []);
  const closeForm = useCallback(() => setForm({ mode: "closed" }), []);

  let content: ReactElement;
  if (loadState.status === "loading") {
    content = (
      <View style={styles.centered}>
        <LoadingSpinner size="large" color={styles.spinner.color} />
      </View>
    );
  } else if (loadState.status === "connecting") {
    content = (
      <View style={styles.centered}>
        <Text style={styles.message}>{t("waiting.connecting")}</Text>
      </View>
    );
  } else if (rows.length === 0) {
    content = (
      <View style={styles.centered} testID="waiting-empty">
        <CalendarClock size={styles.emptyIcon.width} color={styles.emptyIcon.color} />
        <Text style={styles.emptyTitle}>{t("waiting.emptyTitle")}</Text>
        <Text style={styles.message}>{t("waiting.emptyDescription")}</Text>
      </View>
    );
  } else {
    content = (
      <View style={styles.list}>
        {rows.map((row) => (
          <WaitingRowItem key={row.key} row={row} now={now} onEdit={openEdit} />
        ))}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MenuHeader borderless compactTitle={t("waiting.title")} />
      <View style={styles.body}>
        <DestinationHeader title={t("waiting.title")} subtitle={t("waiting.subtitle")} />
        {hostErrors.length > 0 ? (
          <View style={styles.banner} testID="waiting-host-errors">
            {hostErrors.map((error) => (
              <Text key={error.serverId} style={styles.bannerText}>
                {`${error.serverName}: ${t("waiting.loadFailed")}`}
              </Text>
            ))}
          </View>
        ) : null}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          testID="waiting-list"
        >
          {content}
        </ScrollView>
      </View>
      <ScheduleFormSheet
        serverId={form.mode === "edit" ? form.serverId : undefined}
        visible={form.mode === "edit"}
        mode="edit"
        schedule={form.mode === "edit" ? form.schedule : undefined}
        onClose={closeForm}
      />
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
  onEdit: (row: WaitingRow) => void;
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

  const edit = useCallback(() => onEdit(row), [onEdit, row]);

  return (
    <View style={styles.rowWrap}>
      <WaitingRowView
        row={row}
        now={now}
        pending={pending}
        onCancel={cancel}
        onSendNow={sendNow}
        onLater={later}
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
    paddingHorizontal: { xs: theme.spacing[3], md: theme.spacing[6] },
    paddingTop: { xs: 0, md: theme.spacing[4] },
    gap: theme.spacing[3],
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  scrollContent: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[6],
  },
  list: {
    gap: theme.spacing[2],
  },
  rowWrap: {
    gap: theme.spacing[1],
  },
  rowError: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[2],
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[8],
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  banner: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    gap: theme.spacing[1],
  },
  bannerText: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  // Static color holder read by the spinner and icon; keeps the muted token without useUnistyles.
  spinner: {
    color: theme.colors.foregroundMuted,
  },
  emptyIcon: {
    color: theme.colors.foregroundMuted,
    width: theme.iconSize.lg,
  },
}));
