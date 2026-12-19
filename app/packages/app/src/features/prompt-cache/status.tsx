import { View, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { usePromptCacheState } from "./hook";

/**
 * A line in the context and usage menu: whether the open chat's prompt cache is
 * still live (and for how long) or cold. Nothing while the host has not reported
 * a deadline.
 */
export function PromptCacheStatus({ warmUntil }: { warmUntil?: number }) {
  const { t, i18n } = useTranslation();
  const { live, timeLeft } = usePromptCacheState(warmUntil, i18n.resolvedLanguage);
  if (live === undefined || warmUntil === undefined) return null;
  const label = live ? t("promptCache.live", { time: timeLeft ?? "" }) : t("promptCache.cold");
  const title = live
    ? t("promptCache.liveHint", { time: timeLeft ?? "" })
    : t("promptCache.coldHint");
  return (
    <View testID="prompt-cache-status" accessible accessibilityLabel={title} style={styles.row}>
      <View style={[styles.dot, live ? styles.dotLive : styles.dotCold]} />
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotLive: { backgroundColor: theme.colors.palette.green[500] },
  dotCold: { backgroundColor: theme.colors.foregroundMuted },
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
