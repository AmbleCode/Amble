import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";

/** Eligibility only. Opening never reads file contents or asks the host to capture/restore. */
export function CheckpointCoverageStatus() {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  return (
    <View style={styles.group} testID="checkpoint-coverage-status">
      <Button
        variant="ghost"
        size={compact ? "md" : "sm"}
        onPress={toggle}
        accessibilityState={accessibilityState}
        testID="checkpoint-coverage-toggle"
      >
        {t("contextControls.coverage")}
      </Button>
      {expanded ? (
        <View style={styles.group}>
          <Text style={styles.text}>{t("contextControls.messageCoverage")}</Text>
          <Text style={styles.text}>{t("contextControls.notCovered")}</Text>
          <Text style={styles.text}>{t("contextControls.editorCoverage")}</Text>
          <Text style={styles.text}>{t("contextControls.protection")}</Text>
          <Text style={styles.text}>{t("contextControls.limits")}</Text>
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  group: { minWidth: 0, gap: theme.spacing[2] },
  text: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.4,
  },
}));
