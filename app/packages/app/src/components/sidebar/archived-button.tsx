import { useCallback } from "react";
import Archive from "lucide-react-native/icons/archive";
import { Text, type PressableStateCallbackType } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Shortcut } from "@/components/ui/shortcut";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useShortcutKeys } from "@/keyboard";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import type { Theme } from "@/styles/theme";

const ThemedArchive = withUnistyles(Archive);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/** The Projects header's Archived icon, beside the display preferences trigger and Add project. */
export function SidebarArchivedButton({ onBeforeNavigate }: { onBeforeNavigate: () => void }) {
  const { t } = useTranslation();
  const shortcutKeys = useShortcutKeys("paseo/command-center.archived");
  const handlePress = useCallback(() => {
    onBeforeNavigate();
    useKeyboardShortcutsStore.getState().setCommandCenterOpen(true, { tab: "archived" });
  }, [onBeforeNavigate]);
  const buttonStyle = useCallback(
    ({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.button,
      hovered && styles.buttonHovered,
    ],
    [],
  );
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>
        <Pressable
          style={buttonStyle}
          onPress={handlePress}
          testID="sidebar-archived"
          accessibilityRole="button"
          accessibilityLabel={t("sidebar.archived.title")}
        >
          <ThemedArchive size={14} uniProps={mutedIcon} />
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" offset={8} testID="sidebar-archived-tooltip">
        <Text style={styles.tooltipText}>{t("sidebar.archived.title")}</Text>
        {shortcutKeys ? <Shortcut chord={shortcutKeys} /> : null}
      </TooltipContent>
    </Tooltip>
  );
}

// Same box as the two buttons it shares the header row with.
const styles = StyleSheet.create((theme) => ({
  button: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  buttonHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.base },
}));
