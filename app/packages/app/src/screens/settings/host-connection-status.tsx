import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { describeConnectionFailure } from "@/utils/connection-failure";

export function HostConnectionStatus({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const snapshot = useHostRuntimeSnapshot(serverId);
  const connected = snapshot?.connectionStatus === "online";
  const failure = describeConnectionFailure(snapshot?.lastError);
  const authFailureReason = snapshot?.authFailureReason;
  const hasErrorDetails = Boolean(failure || authFailureReason);
  const authLabel =
    authFailureReason === "password_required" ? "Password required" : "Incorrect password";

  // The status label lives in the page's identity badges. This card only carries what the badge
  // cannot: why the connection failed and what to do next.
  if (connected) return null;

  return (
    <View style={[settingsStyles.card, styles.card]} testID="network-status">
      {hasErrorDetails ? (
        <View testID="host-connection-error" style={styles.details}>
          <Text style={[settingsStyles.rowHint, styles.hint]}>
            {authFailureReason
              ? `${authLabel}. ${t("settings.host.password.guidance")}`
              : failure?.message}
          </Text>
          {failure && !authFailureReason ? (
            <Text style={settingsStyles.diagnosticCode}>{failure.code}</Text>
          ) : null}
        </View>
      ) : (
        <Text style={[settingsStyles.rowHint, styles.hint]} testID="host-connection-guidance">
          Check this computer and reconnect to restore access.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // A bare card owns the section gap below it, as the identity badges own the one above.
  card: {
    padding: theme.spacing[4],
    alignItems: "center",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[6],
  },
  hint: { textAlign: "center" },
  details: { gap: theme.spacing[2], alignItems: "center", alignSelf: "stretch" },
}));
