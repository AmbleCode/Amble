import { useCallback } from "react";
import FolderPlus from "lucide-react-native/icons/folder-plus";
import { Text, type PressableStateCallbackType } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Shortcut } from "@/components/ui/shortcut";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import { useShortcutKeys } from "@/keyboard";
import type { Theme } from "@/styles/theme";

const ThemedFolderPlus = withUnistyles(FolderPlus);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/** The Projects header's Add project icon, beside the display preferences trigger. */
export function SidebarAddProjectButton() {
  const { t } = useTranslation();
  const openAddProject = useOpenAddProject();
  const shortcutKeys = useShortcutKeys("paseo/project.open");
  const handlePress = useCallback(() => {
    void openAddProject();
  }, [openAddProject]);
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
          testID="sidebar-add-project"
          accessibilityRole="button"
          accessibilityLabel={t("sidebar.actions.addProject")}
          accessibilityHint={t("sidebar.tooltips.addProject")}
        >
          <ThemedFolderPlus size={14} uniProps={mutedIcon} />
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" offset={8} testID="sidebar-add-project-tooltip">
        <Text style={styles.tooltipText}>{t("sidebar.tooltips.addProject")}</Text>
        {shortcutKeys ? <Shortcut chord={shortcutKeys} /> : null}
      </TooltipContent>
    </Tooltip>
  );
}

// Same box as the display preferences trigger it sits beside.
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
