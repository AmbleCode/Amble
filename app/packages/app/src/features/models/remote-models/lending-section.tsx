import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type {
  ModelLendingActiveEntry,
  ModelLendingHistoryEntry,
} from "@getpaseo/protocol/model-lending";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { DisclosureRow } from "./disclosure";
import { ProviderRestrictionsWarning } from "./provider-restrictions";
import { useLendingActivity, type LendingActivityClient } from "./use-lending-activity";

// Only the activity surface remains: lending to a Developer level is retired (owner decision
// 2026-11-16). COMPAT(developerRole): the host keeps the lending RPCs for older clients.
interface LendingClient extends LendingActivityClient {
  stop(principalId: string): Promise<{ stopped: number }>;
}
function outcomeLabel(outcome: ModelLendingHistoryEntry["outcome"]): string {
  switch (outcome) {
    case "completed":
      return "Completed";
    case "REMOTE_MODEL_LIMIT_REACHED":
      return "Daily limit reached";
    case "REMOTE_MODEL_BUSY":
      return "Busy";
    case "REMOTE_MODEL_CANCELED":
      return "Stopped";
    case "REMOTE_MODEL_DENIED":
      return "Access denied";
    case "REMOTE_MODEL_OFFLINE":
      return "Computer went offline";
    case "REMOTE_MODEL_TIMEOUT":
      return "Timed out";
    default:
      return "Failed";
  }
}

