import { useMemo, useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { resolveSidebarRailSnap } from "@/components/desktop-sidebar-layout";
import { SidebarResizeHandle } from "@/components/sidebar-resize-handle";
import { useViewportSnapshot } from "@/shell-layout/viewport-context";
import { usePanelStore } from "@/stores/panel-store";
import { MERGED_SIDEBAR_MIN_VIEWPORT_WIDTH, QUICK_ACCESS_BAR_WIDTH } from "./layout";

/** The rail's right edge while the sidebar is collapsed: dragging it wider opens the sidebar. */
export function RailExpandHandle() {
  const openSidebar = usePanelStore((state) => state.openDesktopAgentList);
  const viewport = useViewportSnapshot();
  // A sidebar wide enough to list the destinations replaces the rail, so it starts at its edge.
  const railInSidebar =
    viewport.width >= MERGED_SIDEBAR_MIN_VIEWPORT_WIDTH ? QUICK_ACCESS_BAR_WIDTH : 0;
  const snapped = useSharedValue(true);
  const [pressed, setPressed] = useState(false);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .hitSlop({ left: 8, right: 8, top: 0, bottom: 0 })
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onBegin(() => {
          snapped.value = true;
          scheduleOnRN(setPressed, true);
        })
        .onUpdate((event) => {
          if (!snapped.value) return;
          snapped.value = resolveSidebarRailSnap({
            requestedWidth: railInSidebar + event.translationX,
            snapped: true,
          });
          if (!snapped.value) scheduleOnRN(openSidebar);
        })
        .onFinalize(() => {
          scheduleOnRN(setPressed, false);
        }),
    [openSidebar, railInSidebar, snapped],
  );
  return (
    <SidebarResizeHandle
      edge="right"
      gesture={gesture}
      pressed={pressed}
      testID="quick-access-expand-handle"
    />
  );
}
