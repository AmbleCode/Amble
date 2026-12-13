import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Image, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { usePhoneDataConfirmStore, type PendingPrompt } from "./confirm-store";

/** Asks the person to allow one change. Closing it means no. */
export function PhoneDataConfirmSheet() {
  const prompt = usePhoneDataConfirmStore((state) => state.pending[0]);
  return prompt ? <Card key={prompt.id} prompt={prompt} /> : null;
}

function Card({ prompt }: { prompt: PendingPrompt }) {
  const { t } = useTranslation();
  const allow = useCallback(() => prompt.answer(true), [prompt]);
  const deny = useCallback(() => prompt.answer(false), [prompt]);
  const header = useMemo<SheetHeader>(() => ({ title: t("phoneData.confirm.title") }), [t]);
  const image = useMemo(() => ({ uri: prompt.imageUri }), [prompt.imageUri]);
  return (
    <AdaptiveModalSheet visible header={header} onClose={deny} testID="phone-data-confirm">
      <View style={styles.body}>
        <Text style={settingsStyles.rowTitle}>
          {t(`phoneData.ops.${prompt.op.replace(".", "_")}`)}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {t("phoneData.confirm.from", {
            agent: prompt.agentTitle ?? t("phoneData.confirm.agent"),
            computer: prompt.computer,
          })}
        </Text>
        {prompt.imageUri ? (
          <Image source={image} style={styles.image} resizeMode="contain" />
        ) : null}
        {prompt.lines.map((line) => (
          <Text key={line} style={styles.line}>
            {line}
          </Text>
        ))}
        {prompt.reason ? <Text style={settingsStyles.rowHint}>{prompt.reason}</Text> : null}
        <View style={styles.actions}>
          <Button variant="outline" onPress={deny}>
            {t("phoneData.confirm.deny")}
          </Button>
          <Button onPress={allow}>{t("phoneData.confirm.allow")}</Button>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3] },
  line: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  image: { width: "100%", height: 240 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[3] },
}));
