import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { settingsStyles } from "@/styles/settings";
import { authorizedSpaceIdsOf, buildDotContext, effectiveBotsPolicy } from "../model";
import type { Dot, DotsData } from "../model";
import { teamInstructionsFor } from "./additions";
import { styles } from "./fields";
import { useBotExtras } from "./store";

const SNAP_POINTS = ["90%"];
const CAPABILITIES = ["research", "memory", "connectedApps", "learning"] as const;

/** The plain limits of this Bot, from its saved settings. */
export function botLimits(
  data: Pick<DotsData, "policy">,
  dot: Dot,
): Array<
  "research" | "memory" | "connectedApps" | "learning" | "spaces" | "computer" | "approvals"
> {
  const policy = effectiveBotsPolicy(data, dot);
  return [
    ...CAPABILITIES.filter((key) => !policy[key]),
    ...(authorizedSpaceIdsOf(dot).length === 0 ? (["spaces"] as const) : []),
    ...(dot.computerBinding?.source ? [] : (["computer"] as const)),
    "approvals",
  ];
}

/** What a new chat with this Bot is told, and what the Bot cannot do. Read only. */
export function ToldSheet({ data, dot, onClose }: { data: DotsData; dot: Dot; onClose(): void }) {
  const { t } = useTranslation();
  const extras = useBotExtras();
  const text = [
    buildDotContext(dot, null, undefined, { allowUnnamed: true }),
    teamInstructionsFor(extras, data, dot.id),
  ]
    .filter(Boolean)
    .join("\n\n");
  const playbooks = extras.playbooks[dot.id] ?? [];
  const header = useMemo(() => ({ title: t("botExtras.told.title") }), [t]);
  return (
    <AdaptiveModalSheet
      visible
      header={header}
      onClose={onClose}
      snapPoints={SNAP_POINTS}
      testID="bot-told-sheet"
    >
      <View style={styles.body}>
        <Text style={styles.note}>{t("botExtras.told.info")}</Text>
        <View style={[settingsStyles.card, box.text]}>
          <Text style={styles.mono} selectable testID="bot-told-text">
            {text || t("botExtras.told.nothing")}
          </Text>
        </View>
        {/* About four characters to a token. */}
        <Text style={styles.note}>
          {t("botExtras.told.size", { tokens: Math.ceil(text.length / 4) })}
        </Text>
        {playbooks.length > 0 && (
          <Text style={styles.note}>
            {t("botExtras.told.playbooks", {
              names: playbooks.map((entry) => entry.name).join(", "),
            })}
          </Text>
        )}
        <Text style={styles.label}>{t("botExtras.told.limitsTitle")}</Text>
        {botLimits(data, dot).map((key) => (
          <Text key={key} style={styles.note}>
            {`• ${t(`botExtras.told.limit.${key}`)}`}
          </Text>
        ))}
      </View>
    </AdaptiveModalSheet>
  );
}

const box = StyleSheet.create((theme) => ({ text: { padding: theme.spacing[3] } }));
