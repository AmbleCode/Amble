import Search from "lucide-react-native/icons/search";
import { useCallback } from "react";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { WINDOW_NO_DRAG_DATASET } from "@/components/desktop/titlebar-drag-region";
import { HeaderToggleButton } from "@/components/headers/header-toggle-button";
import {
  IconButtonChromeProvider,
  iconButtonChromeGlyphSize,
  mutedIconColorMapping,
} from "@/components/ui/icon-button-chrome";
import { useShortcutKeys } from "@/keyboard";
import { useSidebarNavItems } from "@/sidebar-nav";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { useTranslation } from "react-i18next";

const ThemedSearch = withUnistyles(Search);
const NO_SHORTCUT: never[] = [];

/** Search in the sidebar's top line. Settings > Sidebar's Search switch hides it. */
export function useSidebarSearchShown(): boolean {
  const { items } = useSidebarNavItems("header");
  return items.some((item) => item.key === "search" && item.visible);
}

export function SidebarSearchButton() {
  const { t } = useTranslation();
  const shortcutKeys = useShortcutKeys("paseo/command-center.toggle");
  const setCommandCenterOpen = useKeyboardShortcutsStore((state) => state.setCommandCenterOpen);
  // Search opens over the current screen, so cancelling it returns to the open sidebar.
  const open = useCallback(() => setCommandCenterOpen(true), [setCommandCenterOpen]);
  const label = t("sidebar.sections.search");
  return (
    <View dataSet={WINDOW_NO_DRAG_DATASET} style={styles.slot}>
      <IconButtonChromeProvider value="header-island">
        <HeaderToggleButton
          onPress={open}
          tooltipLabel={label}
          tooltipKeys={shortcutKeys?.[0] ?? NO_SHORTCUT}
          tooltipSide="bottom"
          testID="sidebar-search"
          nativeID="sidebar-search"
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
        >
          <ThemedSearch
            size={iconButtonChromeGlyphSize("large")}
            strokeWidth={1.5}
            uniProps={mutedIconColorMapping}
          />
        </HeaderToggleButton>
      </IconButtonChromeProvider>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  slot: { marginRight: theme.spacing[2] },
}));
