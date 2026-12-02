import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";

export type ConversationImportSource = "apps" | "provider" | "archived" | "conversation";
export function ImportSessionSources({
  enabled,
  showApps = false,
  showArchived,
  showConversation,
  source,
  pending,
  onChange,
}: {
  enabled: boolean;
  /** Adds the automatic app history tab in front of individual provider sessions. */
  showApps?: boolean;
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
      ...(showApps
        ? [
            {
              value: "apps" as const,
              label: t("importSession.apps.title"),
              testID: "import-session-apps-tab",
              disabled: pending,
            },
          ]
        : []),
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
    [pending, showApps, showArchived, showConversation, t],
  );
  if (!enabled) return null;
  if (compact)
    return (
      <View style={styles.compact} testID="import-session-sources">
        {options.map((option) => (
          <SourceButton
            key={option.value}
            option={option}
            selected={source === option.value}
            onChange={onChange}
          />
        ))}
      </View>
    );
  return (
    <SegmentedControl
      options={options}
      value={source}
      onValueChange={onChange}
      size="sm"
      style={styles.options}
      testID="import-session-sources"
    />
  );
}

function SourceButton({
  option,
  selected,
  onChange,
}: {
  option: { value: ConversationImportSource; label: string; disabled: boolean; testID: string };
  selected: boolean;
  onChange: (source: ConversationImportSource) => void;
}) {
  const choose = useCallback(() => onChange(option.value), [onChange, option.value]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      variant={selected ? "secondary" : "ghost"}
      size="md"
      onPress={choose}
      disabled={option.disabled}
      accessibilityState={accessibilityState}
      testID={option.testID}
    >
      {option.label}
    </Button>
  );
}
const styles = StyleSheet.create((theme) => ({
  options: { justifyContent: "center" },
  compact: { gap: theme.spacing[1], alignItems: "center" },
}));
