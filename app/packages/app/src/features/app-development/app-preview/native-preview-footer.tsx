import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { SimulatorFooterState } from "@/features/mobile-viewer/client-preview";
import { PreviewActionHint } from "./toolbar-layout";

type Tone = "success" | "warning" | "danger" | "muted";

const LABELS: Record<SimulatorFooterState["state"], string> = {
  connecting: "Connecting",
  connected: "Connected",
  reconnecting: "Reconnecting",
  disconnected: "Preview disconnected",
  failed: "Preview disconnected",
  stopped: "Stopped",
};

const TONES: Record<SimulatorFooterState["state"], Tone> = {
  connecting: "warning",
  connected: "success",
  reconnecting: "warning",
  disconnected: "danger",
  failed: "danger",
  stopped: "muted",
};

/** Bottom row, right side: the connection state with a colour code and, when it is down, Retry. */
export function NativePreviewFooter({ state, status, retry }: SimulatorFooterState) {
  const compact = useIsCompactFormFactor();
  const { t } = useTranslation();
  const tone = TONES[state];
  const down = state === "disconnected" || state === "failed";
  // A host diagnostic such as PREVIEW_ACCESS_DENIED explains the red state; keep it visible.
  const detail = status !== state ? status : null;
  return (
    <View style={styles.row} testID="native-preview-footer">
      {detail ? (
        <Text style={styles.detail} numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
      <View
        style={[styles.pill, pillStyles[tone]]}
        accessible
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${t("Preview status")}: ${t(LABELS[state])}`}
        testID="simulator-status"
      >
        <View style={[styles.dot, dotStyles[tone]]} />
        <Text style={[styles.label, labelStyles[tone]]}>{t(LABELS[state])}</Text>
      </View>
      {down ? (
        <PreviewActionHint label={t("Reconnect to the running app")}>
          <Button
            variant="outline"
            size={compact ? "md" : "sm"}
            accessibilityLabel={t("Retry simulator preview")}
            onPress={retry}
          >
            {t("Retry")}
          </Button>
        </PreviewActionHint>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  detail: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { fontSize: theme.fontSize.sm },
}));

const pillStyles = StyleSheet.create((theme) => ({
  success: { borderColor: theme.colors.statusSuccess },
  warning: { borderColor: theme.colors.statusWarning },
  danger: { borderColor: theme.colors.statusDanger },
  muted: { borderColor: theme.colors.border },
}));
const dotStyles = StyleSheet.create((theme) => ({
  success: { backgroundColor: theme.colors.statusSuccess },
  warning: { backgroundColor: theme.colors.statusWarning },
  danger: { backgroundColor: theme.colors.statusDanger },
  muted: { backgroundColor: theme.colors.foregroundMuted },
}));
const labelStyles = StyleSheet.create((theme) => ({
  success: { color: theme.colors.statusSuccess },
  warning: { color: theme.colors.statusWarning },
  danger: { color: theme.colors.statusDanger },
  muted: { color: theme.colors.foregroundMuted },
}));
