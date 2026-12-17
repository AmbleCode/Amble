import { View, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { usePromptCacheState } from "./hook";

/**
 * A small mark beside the context meter: whether the open chat's prompt cache is
 * still live (and for how long) or cold. Nothing while the host has not reported
 * a deadline.
 */
export function PromptCacheChip({ warmUntil }: { warmUntil?: number }) {
  const { t, i18n } = useTranslation();
  const { live, timeLeft } = usePromptCacheState(warmUntil, i18n.resolvedLanguage);
  if (live === undefined || warmUntil === undefined) return null;
  const label = live ? t("promptCache.live", { time: timeLeft ?? "" }) : t("promptCache.cold");
  const title = live
    ? t("promptCache.liveHint", { time: timeLeft ?? "" })
    : t("promptCache.coldHint");
  return (
    <View
      testID="prompt-cache-chip"
      accessible
      accessibilityLabel={title}
      style={[styles.chip, live ? styles.live : styles.cold]}
    >
      <View style={[styles.dot, live ? styles.dotLive : styles.dotCold]} />
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface2,
    maxWidth: 150,
  },
  live: {},
  cold: {},
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotLive: { backgroundColor: theme.colors.palette.green[500] },
  dotCold: { backgroundColor: theme.colors.foregroundMuted },
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.medium,
  },
}));
