import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import { withUnistyles } from "react-native-unistyles";
import { HeaderToggleButton } from "@/components/headers/header-toggle-button";
import {
  IconButtonChromeProvider,
  iconButtonChromeGlyphSize,
  mutedIconColorMapping,
} from "@/components/ui/icon-button-chrome";
import type { ShortcutKey } from "@/utils/format-shortcut";

const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronUp = withUnistyles(ChevronUp);
const NO_SHORTCUT: ShortcutKey[] = [];
const EXPANDED_STATE = { expanded: true };
const COLLAPSED_STATE = { expanded: false };

/** Collapses or expands the compact sidebar's navigation list. */
export function SidebarNavToggleButton({
  expanded,
  label,
  onPress,
}: {
  expanded: boolean;
  label: string;
  onPress: () => void;
}) {
  const Glyph = expanded ? ThemedChevronUp : ThemedChevronDown;
  return (
    <IconButtonChromeProvider value="header-island">
      <HeaderToggleButton
        onPress={onPress}
        tooltipLabel={label}
        tooltipKeys={NO_SHORTCUT}
        tooltipSide="bottom"
        testID="sidebar-nav-toggle"
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={expanded ? EXPANDED_STATE : COLLAPSED_STATE}
      >
        <Glyph
          size={iconButtonChromeGlyphSize("large")}
          strokeWidth={1.5}
          uniProps={mutedIconColorMapping}
        />
      </HeaderToggleButton>
    </IconButtonChromeProvider>
  );
}
