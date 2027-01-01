import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { Dot, DotChat } from "../model";
import { instructionsChangedSince } from "./drift";
import { styles } from "./fields";
import { useBotExtras } from "./store";

export function DriftNotice({ startNewChat }: { startNewChat(): void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.actions} testID="bot-instructions-changed">
      <Text style={styles.note}>{t("botExtras.drift.note")}</Text>
      <Button size="sm" variant="ghost" onPress={startNewChat}>
        {t("botExtras.drift.newChat")}
      </Button>
    </View>
  );
}

/** The chat header's notice, or nothing when the chat's Bot still says what it said. */
export function useDriftNotice(dot: Dot, chat: DotChat | null, startNewChat: () => void) {
  const drifted = instructionsChangedSince(useBotExtras(), dot, chat);
  return useMemo(
    () => (drifted ? <DriftNotice startNewChat={startNewChat} /> : undefined),
    [drifted, startNewChat],
  );
}
