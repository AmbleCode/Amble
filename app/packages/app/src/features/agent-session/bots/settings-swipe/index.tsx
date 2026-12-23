import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Keyboard, StyleSheet, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  measure,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { isWeb } from "@/constants/platform";
import { useHorizontalScrollOptional } from "@/contexts/horizontal-scroll-context";
import { hasSoftwareKeyboard } from "@/keyboard";
import { resolveMobilePanelGestureIntent } from "@/mobile-panels/gesture-intent";
import { canBeginMobilePanelGesture, isMobilePanelGestureCurrent } from "@/mobile-panels/model";
import {
  useMobilePanelsRuntimeOptional,
  type MobilePanelChromeHost,
} from "@/mobile-panels/provider";
import { usePanelStore } from "@/stores/panel-store";

// The mobile sidebar's timing (`mobile-panels/provider.tsx`), so both drawers move alike.
const SLIDE = { duration: 220, easing: Easing.bezier(0.25, 0.1, 0.25, 1) };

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
 * The open Bot's settings as a drawer on a compact screen: pulled in from the right over the chat
 * and pushed back out, following the finger like the sidebar. It does not touch the shell's
 * explorer gesture or its `rightOpenGestureRef`.
 */
export function BotSettingsSwipeSurface({
  children,
  panel,
  open,
  enabled,
  onOpen,
  onClose,
}: {
  children: ReactNode;
  /** The settings, mounted only while the drawer is open or moving. */
  panel: ReactNode;
  open: boolean;
  /** Whether a swipe may move the drawer. */
  enabled: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const runtime = useMobilePanelsRuntimeOptional();
  const { width: windowWidth } = useWindowDimensions();
  const chromeGestureHosts = runtime?.chromeGestureHosts;
  const openGesturesBlocked = runtime?.openGesturesBlocked;
  const motionState = runtime?.motionState;
  const position = runtime?.position;
  const beginGesture = runtime?.beginGesture;
  const finishGesture = runtime?.finishGesture;
  const leftOpenGestureRef = runtime?.leftOpenGestureRef;

  const horizontalScroll = useHorizontalScrollOptional();

  // 0 is closed, 1 is open.
  const progress = useSharedValue(open ? 1 : 0);
  const [mounted, setMounted] = useState(open);
  // While settled open the chat underneath is not drawn; its drafts and caret are kept.
  const [covering, setCovering] = useState(open);
  const reveal = useCallback(() => {
    if (hasSoftwareKeyboard) Keyboard.dismiss();
    setMounted(true);
    setCovering(false);
  }, []);
  const slideTo = useCallback(
    (toOpen: boolean) => {
      "worklet";
      progress.value = withTiming(toOpen ? 1 : 0, SLIDE, (finished) => {
        if (!finished) return;
        if (toOpen) scheduleOnRN(setCovering, true);
        else scheduleOnRN(setMounted, false);
      });
    },
    [progress],
  );
  useEffect(() => {
    if (open) {
      if (hasSoftwareKeyboard) Keyboard.dismiss();
      setMounted(true);
    } else {
      setCovering(false);
    }
    slideTo(open);
  }, [open, slideTo]);

  const startedRevision = useSharedValue(-1);
  const touchStartX = useSharedValue(0);
  const touchStartY = useSharedValue(0);
  const reservedOrigin = useSharedValue(false);

  const change = open ? onClose : onOpen;
  const commit = useCallback(
    (revision: number) => {
      if (usePanelStore.getState().mobilePanel.revision === revision) {
        change();
      } else {
        slideTo(open);
      }
    },
    [change, open, slideTo],
  );

  const gesture = useMemo(() => {
    // Opening pulls right to left; closing pushes left to right.
    const direction = open ? 1 : -1;
    // `.enabled()` stays on: Android left a pan inert after it was flipped off and on again.
    const pan = Gesture.Pan()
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
          direction,
          openGesturesBlocked: !open && openGesturesBlocked ? openGesturesBlocked.value : false,
          openEdge: !open && isWeb ? { startX: touchStartX.value, windowWidth } : null,
        });
        if (
          (motionState &&
            position &&
            !canBeginMobilePanelGesture({
              state: motionState.value,
              origin: "agent",
              destination: "file-explorer",
              position: position.value,
            })) ||
          (open && horizontalScroll?.activeGestureStartedScrolled.value) ||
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
        startedRevision.value = beginGesture
          ? beginGesture({ origin: "agent", destination: "file-explorer" })
          : 0;
        cancelAnimation(progress);
        scheduleOnRN(reveal);
      })
      .onUpdate((event) => {
        if (reservedOrigin.value) return;
        const pulled = (open ? 1 : 0) - event.translationX / windowWidth;
        progress.value = Math.max(0, Math.min(1, pulled));
      })
      .onEnd((event, success) => {
        const passed =
          event.translationX * direction > windowWidth / 3 || event.velocityX * direction > 500;
        const canCommit = Boolean(success && !reservedOrigin.value && passed);
        let ownsGesture = true;
        if (motionState && finishGesture) {
          ownsGesture = isMobilePanelGestureCurrent(motionState.value, startedRevision.value);
          finishGesture({
            startedRevision: startedRevision.value,
            target: "agent",
            success: success && !reservedOrigin.value,
          });
        }
        const commits = ownsGesture && canCommit;
        slideTo(commits ? !open : open);
        if (!commits) return;
        // Without the mobile panels runtime there is no selection that could have moved on.
        if (motionState) scheduleOnRN(commit, startedRevision.value);
        else scheduleOnRN(change);
      })
      .onFinalize(() => {
        reservedOrigin.value = false;
      });
    if (leftOpenGestureRef) {
      // A push that closes the settings must not also pull in the sidebar.
      if (open) pan.blocksExternalGesture(leftOpenGestureRef);
      else pan.simultaneousWithExternalGesture(leftOpenGestureRef);
    }
    return pan;
  }, [
    beginGesture,
    change,
    chromeGestureHosts,
    commit,
    enabled,
    finishGesture,
    horizontalScroll?.activeGestureStartedScrolled,
    leftOpenGestureRef,
    motionState,
    open,
    openGesturesBlocked,
    position,
    progress,
    reservedOrigin,
    reveal,
    slideTo,
    startedRevision,
    touchStartX,
    touchStartY,
    windowWidth,
  ]);

  const drawerStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: (1 - progress.value) * windowWidth }] }),
    [windowWidth],
  );
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }), []);

  return (
    <GestureDetector gesture={gesture} touchAction={isWeb && !open ? "auto" : "pan-y"}>
      <View collapsable={false} style={styles.root}>
        <View style={covering ? styles.hidden : styles.fill}>{children}</View>
        {mounted ? (
          <>
            <Animated.View pointerEvents="none" style={[styles.backdrop, backdropStyle]} />
            <Animated.View style={[styles.drawer, drawerStyle]} testID="bot-settings-drawer">
              {panel}
            </Animated.View>
          </>
        ) : null}
      </View>
    </GestureDetector>
  );
}

// Static native styles: Reanimated owns these nodes, so Unistyles must not patch them.
const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, overflow: "hidden" },
  fill: { flex: 1, minHeight: 0 },
  hidden: { display: "none" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0, 0, 0, 0.5)" },
  drawer: { ...StyleSheet.absoluteFill },
});
