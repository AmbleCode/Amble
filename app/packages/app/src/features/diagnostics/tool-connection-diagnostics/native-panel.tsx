import { useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import type { NativeMcpReport } from "@getpaseo/protocol/tool-connection-diagnostics";
import type { ToolDiagnosticsClient } from "./model";
import { nativeConnectionModel } from "./native-model";

const statusCopy: Record<NativeMcpReport["status"], string> = {
  connected: "Connected",
  pending: "Connecting",
  failed: "Connection failed",
  "needs-auth": "Sign-in required",
  disabled: "Disabled",
  missing: "Not in this conversation",
  unknown: "Status unknown",
  unavailable: "Unavailable",
};
const reasonCopy: Record<NonNullable<NativeMcpReport["reason"]>, string> = {
  "active-session-required":
    "Open an active supported conversation before checking its native connection.",
  "configuration-changed":
    "The conversation's launch settings differ from this saved server. Review its configuration first.",
  "provider-unsupported": "This provider does not expose native connection status.",
  "native-api-unsupported":
    "This native runtime could not report connection status. Update or check the provider directly.",
  "sign-in-required":
    "Sign in to this server through the provider on the selected computer, then check again. Reconnect does not start sign-in.",
  "selected-server-missing":
    "The provider did not report this selected server in this conversation.",
  "status-unknown":
    "The provider returned an unrecognized status. No recovery action is available.",
  "recovery-unsupported":
    "Selected-server recovery is unavailable in this observation. Finish current work or check the provider directly.",
};
export function NativeConnectionPanel({
  client,
  serverName,
  agentId,
}: {
  client: ToolDiagnosticsClient;
  serverName: string;
  agentId: string;
}) {
  const visible = usePanelVisible();
  const model = useMemo(
    () => nativeConnectionModel(client, serverName, agentId),
    [client, serverName, agentId],
  );
  useLayoutEffect(() => {
    if (visible) model.open();
    else model.close();
    return () => model.close();
  }, [model, visible]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const check = useCallback(() => {
    void model.check();
  }, [model]);
  const reconnect = useCallback(() => {
    void model.reconnect();
  }, [model]);
  if (!visible) return null;
  if (client.supportsNativeMcpHealth?.() !== true)
    return (
      <Text style={styles.detail}>
        Update this computer to inspect native conversation connections. Saved HTTP tests remain
        available.
      </Text>
    );
  return (
    <View style={styles.section} testID="native-mcp-connection">
      <Text style={styles.text}>Conversation connection · {serverName}</Text>
      <Text style={styles.detail}>
        Checks this conversation’s provider connection. Saved HTTP tests are separate. Recovery acts
        only on this server.
      </Text>
      <Button onPress={check} disabled={state.pending} variant="outline">
        Check conversation connection
      </Button>
      {state.pending ? (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          Checking native connection…
        </Text>
      ) : null}
      {state.error ? (
        <Text style={styles.detail} accessibilityRole="alert">
          {state.error}
        </Text>
      ) : null}
      {state.report ? (
        <>
          <Text style={styles.text}>
            {statusCopy[state.report.status]} · {state.report.provider}
          </Text>
          <Text style={styles.detail}>Checked · {state.report.observedAt}</Text>
          <Text style={styles.detail}>
            Authentication:{" "}
            {state.report.authentication === "required"
              ? "required"
              : "not established by connection status"}
          </Text>
          {state.report.reason ? (
            <Text style={styles.detail}>{reasonCopy[state.report.reason]}</Text>
          ) : null}
          {state.report.reconnect && state.report.token ? (
            <Button onPress={reconnect} disabled={state.pending}>
              Reconnect selected server
            </Button>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  section: {
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
