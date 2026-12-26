import { useCallback, useMemo, type ReactElement } from "react";
import PanelLeft from "lucide-react-native/icons/panel-left";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { HeaderToggleButton } from "@/components/headers/header-toggle-button";
import {
  IconButtonChromeProvider,
  iconButtonChromeGlyphSize,
  mutedIconColorMapping,
} from "@/components/ui/icon-button-chrome";
import { usePanelStore } from "@/stores/panel-store";
import type { ShortcutKey } from "@/utils/format-shortcut";

const ThemedPanelLeft = withUnistyles(PanelLeft);
const NO_SHORTCUT: ShortcutKey[] = [];

const styles = StyleSheet.create((theme) => ({
  button: { marginRight: theme.spacing[2] },
}));

/**
 * The desktop sidebar's own collapse control: the same panel glyph the header toggle uses, shown at
 * the end of the sidebar's first row. The left sidebar passes the result to SidebarNavRows.
 */
export function useDesktopSidebarCloseButton(label: string): ReactElement {
  const toggleAgentListForLayout = usePanelStore((state) => state.toggleAgentListForLayout);
  const collapse = useCallback(() => {
    toggleAgentListForLayout({ isCompact: false });
  }, [toggleAgentListForLayout]);
  return useMemo(
    () => (
      <IconButtonChromeProvider value="header-island">
        <HeaderToggleButton
          onPress={collapse}
          tooltipLabel={label}
          tooltipKeys={NO_SHORTCUT}
          tooltipSide="bottom"
          style={styles.button}
          testID="sidebar-close"
          nativeID="sidebar-close"
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
        >
          <ThemedPanelLeft
            size={iconButtonChromeGlyphSize("large")}
            strokeWidth={1.5}
            uniProps={mutedIconColorMapping}
          />
        </HeaderToggleButton>
      </IconButtonChromeProvider>
    ),
    [collapse, label],
  );
}
