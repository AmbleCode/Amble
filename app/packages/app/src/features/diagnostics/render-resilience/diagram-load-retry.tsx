import { useCallback, useState } from "react";
import { Text } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";

/** Tracks a diagram runtime that failed to load and lets the reader try again. */
export function useDiagramLoadRetry() {
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const onLoadFailed = useCallback(() => setLoadFailed(true), []);
  const retry = useCallback(() => {
    setLoadFailed(false);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);
  return { loadFailed, loadAttempt, onLoadFailed, retry };
}

export function DiagramRetryButton({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityLabel={t("common.actions.retry")}
      accessibilityRole="button"
      onPress={onRetry}
      style={styles.button}
    >
      <Text>{t("common.actions.retry")}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  button: {
    position: "absolute",
    top: theme.spacing[2],
    right: theme.spacing[2],
    padding: theme.spacing[1],
  },
}));
