import { useEffect } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePanelStore } from "@/stores/panel-store";

/**
 * One light tick when the phone sidebar opens or closes. It watches the committed panel target, so
 * swipes, buttons and row taps all count once, while drags and cancelled swipes never do. A change
 * that arrives with a new layout (launch, rotation, widening, Settings cover) is not a sidebar move.
 */
export function useSidebarHaptics(enabled: boolean): void {
  const isCompact = useIsCompactFormFactor();
  useEffect(() => {
    // iOS only: the same call on Android is a 50 ms vibrator buzz rather than a tick.
    if (!enabled || !isCompact || Platform.OS !== "ios") return;
    // The subscription restarts with the layout, so a layout change is never counted as a move.
    return usePanelStore.subscribe((state, previous) => {
      const isOpen = state.mobilePanel.target === "agent-list";
      if (isOpen !== (previous.mobilePanel.target === "agent-list")) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    });
  }, [enabled, isCompact]);
}
