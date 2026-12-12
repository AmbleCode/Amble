import { useCallback, useState } from "react";
import { router } from "expo-router";
import { FolderPlus, MoreHorizontal } from "lucide-react-native";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Shortcut } from "@/components/ui/shortcut";
import { useShortcutKeys } from "@/hooks/use-shortcut-keys";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  ADD_PROJECT_POINTER_MIN_HEIGHT,
  ADD_PROJECT_TOUCH_MIN_HEIGHT,
  addProjectButtonTokens,
  addProjectLabelTokens,
} from "./add-project-style";
import { SidebarFooterMenuTrigger } from "./sidebar-footer-menu-trigger";
import { buildSettingsSectionRoute } from "@/utils/host-routes";

/**
 * The sidebar's one primary action: a quiet outline button on the sidebar's own surface. Amble
 * keeps Add project in the footer, above the computer card, instead of the icon line.
 */
export function SidebarAddProject({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const shortcutKeys = useShortcutKeys("new-agent");
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          style={styles.addProjectButton}
          textStyle={styles.addProjectLabel}
          leftIcon={FolderPlus}
          onPress={onPress}
          testID="sidebar-add-project"
          accessibilityLabel={t("sidebar.actions.addProject")}
          accessibilityHint={t("sidebar.tooltips.addProject")}
        >
          {t("sidebar.actions.addProject")}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" offset={8} testID="sidebar-add-project-tooltip">
        <Text style={styles.tooltipText}>{t("sidebar.tooltips.addProject")}</Text>
        {shortcutKeys ? <Shortcut chord={shortcutKeys} /> : null}
      </TooltipContent>
    </Tooltip>
  );
}

/** The footer's More menu: the account entry and chat import. */
export function SidebarMoreMenu({
  onImport,
  onBeforeNavigate,
}: {
  onImport: () => void;
  onBeforeNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const openAccount = useCallback(() => {
    onBeforeNavigate?.();
    router.push(buildSettingsSectionRoute("account"));
  }, [onBeforeNavigate]);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <SidebarFooterMenuTrigger
        icon={MoreHorizontal}
        label={t("sidebar.actions.moreActions")}
        menuOpen={open}
        testID="sidebar-more"
      />
      <DropdownMenuContent side="top" align="end" width={240}>
        <DropdownMenuItem testID="sidebar-account" onSelect={openAccount}>
          {t("settings.sections.account")}
        </DropdownMenuItem>
        <DropdownMenuItem testID="sidebar-import-session" onSelect={onImport}>
          {t("importSession.title")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const styles = StyleSheet.create((theme) => ({
  addProjectButton: {
    alignSelf: "stretch",
    minHeight: { xs: ADD_PROJECT_TOUCH_MIN_HEIGHT, md: ADD_PROJECT_POINTER_MIN_HEIGHT },
    ...addProjectButtonTokens(theme),
  },
  addProjectLabel: addProjectLabelTokens(theme),
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.base },
}));
