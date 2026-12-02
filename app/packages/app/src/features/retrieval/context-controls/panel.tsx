import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { contextControlAvailability } from "./model";

export interface ContextControlsPanelProps {
  availability: ReturnType<typeof contextControlAvailability>;
  pending: boolean;
  onCompact: () => void;
}

export function ContextControlsPanel(props: ContextControlsPanelProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  return (
    <View style={styles.group} testID="context-controls">
      <Button
        variant="outline"
        size={compact ? "md" : "sm"}
        onPress={props.onCompact}
        disabled={props.pending || props.availability.compact !== null}
        testID="context-controls-compact"
      >
        {t("contextControls.compact")}
      </Button>
      {props.availability.compact ? (
        <Text style={styles.detail} testID="context-controls-compact-state">
          {t(`contextControls.${props.availability.compact}`)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { gap: theme.spacing[2], minWidth: 0 },
  detail: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.4,
  },
}));
