import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { styles as buttons } from "../bot-extras/fields";
import { styles } from "../styles";
import type { BotsHandoffCardModel } from "./handoff";

/** Under a hand-off: who has the work now, what it is, and the way to their chat. */
export function BotsHandoffCard({
  card,
  open,
}: {
  card: BotsHandoffCardModel;
  open(route: string): void;
}) {
  const { t } = useTranslation();
  const name = card.name || t("botExtras.handoff.otherBot");
  const press = useCallback(() => {
    if (card.route) open(card.route);
  }, [card.route, open]);
  return (
    <View style={styles.section} testID="bot-handoff-card">
      <Text style={styles.text}>{t(`botExtras.handoff.${card.state}`, { name })}</Text>
      <Text style={styles.muted} numberOfLines={3}>
        {card.task}
      </Text>
      <View style={buttons.actions}>
        {card.route && (
          <Button variant="outline" size="sm" onPress={press} testID="bot-handoff-open">
            {t("botExtras.handoff.open")}
          </Button>
        )}
      </View>
    </View>
  );
}
