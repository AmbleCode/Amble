import { useCallback, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { dotsRepository } from "../device-store";
import { styles as buttons } from "../bot-extras/fields";
import { styles } from "../styles";
import type { BotsInstructionsSuggestion } from "./instructions";

/**
 * A Bot's suggested instructions. Nothing changes until the person presses Use; the words they
 * replace are kept under the Bot's earlier versions.
 */
export function BotsInstructionsCard({
  dotId,
  suggestion,
}: {
  dotId: string;
  suggestion: BotsInstructionsSuggestion;
}) {
  const { t } = useTranslation();
  const snapshot = useSyncExternalStore(
    dotsRepository.subscribe,
    dotsRepository.getSnapshot,
    dotsRepository.getSnapshot,
  );
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const dot = snapshot.data.dots.find((entry) => entry.id === dotId);
  const used = dot?.instructions === suggestion.instructions;
  const use = useCallback(() => {
    dotsRepository.change((current) => ({
      ...current,
      dots: current.dots.map((entry) =>
        entry.id === dotId ? { ...entry, instructions: suggestion.instructions } : entry,
      ),
    }));
  }, [dotId, suggestion.instructions]);
  if (!dot) return null;
  return (
    <View style={styles.section} testID="bot-instructions-card">
      <Text style={styles.text}>{t("botExtras.suggestion.title")}</Text>
      <Text style={styles.muted}>{suggestion.reason}</Text>
      {open && (
        <>
          <Text style={styles.muted}>{t("botExtras.suggestion.now")}</Text>
          <Text style={styles.text}>
            {dot.instructions || t("botExtras.history.noInstructions")}
          </Text>
          <Text style={styles.muted}>{t("botExtras.suggestion.next")}</Text>
          <Text style={styles.text} testID="bot-instructions-next">
            {suggestion.instructions}
          </Text>
        </>
      )}
      <View style={buttons.actions}>
        <Button variant="ghost" size="sm" onPress={toggle} testID="bot-instructions-compare">
          {open ? t("botExtras.suggestion.hide") : t("botExtras.suggestion.compare")}
        </Button>
        {used ? (
          <Text style={styles.muted}>{t("botExtras.suggestion.used")}</Text>
        ) : (
          <Button variant="outline" size="sm" onPress={use} testID="bot-instructions-use">
            {t("botExtras.suggestion.use")}
          </Button>
        )}
      </View>
    </View>
  );
}
