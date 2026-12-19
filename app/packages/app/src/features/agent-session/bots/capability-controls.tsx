import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { PaneNote } from "./settings/pane-fields";
import { emptyBotsPolicy, BOT_CAPABILITIES, type Dot, type DotsData } from "./model";
import { useChordsStyles } from "./styles";

/** The capability switches need only to save the device document. */
export interface BotsPolicyActions {
  change(update: (data: DotsData) => DotsData): boolean;
  policyReady?: boolean;
}

function capabilityHelp(ready: boolean | undefined, specialist: boolean): string {
  if (!ready) return "Not available yet. Choices are kept.";
  return specialist
    ? "Applies to this bot's chats in its Spaces. Connected apps start with a new chat. Bots defaults also apply."
    : "Defaults for new bots. Each bot can be stricter.";
}
const capabilityLabels = {
  research: "Public research",
  memory: "Memories",
  connectedApps: "Connected apps",
  learning: "Learning proposals",
} as const;
function capabilityChange(
  actions: BotsPolicyActions,
  dot: Dot | undefined,
  key: (typeof BOT_CAPABILITIES)[number],
) {
  return (enabled: boolean) =>
    actions.change((current) =>
      dot
        ? {
            ...current,
            dots: current.dots.map((item) =>
              item.id === dot.id
                ? { ...item, policy: { ...(item.policy ?? emptyBotsPolicy()), [key]: enabled } }
                : item,
            ),
          }
        : { ...current, policy: { ...(current.policy ?? emptyBotsPolicy()), [key]: enabled } },
    );
}

export function BotsPolicyControls({
  data,
  actions,
  dot,
  heading = true,
}: {
  data: DotsData;
  actions: BotsPolicyActions;
  dot?: Dot;
  /** Off where the surrounding section already names these switches. */
  heading?: boolean;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const policy = (dot ? dot.policy : data.policy) ?? emptyBotsPolicy();
  const capabilityHandlers = useMemo(
    () => new Map(BOT_CAPABILITIES.map((key) => [key, capabilityChange(actions, dot, key)])),
    [actions, dot],
  );
  return (
    <View style={styles.section}>
      {!dot && heading && <Text style={styles.title}>{t("Capabilities")}</Text>}
      <SettingsCard>
        {BOT_CAPABILITIES.map((key) => (
          <SettingsRow key={key} label={t(capabilityLabels[key])}>
            <Switch
              accessibilityLabel={t(`${dot ? "Specialist" : "Bots"} ${capabilityLabels[key]}`)}
              value={policy[key]}
              disabled={!actions.policyReady}
              onValueChange={capabilityHandlers.get(key)}
            />
          </SettingsRow>
        ))}
        <PaneNote>{t(capabilityHelp(actions.policyReady, Boolean(dot)))}</PaneNote>
      </SettingsCard>
    </View>
  );
}
