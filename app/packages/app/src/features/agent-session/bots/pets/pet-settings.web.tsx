import { useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Minus, Plus } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { canPopOutPet } from "./overlay/bridge";
import { usePetDesktopProblems } from "./overlay/pet-desktop-problems";
import { usePetPrefsStore } from "./pet-prefs-store";
import { usePet } from "./use-pet";
import { PET_SCALE_MAX, PET_SCALE_MIN, PET_SCALE_STEP } from "./pet-state";

/**
 * Floating-pet controls, shown in a bot's settings once it has an animated pet. They are
 * device-local and cosmetic: nothing here reaches the host, the agent or another device.
 */
export function PetSettings({ choice, botId }: { choice: string | undefined; botId: string }) {
  const { t } = useTranslation();
  const floating = usePetPrefsStore((s) => s.floating);
  const pinned = usePetPrefsStore((s) => botId in s.pinned);
  const setPinned = usePetPrefsStore((s) => s.setPinned);
  const pin = useCallback((value: boolean) => setPinned(botId, value), [botId, setPinned]);
  const problem = usePetDesktopProblems((s) => s.problems[botId] ?? null);
  const roam = usePetPrefsStore((s) => s.roam);
  const scale = usePetPrefsStore((s) => s.scale);
  const setFloating = usePetPrefsStore((s) => s.setFloating);
  const setRoam = usePetPrefsStore((s) => s.setRoam);
  const setScale = usePetPrefsStore((s) => s.setScale);
  const pet = usePet(choice);
  const grow = useCallback(() => setScale(scale + PET_SCALE_STEP), [scale, setScale]);
  const shrink = useCallback(() => setScale(scale - PET_SCALE_STEP), [scale, setScale]);
  if (!pet) return null;
  return (
    <View style={styles.root} testID="song-pet-settings">
      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.title}>{t("Show pet beside the chat")}</Text>
          <Text style={styles.hint}>
            {t("It floats over Bots on this device and reacts to what this bot is doing.")}
          </Text>
        </View>
        <Switch
          accessibilityLabel={t("Show pet beside the chat")}
          value={floating}
          onValueChange={setFloating}
          testID="song-pet-floating"
        />
      </View>
      {canPopOutPet() && pet ? (
        <View style={styles.row}>
          <View style={styles.text}>
            <Text style={styles.title}>{t("Show pet on the desktop")}</Text>
            <Text style={styles.hint}>
              {t(
                "It moves to its own window above your other apps. Double-click it to hide or show Amble.",
              )}
            </Text>
          </View>
          <Switch
            accessibilityLabel={t("Show pet on the desktop")}
            value={pinned}
            onValueChange={pin}
            testID="song-pet-popped"
          />
        </View>
      ) : null}
      {canPopOutPet() && pinned && problem ? (
        <Text style={styles.problem} testID="song-pet-desktop-problem" accessibilityRole="alert">
          {t(
            "This pet's picture could not be read, so it is not on the desktop and stays beside the chat. Turn the switch off and on to try again, or import the pet again.",
          )}{" "}
          ({problem})
        </Text>
      ) : null}
      {floating || pinned ? (
        <>
          <View style={styles.row}>
            <View style={styles.text}>
              <Text style={styles.title}>{t("Let it wander")}</Text>
              <Text style={styles.hint}>
                {t("It walks along the bottom while the bot is idle.")}
              </Text>
            </View>
            <Switch
              accessibilityLabel={t("Let it wander")}
              value={roam}
              onValueChange={setRoam}
              testID="song-pet-roam"
            />
          </View>
          <View style={styles.row}>
            <View style={styles.text}>
              <Text style={styles.title}>{t("Size")}</Text>
              <Text style={styles.hint}>{t("Hold Alt and scroll over the pet to resize it.")}</Text>
            </View>
            <View style={styles.stepper}>
              <Button
                variant="outline"
                size="sm"
                leftIcon={Minus}
                accessibilityLabel={t("Smaller")}
                disabled={scale <= PET_SCALE_MIN}
                onPress={shrink}
                testID="song-pet-smaller"
              />
              <Text style={styles.value} testID="song-pet-size">
                {Math.round(scale * 100)}%
              </Text>
              <Button
                variant="outline"
                size="sm"
                leftIcon={Plus}
                accessibilityLabel={t("Larger")}
                disabled={scale >= PET_SCALE_MAX}
                onPress={grow}
                testID="song-pet-larger"
              />
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3], paddingVertical: theme.spacing[2] },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  text: { flex: 1, gap: theme.spacing[1] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  problem: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  stepper: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  value: {
    minWidth: 44,
    textAlign: "center",
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
