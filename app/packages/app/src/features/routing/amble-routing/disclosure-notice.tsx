import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";

/**
 * The owner's notice about who Amble Routing is for. It is always shown above the list: no
 * collapse, dismiss or tooltip. It is a note, not an alert, because nothing has gone wrong.
 * The text lives in `amble-routing-disclosure.ts` with the other disclosure strings.
 */
export function DisclosureNotice() {
  const { t } = useTranslation();
  return (
    <View style={styles.notice} role="note" testID="amble-routing-notice">
      <Text style={styles.text}>{t("ambleRouting.disclosure.notice")}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  notice: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
