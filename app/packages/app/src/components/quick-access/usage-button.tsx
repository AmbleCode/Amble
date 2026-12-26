import CircleGauge from "lucide-react-native/icons/circle-gauge";
import { useTranslation } from "react-i18next";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import { builtinSidebarNavLabelKey } from "@/sidebar-nav/model";
import { useOpenSidebarUsage, useSidebarUsageOpen } from "@/usage/sidebar-item";

/** The Usage icon: opens the Usage modal of the surrounding sidebar root. */
export function UsageButton() {
  const { t } = useTranslation();
  const openUsage = useOpenSidebarUsage();
  const isOpen = useSidebarUsageOpen();
  return (
    <SidebarHeaderRow
      icon={CircleGauge}
      label={t(builtinSidebarNavLabelKey("usage"))}
      tooltip={t("sidebar.tooltips.usage")}
      onPress={openUsage}
      isActive={isOpen}
      testID="sidebar-usage-icon"
      variant="compact"
    />
  );
}
