import { useCallback, useMemo } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { createControlGeometry } from "@/components/ui/control-geometry";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";

export type ConversationImportSource = "provider" | "archived" | "conversation";
export function ImportSessionSources({
  enabled,
  showArchived,
  showConversation,
  source,
  pending,
  onChange,
}: {
  enabled: boolean;
  showArchived: boolean;
  showConversation: boolean;
  source: ConversationImportSource;
  pending: boolean;
  onChange: (source: ConversationImportSource) => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const options = useMemo(
    () => [
      {
        value: "provider" as const,
        label: t("importSession.providerSessions"),
        testID: "import-session-provider-tab",
        disabled: pending,
      },
      ...(showArchived
        ? [
            {
              value: "archived" as const,
              label: t("importSession.archived.title"),
              testID: "import-session-archived-tab",
              disabled: pending,
            },
          ]
        : []),
      ...(showConversation
        ? [
            {
              value: "conversation" as const,
              label: t("importSession.handoff.title"),
              testID: "import-session-conversation-tab",
              disabled: pending,
            },
          ]
        : []),
    ],
    [pending, showArchived, showConversation, t],
  );
  if (!enabled) return null;
  return (
    <View style={styles.tray} testID="import-session-sources">
      {options.map((option) => (
        <SourceSegment
          key={option.value}
          option={option}
          compact={compact}
          selected={source === option.value}
          onChange={onChange}
        />
      ))}
    </View>
  );
}

/**
 * The sheet's own segment: the background alone marks the selection, so every label keeps one
 * weight, and on a phone a segment takes room by its label so all three fit at 320 px.
 */
function SourceSegment({
  option,
  compact,
  selected,
  onChange,
}: {
  option: { value: ConversationImportSource; label: string; disabled: boolean; testID: string };
  compact: boolean;
  selected: boolean;
  onChange: (source: ConversationImportSource) => void;
}) {
  const choose = useCallback(() => onChange(option.value), [onChange, option.value]);
  const accessibilityState = useMemo(
    () => ({ selected, disabled: option.disabled }),
    [selected, option.disabled],
  );
  const segmentStyle = useCallback(
    ({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.segment,
      compact ? styles.segmentByLabel : styles.segmentEqual,
      Boolean(hovered) && !selected && styles.segmentHovered,
      selected && styles.segmentSelected,
      option.disabled && styles.segmentDisabled,
    ],
    [compact, selected, option.disabled],
  );
  const labelStyle = useMemo(
    () => [styles.label, compact && styles.labelCompact, selected && styles.labelSelected],
    [compact, selected],
  );
  return (
    <PressHighlight
      highlightStyle={styles.segmentSelected}
      onPress={choose}
      disabled={option.disabled}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      aria-selected={selected}
      style={segmentStyle}
      testID={option.testID}
    >
      <Text style={labelStyle} numberOfLines={2}>
        {option.label}
      </Text>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => {
  const geometry = createControlGeometry(theme);
  return {
    tray: {
      ...geometry.groupedSegmentedContainer,
      flexDirection: "row",
      alignItems: "stretch",
      backgroundColor: theme.colors.surface2,
    },
    segment: {
      minHeight: geometry.groupedSegmentedSegmentMd.minHeight,
      minWidth: 0,
      flexShrink: 1,
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: theme.spacing[1],
      borderRadius: theme.borderRadius.md,
    },
    segmentEqual: { flexBasis: 0 },
    segmentByLabel: { flexBasis: "auto" },
    segmentHovered: { backgroundColor: theme.colors.interactionHighlight },
    segmentSelected: { backgroundColor: theme.colors.surface3 },
    segmentDisabled: { opacity: theme.opacity[50] },
    label: {
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.base,
      textAlign: "center",
    },
    labelCompact: { fontSize: theme.fontSize.sm },
    labelSelected: { color: theme.colors.foreground },
  };
});
