// The "Join a shared chat" choice in Add computer, where the six-digit access code box was.
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import MessageSquare from "lucide-react-native/icons/message-square";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { Theme } from "@/styles/theme";

const ThemedMessage = withUnistyles(MessageSquare);
const iconColor = (theme: Theme) => ({ color: theme.colors.foreground });

export function JoinSharedChatOption({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <PressHighlight
      style={styles.option}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("sharedChat.joinOption")}
      testID="add-host-method-shared-chat"
    >
      <ThemedMessage size={18} uniProps={iconColor} />
      <View style={styles.body}>
        <Text style={styles.title}>{t("sharedChat.joinOption")}</Text>
        <Text style={styles.hint}>{t("sharedChat.joinOptionHint")}</Text>
      </View>
    </PressHighlight>
  );
}

// The same shape as the sheet's other choices.
const styles = StyleSheet.create((theme) => ({
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[4],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  body: { flex: 1 },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing[1],
  },
}));
