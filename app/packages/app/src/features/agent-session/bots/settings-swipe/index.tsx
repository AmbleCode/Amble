import { useCallback, useMemo, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { measure, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { isWeb } from "@/constants/platform";
import { resolveMobilePanelGestureIntent } from "@/mobile-panels/gesture-intent";
import { canBeginMobilePanelGesture, isMobilePanelGestureCurrent } from "@/mobile-panels/model";
import {
  useMobilePanelsRuntimeOptional,
  type MobilePanelChromeHost,
} from "@/mobile-panels/provider";
import { usePanelStore } from "@/stores/panel-store";

function isReservedChromeOrigin(hosts: MobilePanelChromeHost[], x: number, y: number): boolean {
  "worklet";
  for (const host of hosts) {
    const bounds = measure(host.ref);
    if (
      bounds &&
      bounds.width > 0 &&
      bounds.height > 0 &&
      x >= bounds.pageX &&
      x < bounds.pageX + bounds.width &&
      y >= bounds.pageY &&
      y < bounds.pageY + bounds.height
    )
      return true;
  }
  return false;
}

/**
 * Lets the open Bot's sidebar be pulled in from the right on a compact screen without touching the
 * shell's explorer gesture or its `rightOpenGestureRef`.
 */
export function BotSettingsSwipeSurface({
  children,
  enabled,
  onOpen,
}: {
  children: ReactNode;
  enabled: boolean;
  onOpen: () => void;
}) {
  const runtime = useMobilePanelsRuntimeOptional();
  const { width: fallbackWindowWidth } = useWindowDimensions();
  const windowWidth = runtime?.windowWidth ?? fallbackWindowWidth;
  const chromeGestureHosts = runtime?.chromeGestureHosts;
  const openGesturesBlocked = runtime?.openGesturesBlocked;
  const motionState = runtime?.motionState;
  const position = runtime?.position;
  const beginGesture = runtime?.beginGesture;
  const finishGesture = runtime?.finishGesture;
  const leftOpenGestureRef = runtime?.leftOpenGestureRef;

  const startedRevision = useSharedValue(-1);
  const touchStartX = useSharedValue(0);
  const touchStartY = useSharedValue(0);
  const reservedOrigin = useSharedValue(false);

  const commit = useCallback(
    (revision: number) => {
      if (usePanelStore.getState().mobilePanel.revision === revision) {
        onOpen();
      }
    },
    [onOpen],
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(enabled)
      .manualActivation(true)
      .onTouchesDown((event, stateManager) => {
        const touch = event.changedTouches[0];
        if (touch) {
          reservedOrigin.value =
            reservedOrigin.value ||
            (!isWeb &&
              Boolean(chromeGestureHosts) &&
              isReservedChromeOrigin(chromeGestureHosts!.value, touch.absoluteX, touch.absoluteY));
          if (reservedOrigin.value) {
            stateManager.fail();
            return;
          }
          touchStartX.value = touch.absoluteX;
          touchStartY.value = touch.absoluteY;
        }
      })
      .onTouchesMove((event, stateManager) => {
        const touch = event.changedTouches[0];
        if (reservedOrigin.value || !touch || event.numberOfTouches !== 1) {
          stateManager.fail();
          return;
        }
        const deltaX = touch.absoluteX - touchStartX.value;
        const deltaY = touch.absoluteY - touchStartY.value;
        if (motionState && isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
          return;
        }

        const panIntent = resolveMobilePanelGestureIntent({
          enabled,
          deltaX,
          deltaY,
          direction: -1,
          openGesturesBlocked: openGesturesBlocked ? openGesturesBlocked.value : false,
          openEdge: isWeb ? { startX: touchStartX.value, windowWidth } : null,
        });
        if (
          (motionState &&
            position &&
            !canBeginMobilePanelGesture(motionState.value, "agent", position.value)) ||
          panIntent === "fail"
        ) {
          stateManager.fail();
          return;
        }
        if (panIntent === "activate") {
          stateManager.activate();
        }
      })
      .onStart(() => {
        if (reservedOrigin.value) {
          startedRevision.value = -1;
          return;
        }
        startedRevision.value = beginGesture ? beginGesture({ origin: "agent" }) : 0;
      })
      .onEnd((event, success) => {
        const shouldOpen = event.translationX < -windowWidth / 3 || event.velocityX < -500;
        const canCommit = Boolean(success && !reservedOrigin.value && shouldOpen);
        if (motionState && finishGesture) {
          const ownsGesture = isMobilePanelGestureCurrent(
            motionState.value,
            startedRevision.value,
          );
          finishGesture({
            startedRevision: startedRevision.value,
            target: "agent",
            success: success && !reservedOrigin.value,
          });
          if (ownsGesture && canCommit) {
            scheduleOnRN(commit, startedRevision.value);
          }
          return;
        }
        if (canCommit) {
          scheduleOnRN(onOpen);
        }
      })
      .onFinalize(() => {
        reservedOrigin.value = false;
      });
    if (leftOpenGestureRef) {
      pan.simultaneousWithExternalGesture(leftOpenGestureRef);
    }
    return pan;
  }, [
    beginGesture,
    chromeGestureHosts,
    commit,
    enabled,
    finishGesture,
    leftOpenGestureRef,
    motionState,
    onOpen,
    openGesturesBlocked,
    position,
    reservedOrigin,
    startedRevision,
    touchStartX,
    touchStartY,
    windowWidth,
  ]);

  return (
    <GestureDetector gesture={gesture} touchAction={isWeb ? "auto" : "pan-y"}>
      <View collapsable={false} style={styles.fill}>
        {children}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
});
