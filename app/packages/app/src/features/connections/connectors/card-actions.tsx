import { View, Text } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import Info from "lucide-react-native/icons/info";
import { useCallback } from "react";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Theme } from "@/styles/theme";
import { openExternalUrl } from "@/utils/open-external-url";
import { connectorText } from "./model";

/** A square this wide is the touch target of each button. */
export const CARD_ACTION_SIZE = 44;

const ThemedHelp = withUnistyles(CircleHelp);
const ThemedInfo = withUnistyles(Info);
const iconProps = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foregroundMuted,
});

function ActionButton({
  icon: Icon,
  label,
  tooltip,
  onPress,
  testID,
}: {
  icon: typeof ThemedHelp;
  /** Names the app, for screen readers. */
  label: string;
  tooltip: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          testID={testID}
          style={styles.button}
        >
          <Icon uniProps={iconProps} />
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="top">
        <Text style={styles.tooltip}>{tooltip}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * A connection card's corner: "i" for what agents get from it, then "?" for its setup guide.
 * Each shows only when there is something behind it. Keep it outside any pressable card, so
 * pressing one never also opens the card.
 */
export function ConnectionCardActions({
  name,
  guideUrl,
  onShowTools,
  testIDPrefix,
}: {
  name: string;
  guideUrl: string | null;
  onShowTools?: () => void;
  testIDPrefix: string;
}) {
  const { t } = useTranslation();
  const openGuide = useCallback(() => {
    if (guideUrl) void openExternalUrl(guideUrl);
  }, [guideUrl]);
  if (!guideUrl && !onShowTools) return null;
  return (
    <View style={styles.row}>
      {onShowTools ? (
        <ActionButton
          icon={ThemedInfo}
          label={connectorText(t, "toolsButton", { name })}
          tooltip={connectorText(t, "openAgentTools")}
          onPress={onShowTools}
          testID={`${testIDPrefix}-tools`}
        />
      ) : null}
      {guideUrl ? (
        <ActionButton
          icon={ThemedHelp}
          label={t("settings.integrations.connection.openSetupGuide", { provider: name })}
          tooltip={t("settings.integrations.connection.setupGuide")}
          onPress={openGuide}
          testID={`${testIDPrefix}-guide`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row" },
  button: {
    width: CARD_ACTION_SIZE,
    height: CARD_ACTION_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  tooltip: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
