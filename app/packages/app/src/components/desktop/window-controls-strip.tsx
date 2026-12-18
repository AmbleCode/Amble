import { View } from "react-native";
import { TitlebarDragRegion } from "@/components/desktop/titlebar-drag-region";
import {
  useHasOwnedWindowChromeObstruction,
  WindowChromeRegion,
  WindowChromeSafeArea,
} from "@/utils/desktop-window";

/**
 * Goes above a screen that has no shared header. Where that screen reaches the window's top-right
 * corner and the window buttons are drawn there (Windows and Linux), their strip stays empty and
 * the screen starts below it. Elsewhere it draws nothing.
 */
export function WindowControlsStrip({ testID }: { testID: string }) {
  if (!useHasOwnedWindowChromeObstruction("top-right")) return null;
  return (
    <View testID={testID}>
      <TitlebarDragRegion />
      <WindowChromeRegion corners="top-right">
        <WindowChromeSafeArea placement="below" />
      </WindowChromeRegion>
    </View>
  );
}
