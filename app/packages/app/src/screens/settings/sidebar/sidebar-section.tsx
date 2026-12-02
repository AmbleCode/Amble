import type { ReactElement } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SidebarNavSection } from "./sidebar-nav-section";

export const SIDEBAR_SETTINGS_ANCHOR = "settings-sidebar-nav";

/** Standalone Sidebar destination; it composes the controls formerly inside Appearance. */
export function SidebarSettingsSection(): ReactElement {
  const { t } = useTranslation();
  return (
    <View testID="sidebar-nav-section">
      <SettingsSection
        title={t("settings.sections.sidebar")}
        info={t("settings.appearance.sidebar.description")}
        testID={SIDEBAR_SETTINGS_ANCHOR}
      >
        <SidebarNavSection />
      </SettingsSection>
    </View>
  );
}
