import type { AgentMetric } from "@getpaseo/protocol/agent-types";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { replyTokensPerSecond } from "./model";
import { useReplySpeedStore } from "./store";

/**
 * "~42 tok/s" under a finished reply, while this device has Reply speed on and the host measured the
 * turn. Otherwise it draws nothing.
 */
export function ReplySpeedLabel({ metrics }: { metrics: readonly AgentMetric[] | undefined }) {
  const { t } = useTranslation();
  const shown = useReplySpeedStore((state) => state.shown);
  const rate = shown ? replyTokensPerSecond(metrics) : null;
  if (rate === null) return null;
  return (
    <Text
      style={styles.rate}
      accessibilityLabel={t("replySpeed.spoken", { rate })}
      testID="reply-speed"
    >
      {t("replySpeed.value", { rate })}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  rate: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
