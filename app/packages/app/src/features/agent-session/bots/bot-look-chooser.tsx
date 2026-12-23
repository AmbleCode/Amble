import { useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Bot from "lucide-react-native/icons/bot";
import Circle from "lucide-react-native/icons/circle";
import { useTranslation } from "react-i18next";
import { ChoiceCard } from "@/components/ui/choice-card";
import { useBotLook, useLookPreference } from "@/features/agent-session/bots/pets";

/**
 * The global look: how every Bot is drawn for this computer (Each Bot, or Ball). It lives in Bots
 * settings because it is one choice for all Bots, unlike each Bot's own look, which belongs to that
 * Bot. The computer stores it, so every device paired with that computer shows the same look.
 * Choosing writes through the `LookPreference` only; a saved id this build does not draw is shown
 * as Each Bot and stays as saved until the person picks one.
 */
export function BotLookChooser() {
  const { t } = useTranslation();
  const look = useBotLook();
  const preference = useLookPreference();
  const chooseEach = useCallback(() => preference.set("pet"), [preference]);
  const chooseBall = useCallback(() => preference.set("orb"), [preference]);
  return (
    <View style={styles.root} testID="bot-look-chooser">
      <Text accessibilityRole="header" style={styles.title}>
        {t("How Bots look")}
      </Text>
      <Text style={styles.hint}>
        {t("One setting for every Bot on this device. Each Bot keeps its own ball or pet.")}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.choices}>
        <ChoiceCard
          title={t("Each Bot")}
          description={t("Each Bot shows its own ball or pet.")}
          Icon={Bot}
          selected={look.id === "pet"}
          onPress={chooseEach}
          testID="bot-look-pet"
        />
        <ChoiceCard
          title={t("Ball")}
          description={t("Every Bot shows its ball.")}
          Icon={Circle}
          selected={look.id === "orb"}
          onPress={chooseBall}
          testID="bot-look-orb"
        />
      </View>
      {look.raw !== null && !look.drawn ? (
        <Text style={styles.hint} testID="bot-look-unknown">
          {t(
            "A look saved by another version of Amble is not available here. Each Bot shows its own look until you choose one.",
          )}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  choices: { gap: theme.spacing[2] },
}));
