import { useCallback, useState } from "react";
import { router } from "expo-router";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import { useTranslation } from "react-i18next";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { SidebarFooterMenuTrigger } from "./sidebar-footer-menu-trigger";
import { buildSettingsSectionRoute } from "@/utils/host-routes";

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
