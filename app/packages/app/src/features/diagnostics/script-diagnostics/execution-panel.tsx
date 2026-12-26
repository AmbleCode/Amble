import { useCallback } from "react";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { queryClient } from "@/data/query-client";
import { useFetchQuery } from "@/data/query";
import { usePaneContext } from "@/panels/pane-context";
import { definePanel } from "@/panels/panel-registry";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { readScriptExecutionHistoryResponse, readScriptExecutionResponse } from "./execution-data";
import { ScriptExecutionHistory } from "./execution-history";
import { ScriptExecutionView } from "./execution-view";

function ScriptExecutionPanel() {
  const { workspace, target, openTab } = usePaneContext();
  const { serverId, workspaceId } = workspace;
  const supported = useHostFeature(serverId, "workspaceScriptExecutions");
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const scriptName = target.kind === "script_execution" ? target.scriptName : "";
  const executionId = target.kind === "script_execution" ? target.executionId : "";
  const identity = {
    workspaceId,
    scriptName,
    executionId,
  };
  const query = useFetchQuery(
    {
      queryKey: ["workspace-script-execution", serverId, workspaceId, scriptName, executionId],
      dataShape: "value",
      staleTimeMs: 0,
      enabled: target.kind === "script_execution" && supported && !!client,
      retry: false,
      queryFn: async () => {
        if (!client) throw new Error("This computer is disconnected.");
        const response = await client.getWorkspaceScriptExecution(
          workspaceId,
          scriptName,
          executionId,
        );
        return readScriptExecutionResponse(response, identity);
      },
    },
    queryClient,
  );
  const historyQuery = useFetchQuery(
    {
      queryKey: ["workspace-script-execution-history", serverId, workspaceId, scriptName],
      dataShape: "value",
      staleTimeMs: 0,
      enabled: target.kind === "script_execution" && supported && !!client,
      retry: false,
      queryFn: async () => {
        if (!client) throw new Error("This computer is disconnected.");
        const response = await client.listWorkspaceScriptExecutions(workspaceId, scriptName);
        return readScriptExecutionHistoryResponse(response, { workspaceId, scriptName });
      },
    },
    queryClient,
  );
  const retry = useCallback(() => void query.refetch(), [query]);
  const liveTerminalId = query.data?.lifecycle === "running" ? query.data.terminalId : null;
  const openLiveTerminal = useCallback(() => {
    if (liveTerminalId) openTab({ kind: "terminal", terminalId: liveTerminalId });
  }, [liveTerminalId, openTab]);
  const openExecution = useCallback(
    (selectedExecutionId: string) =>
      openTab({ kind: "script_execution", scriptName, executionId: selectedExecutionId }),
    [openTab, scriptName],
  );
  if (target.kind !== "script_execution") return null;
  if (!supported || !client) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>
          {!supported
            ? "This computer does not retain script execution history."
            : "Connect to this computer to view this execution."}
        </Text>
      </View>
    );
  }
  if (query.isPending)
    return (
      <View style={styles.center}>
        <Text style={styles.message}>Loading execution…</Text>
      </View>
    );
  if (query.isError) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{query.error.message}</Text>
        <Button variant="outline" onPress={retry}>
          Retry
        </Button>
      </View>
    );
  }
  return (
    <View style={styles.panel}>
      {historyQuery.isSuccess ? (
        <ScriptExecutionHistory
          executions={historyQuery.data}
          selectedExecutionId={executionId}
          onSelect={openExecution}
        />
      ) : null}
      {historyQuery.isError ? (
        <Text style={styles.historyError}>
          Recent runs unavailable: {historyQuery.error.message}
        </Text>
      ) : null}
      <ScriptExecutionView
        execution={query.data.view}
        onOpenLiveTerminal={liveTerminalId ? openLiveTerminal : undefined}
      />
    </View>
  );
}

export const scriptExecutionPanelRegistration = definePanel("script_execution", {
  component: ScriptExecutionPanel,
  useDescriptor: (target) => ({
    label: `${target.scriptName} diagnostics`,
    subtitle: "Script execution",
    tooltip: `${target.scriptName} · ${target.executionId}`,
    titleState: "ready",
    icon: CircleAlert,
    statusBucket: null,
  }),
});

const styles = StyleSheet.create((theme) => ({
  panel: { flex: 1 },
  historyError: { color: theme.colors.foregroundMuted, padding: theme.spacing[4] },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  message: { color: theme.colors.foregroundMuted, textAlign: "center" },
}));
