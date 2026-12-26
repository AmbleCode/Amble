import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { HistorySearchCoverage } from "./results";

/** Says, per computer, how much of the history a search could actually look through. */
export function ConversationSearchCoverage({ hosts }: { hosts: readonly HistorySearchCoverage[] }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  if (hosts.length === 0) return null;
  return (
    <View
      style={[styles.coverage, compact && styles.coverageCompact]}
      testID="sessions-content-search-coverage"
    >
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
    paddingHorizontal: theme.spacing[6],
    paddingTop: theme.spacing[2],
  },
  coverageCompact: {
    paddingHorizontal: theme.spacing[3],
  },
  line: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
