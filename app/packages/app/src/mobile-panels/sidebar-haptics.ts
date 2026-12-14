import { useEffect } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { usePanelStore } from "@/stores/panel-store";

/**
 * One light tick when the phone sidebar opens or closes. It watches the committed panel target, so
 * swipes, buttons and row taps all count once, while drags and cancelled swipes never do. A change
 * that arrives with a new layout (launch, rotation, widening, Settings cover) is not a sidebar move.
 */
export function useSidebarHaptics(enabled: boolean): void {
  useEffect(() => {
    // iOS only: the same call on Android is a 50 ms vibrator buzz rather than a tick.
    if (!enabled || Platform.OS !== "ios") return;
    return usePanelStore.subscribe((state, previous) => {
      const { layout } = state;
      if (layout !== previous.layout || !layout.isCompact || layout.leftSidebar !== "overlay") {
        return;
      }
      const isOpen = state.mobilePanel.target === "agent-list";
      if (isOpen !== (previous.mobilePanel.target === "agent-list")) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    });
  }, [enabled]);
}
