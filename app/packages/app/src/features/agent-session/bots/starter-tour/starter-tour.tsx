import { memo, useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { PressHighlight } from "@/components/ui/press-highlight";
import { STARTER_SUGGESTIONS, type StarterSuggestion } from "./model";

const Starter = memo(function Starter({
  suggestion,
  disabled,
  pick,
}: {
  suggestion: StarterSuggestion;
  disabled: boolean;
  pick(message: string): void;
}) {
  const { t } = useTranslation();
  const title = t(suggestion.title);
  const state = useMemo(() => ({ disabled }), [disabled]);
  const press = useCallback(() => pick(t(suggestion.message)), [pick, t, suggestion.message]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={t("Start with: {{title}}", { title })}
      accessibilityState={state}
      disabled={disabled}
      onPress={press}
      style={styles.chip}
      testID={`bot-starter-${suggestion.id}`}
    >
      <Text style={styles.label} numberOfLines={1}>
        {title}
      </Text>
    </PressHighlight>
  );
});

/**
 * Starter tasks centered above a new Bot's composer. Choosing one puts the request in the composer; nothing
 * is sent until the person sends it.
 */
export function StarterTour({
  disabled,
  pick,
}: {
  disabled: boolean;
  pick(message: string): void;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={t("Starter tasks")}
      style={styles.list}
      testID="bot-starter-tour"
    >
      {STARTER_SUGGESTIONS.map((suggestion) => (
        <Starter key={suggestion.id} suggestion={suggestion} disabled={disabled} pick={pick} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignSelf: "center",
    gap: theme.spacing[1],
    paddingBottom: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
  },
  chip: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  label: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
