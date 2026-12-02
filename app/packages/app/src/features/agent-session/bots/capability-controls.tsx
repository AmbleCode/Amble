import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { emptyBotsPolicy, SONG_CAPABILITIES, type Dot, type DotsData } from "./model";
import { useChordsStyles } from "./styles";

/** The capability switches need only to save the device document. */
export interface BotsPolicyActions {
  change(update: (data: DotsData) => DotsData): boolean;
  policyReady?: boolean;
}

function capabilityHelp(ready: boolean | undefined, specialist: boolean): string {
  if (!ready)
    return "Capability defaults are unavailable until the durable chat handoff is ready. Saved choices are retained.";
  return specialist
    ? "Applies to this bot's new chats. Bots defaults also apply."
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
  key: (typeof SONG_CAPABILITIES)[number],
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
    () => new Map(SONG_CAPABILITIES.map((key) => [key, capabilityChange(actions, dot, key)])),
    [actions, dot],
  );
  return (
    <View style={styles.section}>
      {!dot && heading && <Text style={styles.title}>{t("Capabilities")}</Text>}
      {SONG_CAPABILITIES.map((key) => (
        <View key={key} style={styles.between}>
          <Text style={styles.text}>{t(capabilityLabels[key])}</Text>
          <Switch
            accessibilityLabel={t(`${dot ? "Specialist" : "Bots"} ${capabilityLabels[key]}`)}
            value={policy[key]}
            disabled={!actions.policyReady}
            onValueChange={capabilityHandlers.get(key)}
          />
        </View>
      ))}
      <Text style={styles.muted}>{t(capabilityHelp(actions.policyReady, Boolean(dot)))}</Text>
    </View>
  );
}
