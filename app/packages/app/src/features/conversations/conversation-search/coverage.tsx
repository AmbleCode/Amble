import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { HistorySearchCoverage } from "./results";

/** Says, per computer, how much of the history a search could actually look through. */
export function ConversationSearchCoverage({ hosts }: { hosts: readonly HistorySearchCoverage[] }) {
  const { t } = useTranslation();
  if (hosts.length === 0) return null;
  return (
    <View style={styles.coverage} testID="sessions-content-search-coverage">
      {hosts.map((host) => (
        <View key={host.serverId}>
          <Text style={styles.line}>
            {t(
              host.status === "partial"
                ? "sessions.contentSearchPartial"
                : "sessions.contentSearchUnavailable",
              { host: host.serverName },
            )}
          </Text>
          {host.truncated ? (
            <Text style={styles.line}>
              {t("sessions.contentSearchLimited", { host: host.serverName })}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  coverage: {
    gap: theme.spacing[1],
    paddingHorizontal: {
      xs: theme.spacing[3],
      md: theme.spacing[6],
    },
    paddingTop: theme.spacing[2],
  },
  line: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
