import { useCallback, useState, type ReactElement } from "react";
import type { PressableProps } from "react-native";
import Archive from "lucide-react-native/icons/archive";
import Unlink from "lucide-react-native/icons/unlink";
import X from "lucide-react-native/icons/x";
import { withUnistyles } from "react-native-unistyles";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";

const ThemedArchive = withUnistyles(Archive);
const ThemedUnlink = withUnistyles(Unlink);
const ThemedX = withUnistyles(X);

export const ROW_ACTION_ICON_SIZE = 14;

export const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
export const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});

export type SubagentActionIcon = "archive" | "detach" | "close";

export function renderSubagentActionIcon(
  icon: SubagentActionIcon,
  isActive: boolean,
): ReactElement {
  const uniProps = isActive ? foregroundColorMapping : foregroundMutedColorMapping;
  if (icon === "detach") {
    return <ThemedUnlink size={ROW_ACTION_ICON_SIZE} uniProps={uniProps} />;
  }
  if (icon === "close") return <ThemedX size={ROW_ACTION_ICON_SIZE} uniProps={uniProps} />;
  return <ThemedArchive size={ROW_ACTION_ICON_SIZE} uniProps={uniProps} />;
}

/**
 * Icon actions at the end of a subagent row: Detach, Close and Archive. The shared toolbar chrome
 * paints the highlight; the glyph rises from muted to foreground while the pointer is over the
 * button, it is pressed, or keyboard focus is on it, as the row's own icon does.
 */
export function SubagentActionButton({
  accessibilityLabel,
  testID,
  tooltipLabel,
  icon,
  visible,
  onPress,
}: {
  accessibilityLabel: string;
  testID: string;
  tooltipLabel: string;
  icon: SubagentActionIcon;
  visible: boolean;
  onPress: () => void;
}): ReactElement {
  const compact = useIsCompactFormFactor();
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const handleHoverIn = useCallback(() => setHovered(true), []);
  const handleHoverOut = useCallback(() => setHovered(false), []);
  const handlePressIn = useCallback(() => setPressed(true), []);
  const handlePressOut = useCallback(() => setPressed(false), []);
  // A click leaves focus on the button; only keyboard focus keeps the glyph raised.
  const handleFocus = useCallback<NonNullable<PressableProps["onFocus"]>>((event) => {
    setFocused(
      !isWeb || (event.target as unknown as HTMLElement).matches?.(":focus-visible") === true,
    );
  }, []);
  const handleBlur = useCallback(() => setFocused(false), []);
  return (
    <ToolbarButton
      label={accessibilityLabel}
      tooltip={tooltipLabel}
      tooltipSide="top"
      compact={compact}
      disabled={!visible}
      onPress={onPress}
      onHoverIn={handleHoverIn}
      onHoverOut={handleHoverOut}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onFocus={handleFocus}
      onBlur={handleBlur}
      testID={testID}
    >
      {renderSubagentActionIcon(icon, visible && (hovered || pressed || focused))}
    </ToolbarButton>
  );
}
