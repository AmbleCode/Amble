import X from "lucide-react-native/icons/x";
import { withUnistyles } from "react-native-unistyles";
import { HeaderToggleButton } from "@/components/headers/header-toggle-button";
import {
  extraMutedIconColorMapping,
  iconButtonChromeGlyphSize,
} from "@/components/ui/icon-button-chrome";

const ThemedX = withUnistyles(X);

export function WorkspaceCloseBesideButton({ onPress }: { onPress: () => void }) {
  return (
    <HeaderToggleButton
      testID="workspace-close-beside"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Close workspace beside"
      tooltipLabel="Close beside"
      tooltipKeys={[]}
      tooltipSide="bottom"
    >
      <ThemedX
        size={iconButtonChromeGlyphSize("large")}
        strokeWidth={1.5}
        uniProps={extraMutedIconColorMapping}
      />
    </HeaderToggleButton>
  );
}
