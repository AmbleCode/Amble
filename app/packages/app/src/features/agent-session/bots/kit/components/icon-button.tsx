import { Button } from "@/components/ui/button";
import { paneContentToolbarIconSize, ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useIsCompactFormFactor } from "@/constants/layout";
import { pressedByPerson } from "../../seams/person";
import { buttonGlyph, Icon, type KitIcon } from "./icon";
import { translateLabel, useBotsLocale } from "../strings";

const NOTHING = () => undefined;

/**
 * A control that is only an icon, always with a label for a screen reader and a tooltip on
 * desktop. `ghost` is the toolbar action; `outline` and `primary` are round icon buttons, and
 * `primary` is the surface's one main action.
 */
export function IconButton({
  icon,
  label,
  onPress,
  variant = "ghost",
  disabled,
  testID,
}: {
  icon: KitIcon;
  label: string;
  onPress?: () => void;
  variant?: "ghost" | "outline" | "primary";
  /** Accepted for shared screens; the app's control sizing decides the size. */
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  testID?: string;
}) {
  const locale = useBotsLocale();
  const compact = useIsCompactFormFactor();
  const shown = translateLabel(label, locale);
  if (variant === "ghost") {
    return (
      <ToolbarButton
        label={shown}
        onPress={pressedByPerson(onPress) ?? NOTHING}
        disabled={disabled}
        testID={testID}
        compact={compact}
      >
        <Icon icon={icon} size={paneContentToolbarIconSize(compact)} color="foreground" />
      </ToolbarButton>
    );
  }
  return (
    <Button
      variant={variant === "primary" ? "default" : "outline"}
      shape="round"
      leftIcon={buttonGlyph(icon)}
      accessibilityLabel={shown}
      onPress={pressedByPerson(onPress)}
      disabled={disabled}
      testID={testID}
    />
  );
}
