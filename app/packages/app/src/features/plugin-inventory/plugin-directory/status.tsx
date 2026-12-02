import { Text } from "react-native";
import { Check, CircleHelp, TriangleAlert } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { directoryCompatibility, type PluginDirectoryEntry } from "./model";

const ThemedCheck = withUnistyles(Check);
const ThemedQuestion = withUnistyles(CircleHelp);
const ThemedWarning = withUnistyles(TriangleAlert);
const successColor = (theme: Theme) => ({ color: theme.colors.statusSuccess });
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const warningColor = (theme: Theme) => ({ color: theme.colors.statusWarning });

function SmokeGlyph() {
  return <ThemedCheck size={ICON_SIZE.md} uniProps={successColor} />;
}
function UnknownGlyph() {
  return <ThemedQuestion size={ICON_SIZE.md} uniProps={mutedColor} />;
}
function WarningGlyph() {
  return <ThemedWarning size={ICON_SIZE.md} uniProps={warningColor} />;
}

/** Tooltip owns hover/focus and compact/native press; Button owns focus geometry. */
export function DirectoryStatus({ entry }: { entry: PluginDirectoryEntry }) {
  const compact = useIsCompactFormFactor();
  const compatibility = directoryCompatibility(entry);
  let glyph = UnknownGlyph;
  if (compatibility.variant === "success") glyph = SmokeGlyph;
  if (compatibility.variant === "warning") glyph = WarningGlyph;
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          leftIcon={glyph}
          accessibilityLabel={`${entry.name}: ${compatibility.label}`}
          testID={`directory-status-${entry.id}`}
        />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end" testID={`directory-status-tooltip-${entry.id}`}>
        <Text style={styles.text}>{compatibility.summary}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
