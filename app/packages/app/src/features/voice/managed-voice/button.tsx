import { useContext, useMemo, type ComponentProps } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Shortcut } from "@/components/ui/shortcut";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isWeb } from "@/constants/platform";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { VoiceMenuContext } from "./controls-menu";

interface VoiceButtonProps {
  disabled: boolean;
  label: string;
  hint: string;
  onPress: () => void;
  style: ComponentProps<typeof TooltipTrigger>["style"];
  shortcut?: ComponentProps<typeof Shortcut>["chord"] | null;
  children: ComponentProps<typeof TooltipTrigger>["children"];
}

const DISABLED_STATE = { disabled: true } as const;

export function VoiceButton({
  disabled,
  label,
  hint,
  onPress,
  style,
  shortcut,
  children,
}: VoiceButtonProps) {
  const inMenu = useContext(VoiceMenuContext);
  const showShortcut = !disabled && shortcut;
  const webAccessibility = isWeb ? { accessibilityDisabled: true } : {};
  const disabledIcon = typeof children === "function" ? children({ pressed: false }) : children;
  const menuIcon = useMemo(() => <View pointerEvents="none">{disabledIcon}</View>, [disabledIcon]);
  const menuShortcut = useMemo(
    () => (showShortcut ? <Shortcut chord={shortcut} /> : null),
    [shortcut, showShortcut],
  );
  if (inMenu) {
    return (
      <DropdownMenuItem
        disabled={disabled}
        onSelect={onPress}
        labelNumberOfLines={2}
        description={disabled ? hint : undefined}
        tooltip={disabled ? hint : undefined}
        leading={menuIcon}
        trailing={menuShortcut}
        testID="voice-menu-action"
      >
        {label}
      </DropdownMenuItem>
    );
  }
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={disabled}>
      {disabled ? (
        <TooltipTrigger
          accessibilityLabel={hint}
          accessibilityState={DISABLED_STATE}
          style={style}
          testID="voice-button-trigger"
        >
          <View
            {...webAccessibility}
            accessibilityRole="button"
            accessibilityLabel={hint}
            accessibilityState={DISABLED_STATE}
            pointerEvents="none"
          >
            {disabledIcon}
          </View>
        </TooltipTrigger>
      ) : (
        <TooltipTrigger
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={style}
        >
          {children}
        </TooltipTrigger>
      )}
      <TooltipContent side="top" align="center" offset={8} testID="voice-button-hint">
        <View style={styles.row}>
          <Text style={styles.text}>{hint}</Text>
          {showShortcut ? <Shortcut chord={shortcut} /> : null}
        </View>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  text: { fontSize: theme.fontSize.base, color: theme.colors.popoverForeground },
}));
