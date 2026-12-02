import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";

/** Streaming a host's IDE needs the web or desktop client. */
export function VscodiumRemoteView(_props: { serverId: string; workspaceId: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.center}>
      <Text style={styles.title}>{t("VSCodium IDE")}</Text>
      <Text style={styles.hint}>
        {t("Open this project's IDE from the Amble desktop app or in a browser.")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
