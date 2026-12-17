import { useTranslation } from "react-i18next";
import { View, Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";

/**
 * The row of likely next messages above the composer, after Hermes Conduit's suggested replies.
 * A tap sends the message; a long press puts it in the draft to edit first.
 */
export function SuggestedRepliesRow({
  replies,
  onSend,
  onEdit,
}: {
  replies: readonly string[];
  onSend: (text: string) => void;
  onEdit: (text: string) => void;
}) {
  const { t } = useTranslation();
  if (replies.length === 0) return null;
  return (
    <View
      style={styles.row}
      testID="suggested-replies"
      accessibilityRole="toolbar"
      accessibilityLabel={t("suggestedReplies.title")}
    >
      {replies.map((reply) => (
        <Pressable
          key={reply}
          accessibilityRole="button"
          accessibilityLabel={t("suggestedReplies.send", { reply })}
          accessibilityHint={t("suggestedReplies.editHint")}
          onPress={() => onSend(reply)}
          onLongPress={() => onEdit(reply)}
          style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
          testID="suggested-reply"
        >
          <Text style={styles.text} numberOfLines={2}>
            {reply}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function SuggestedRepliesSetting() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  return (
    <SettingsSwitch
      testID="chat-suggested-replies"
      label={t("suggestedReplies.setting")}
      hint={t("suggestedReplies.hint")}
      value={settings.suggestedRepliesEnabled}
      onValueChange={(suggestedRepliesEnabled) => void updateSettings({ suggestedRepliesEnabled })}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[2],
  },
  chip: {
    maxWidth: "100%",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface2,
  },
  chipPressed: { opacity: 0.75 },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