function formatElapsed(startedAt: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function ActivityRow({
  entry,
  onStop,
}: {
  entry: ModelLendingActiveEntry;
  onStop(entry: ModelLendingActiveEntry): void;
}) {
  const [now, setNow] = useState(0);
  const handleStop = useCallback(() => onStop(entry), [entry, onStop]);
  useEffect(() => {
    const timer = setInterval(() => setNow((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  void now;
  return (
    <View
      style={[settingsStyles.row, settingsStyles.rowBorder, styles.line]}
      testID={`lending-active-${entry.requestId}`}
    >
      <View style={styles.copy}>
        <Text style={settingsStyles.rowTitle}>{entry.principalLabel}</Text>
        <Text style={settingsStyles.rowHint}>
          {entry.providerLabel ?? entry.provider} · {entry.model} · {formatElapsed(entry.startedAt)}
        </Text>
      </View>
      <Button
        size="sm"
        variant="secondary"
        onPress={handleStop}
        accessibilityLabel={`Stop ${entry.principalLabel}'s current requests`}
      >
        Stop
      </Button>
    </View>
  );
}

function ActivityCard({
  connected,
  activity,
  onStop,
}: {
  connected: boolean;
  activity: ReturnType<typeof useLendingActivity>;
  onStop(entry: ModelLendingActiveEntry): void;
}) {
  let content: ReactNode;
  if (!connected) {
    content = (
      <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
        <Text style={settingsStyles.rowHint}>
          {"Reconnect to check who is using this computer's models."}
        </Text>
      </View>
    );
  } else if (activity.active.length > 0) {
    content = activity.active.map((entry) => (
      <ActivityRow key={entry.requestId} entry={entry} onStop={onStop} />
    ));
  } else if (activity.error) {
    content = null;
  } else {
    content = (
      <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
        <Text style={settingsStyles.rowHint}>
          {"No one is using this computer's models right now."}
        </Text>
      </View>
    );
  }
  return (
    <View style={settingsStyles.card} testID="lending-active">
      <View style={settingsStyles.row}>
        <Text style={settingsStyles.rowTitle}>In use now</Text>
      </View>
      {connected && activity.error ? (
        <View style={settingsStyles.row}>
          <Text style={settingsStyles.rowError}>
            Activity is unavailable. Reconnect and try again.
          </Text>
        </View>
      ) : null}
      {content}
    </View>
  );
}

function HistoryCard({
  connected,
  activity,
}: {
  connected: boolean;
  activity: ReturnType<typeof useLendingActivity>;
}) {
  let emptyMessage = "No model requests recorded yet.";
  if (!connected) emptyMessage = "Reconnect to view model request history.";
  else if (activity.error) emptyMessage = "History is unavailable. Reconnect and try again.";
  return (
    <View style={settingsStyles.card}>
      <DisclosureRow title="History" testID="lending-history">
        {!connected && activity.history.length > 0 ? (
          <Text style={settingsStyles.rowHint}>
            Showing last known history. Reconnect to refresh.
          </Text>
        ) : null}
        {activity.history.length === 0 ? (
          <Text style={settingsStyles.rowHint}>{emptyMessage}</Text>
        ) : (
          activity.history.map((entry) => (
            <View key={`${entry.requestId}-${entry.endedAt}`} style={styles.historyRow}>
              <Text style={settingsStyles.rowTitle}>{entry.principalLabel}</Text>
              <Text style={settingsStyles.rowHint}>
                {entry.providerLabel ?? entry.provider} · {entry.model}
              </Text>
              <Text style={settingsStyles.rowHint}>
                {new Date(entry.endedAt).toLocaleString()} · {outcomeLabel(entry.outcome)}
                {entry.inputTokens !== undefined ? ` · ${entry.inputTokens} input tokens` : ""}
                {entry.outputTokens !== undefined ? ` · ${entry.outputTokens} output tokens` : ""}
              </Text>
            </View>
          ))
        )}
        {activity.nextCursor ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={activity.loadingMore || !connected}
            onPress={activity.loadMore}
            testID="lending-load-more"
          >
            {activity.loadingMore ? "Loading…" : "Load more"}
          </Button>
        ) : null}
      </DisclosureRow>
    </View>
  );
}

export function ModelLendingSection({ serverId }: { serverId: string }) {
  const connected = useHostRuntimeIsConnected(serverId);
  const daemon = useHostRuntimeClient(serverId) as {
    remoteModels?: { lending?: LendingClient };
  } | null;
  const client = daemon?.remoteModels?.lending ?? null;
  const [error, setError] = useState("");
  const activity = useLendingActivity(client, connected);

  const stop = useCallback(
    async (entry: ModelLendingActiveEntry) => {
      if (!client) return;
      const confirmed = await confirmDialog({
        title: `Stop ${entry.principalLabel}'s current requests?`,
        message: "Their access stays on.",
        confirmLabel: "Stop requests",
        destructive: true,
      });
      if (!confirmed) return;
      try {
        await client.stop(entry.principalId);
        await activity.refresh();
      } catch {
        setError("Could not stop these requests. Reconnect and try again.");
      }
    },
    [activity, client],
  );

  return (
    <View style={styles.group} testID="model-lending-section">
      <ProviderRestrictionsWarning testID="lending-restrictions-warning" />
      <View style={settingsStyles.card}>
        <View style={settingsStyles.row}>
          <Text style={settingsStyles.rowHint}>
            You and your other computers can always use every model.
          </Text>
        </View>
        {!connected ? (
          <View style={settingsStyles.row}>
            <Text style={settingsStyles.rowHint}>
              This computer is offline. Reconnect to see model activity.
            </Text>
          </View>
        ) : null}
        {connected && !client ? (
          <View style={settingsStyles.row}>
            <Text style={settingsStyles.rowHint}>
              Model activity is unavailable. Reconnect and try again.
            </Text>
          </View>
        ) : null}
        {error ? (
          <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
            <Text style={settingsStyles.rowError} testID="lending-error">
              {error}
            </Text>
          </View>
        ) : null}
      </View>
      <ActivityCard connected={connected} activity={activity} onStop={stop} />
      <HistoryCard connected={connected} activity={activity} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { gap: theme.spacing[3] },
  copy: { flex: 1, minWidth: 0 },
  line: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: theme.spacing[2] },
  historyRow: { gap: theme.spacing[1], paddingVertical: theme.spacing[2] },
}));
