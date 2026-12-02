import { useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Bot, Circle } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ChoiceCard } from "@/components/ui/choice-card";
import { useBotLook, useLookPreference } from "@/features/agent-session/bots/pets";

/**
 * The global look: how every Bot is drawn for this computer (Pet or Orb). It lives in Bots settings
 * because it is one choice for all Bots, unlike the floating-pet switches, which belong to a Bot's
 * own pet. The computer stores it, so every device paired with that computer shows the same look.
 * Choosing writes through the `LookPreference` only; a saved id this build does not draw is shown
 * as Pet and stays as saved until the person picks one.
 */
export function BotLookChooser() {
  const { t } = useTranslation();
  const look = useBotLook();
  const preference = useLookPreference();
  const choosePet = useCallback(() => preference.set("pet"), [preference]);
  const chooseOrb = useCallback(() => preference.set("orb"), [preference]);
  return (
    <View style={styles.root} testID="song-look-chooser">
      <Text accessibilityRole="header" style={styles.title}>
        {t("botsPets.look.title", { defaultValue: "How Bots look" })}
      </Text>
      <Text style={styles.hint}>
        {t("botsPets.look.hint", {
          defaultValue:
            "One look for every Bot on this computer. A Bot keeps its own pet and picks it back up when the look is Pet.",
        })}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.choices}>
        <ChoiceCard
          title={t("botsPets.look.pet", { defaultValue: "Pet" })}
          description={t("botsPets.look.petHint", {
            defaultValue: "Each Bot shows its pet or character.",
          })}
          Icon={Bot}
          selected={look.id === "pet"}
          onPress={choosePet}
          testID="song-look-pet"
        />
        <ChoiceCard
          title={t("botsPets.look.orb", { defaultValue: "Orb" })}
          description={t("botsPets.look.orbHint", {
            defaultValue: "Each Bot shows a coloured orb that stays the same for that Bot.",
          })}
          Icon={Circle}
          selected={look.id === "orb"}
          onPress={chooseOrb}
          testID="song-look-orb"
        />
      </View>
      {look.raw !== null && !look.drawn ? (
        <Text style={styles.hint} testID="song-look-unknown">
          {t("botsPets.look.unknown", {
            defaultValue:
              "A look saved by another version of Amble is not available here. Bots show as Pet until you choose one.",
          })}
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
