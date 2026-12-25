import { Text } from "react-native";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIconButtonChromeStyle } from "@/components/ui/icon-button-chrome";
import type { Theme } from "@/styles/theme";

const HelpIcon = withUnistyles(CircleHelp);
const iconProps = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
});

export function InstallationHelp({ onPress }: { onPress: () => void }) {
  const buttonStyle = useIconButtonChromeStyle({ size: "small" });
  return (
    <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger
        onPress={onPress}
        hitSlop={8}
        style={buttonStyle}
        accessibilityRole="button"
        accessibilityLabel="Installation instructions"
        testID="provider-installation-help"
      >
        <HelpIcon uniProps={iconProps} />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end">
        <Text style={styles.tooltip}>Installation instructions</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  tooltip: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
