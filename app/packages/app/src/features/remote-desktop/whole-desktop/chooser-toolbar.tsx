import { useMemo } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Settings2 from "lucide-react-native/icons/settings-2";
import { withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ScreenTitle } from "@/components/headers/screen-title";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Theme } from "@/styles/theme";
import { styles } from "./styles";

const ThemedMore = withUnistyles(MoreHorizontal);
const ThemedSettings = withUnistyles(Settings2);
const ThemedRefresh = withUnistyles(RefreshCw);
const iconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function DesktopChooserToolbar({
  embedded,
  setup,
  onBack,
  onToggleSetup,
  onRefresh,
  inset,
}: {
  embedded: boolean;
  setup: boolean;
  onBack(): void;
  onToggleSetup(): void;
  onRefresh(): void;
  inset?: StyleProp<ViewStyle>;
}) {
  const setupIcon = useMemo(() => <ThemedSettings size={18} uniProps={iconColor} />, []);
  const refreshIcon = useMemo(() => <ThemedRefresh size={18} uniProps={iconColor} />, []);
  return (
    <View style={[styles.screenToolbar, styles.chooserToolbar, inset]}>
      {!embedded ? (
        <Button size="md" variant="ghost" leftIcon={ChevronLeft} onPress={onBack}>
          Back
        </Button>
      ) : null}
      <View style={styles.toolbarHeading}>
        <ScreenTitle testID="remote-desktop-title">Remote Desktop</ScreenTitle>
      </View>
      <DropdownMenu compactMode="sheet">
        <DropdownMenuTrigger
          style={styles.chooserMenuTrigger}
          accessibilityRole="button"
          accessibilityLabel="Remote Desktop options"
          testID="remote-desktop-options-trigger"
        >
          <ThemedMore size={20} uniProps={iconColor} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          width={240}
          sheetTitle="Remote Desktop"
          testID="remote-desktop-options-menu"
        >
          <DropdownMenuItem leading={setupIcon} selected={setup} onSelect={onToggleSetup}>
            Desktop setup
          </DropdownMenuItem>
          <DropdownMenuItem leading={refreshIcon} onSelect={onRefresh}>
            Refresh desktop status
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}
