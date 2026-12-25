// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createContext, useContext, useRef, type RefObject, useCallback, useMemo } from "react";
import { Platform } from "react-native";
import { Gesture, PointerType, type GestureType } from "react-native-gesture-handler";
import { measure, useDerivedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { useHorizontalScrollOptional } from "@/contexts/horizontal-scroll-context";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import { useLeadingRegionLayout } from "@/shell-layout/provider";
import { useViewportSnapshot } from "@/shell-layout/viewport-context";
import { usePanelStore } from "@/stores/panel-store";
import {
  canBeginMobilePanelGesture,
  getMobilePanelGesturePosition,
  isMobilePanelGestureCurrent,
  resolveMobilePanelGestureTarget,
  type MobilePanelCommit,
} from "./model";
import {
  useMobilePanelGestureRefs,
  useMobilePanelsRuntime,
  type MobilePanelChromeHost,
} from "./provider";
import { isTouchInBottomSafeArea, resolveMobilePanelGestureIntent } from "./gesture-intent";

/**
 * A horizontal scroller keeps the touches that start on it: no mobile panel opens or closes under
 * it, and once it scrolls a parent pan such as a sheet's cannot take the touch.
 */
export function usePanelAwareHorizontalScrollGesture() {
  const panelGestures = useMobilePanelGestureRefs();
  const explorerCloseGesture = useFileExplorerCloseGestureRef();
  return useMemo(() => {
    const blocked = explorerCloseGesture ? [...panelGestures, explorerCloseGesture] : panelGestures;
    return Gesture.Native()
      .blocksExternalGesture(...blocked)
      .disallowInterruption(true)
      .shouldCancelWhenOutside(false);
  }, [explorerCloseGesture, panelGestures]);
}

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

function useGestureState() {
  return {
    startedRevision: useSharedValue(-1),
    startPosition: useSharedValue(0),
    touchStartX: useSharedValue(0),
    touchStartY: useSharedValue(0),
  };
}

/**
 * Gates a sidebar pan on the UI thread. The sidebar flips between the dock and the overlay at
 * runtime, and on Android flipping the handler's `.enabled()` config from false back to true left
 * it inert until the app reloaded (RNGH 2.32), so `.enabled()` only carries the device capability.
 */
function useGestureGate(enabled: boolean) {
  return useDerivedValue(() => enabled, [enabled]);
}

function useOpenTouchBounds() {
  const { width, height, safeArea } = useViewportSnapshot();
  return {
    windowWidth: width,
    windowHeight: height,
    bottomExclusionInset: Platform.OS === "ios" ? safeArea.bottom : 0,
  };
}

function recordOpenTouchDown(input: {
  touch: { absoluteX: number; absoluteY: number } | undefined;
  windowHeight: number;
  bottomExclusionInset: number;
  touchStartX: { value: number };
  touchStartY: { value: number };
  stateManager: { fail: () => void };
}) {
  "worklet";
  if (!input.touch) {
    return;
  }
  if (
    isTouchInBottomSafeArea({
      startY: input.touch.absoluteY,
      windowHeight: input.windowHeight,
      bottomInset: input.bottomExclusionInset,
    })
  ) {
    input.stateManager.fail();
    return;
  }
  input.touchStartX.value = input.touch.absoluteX;
  input.touchStartY.value = input.touch.absoluteY;
}

function useRevisionCommit(action: () => void) {
  const { abortPendingCommit } = useMobilePanelsRuntime();
  return useCallback(
    (commit: MobilePanelCommit) => {
      const current = usePanelStore.getState().mobilePanel;
      if (current.revision !== commit.startedRevision || current.target !== commit.origin) {
        return;
      }
      action();
      if (usePanelStore.getState().mobilePanel.revision === commit.startedRevision) {
        scheduleOnUI(abortPendingCommit, commit.startedRevision + 1);
      }
    },
    [abortPendingCommit, action],
  );
}

export function useOpenAgentListGesture(enabled: boolean) {
  const {
    chromeGestureHosts,
    beginGesture,
    cancelGesture,
    finishGesture,
    leftOpenGestureRef,
    motionState,
    openGesturesBlocked,
    position,
    updateGesture,
  } = useMobilePanelsRuntime();
  const { width } = useLeadingRegionLayout();
  const { windowWidth, windowHeight, bottomExclusionInset } = useOpenTouchBounds();
  const { touchScreen: hasTouchScreen } = usePointerCapabilities();
  // Phone web keeps interior swipes for the page's horizontal scrollers; the wide overlay opens
  // from anywhere in the workspace.
  const isCompact = useIsCompactFormFactor();
  const openFromEdgeOnly = isWeb && isCompact;
  const horizontalScroll = useHorizontalScrollOptional();
  const { startedRevision, startPosition, touchStartX, touchStartY } = useGestureState();
  const showMobileAgentList = usePanelStore((state) => state.showMobileAgentList);
  const commit = useRevisionCommit(showMobileAgentList);
  const reservedOrigin = useSharedValue(false);
  const gate = useGestureGate(enabled);

  return useMemo(
    () =>
      Gesture.Pan()
        .withRef(leftOpenGestureRef)
        .enabled(hasTouchScreen)
        .manualActivation(true)
        .onTouchesDown((event, stateManager) => {
          if (isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
            return;
          }
          startedRevision.value = -1;
          if (!gate.value || event.pointerType !== PointerType.TOUCH) {
            stateManager.fail();
            return;
          }
          const touch = event.changedTouches[0];
          if (touch) {
            reservedOrigin.value =
              reservedOrigin.value ||
              (!isWeb &&
                isReservedChromeOrigin(chromeGestureHosts.value, touch.absoluteX, touch.absoluteY));
            if (reservedOrigin.value) {
              stateManager.fail();
              return;
            }
          }
          recordOpenTouchDown({
            touch: event.changedTouches[0],
            windowHeight,
            bottomExclusionInset,
            touchStartX,
            touchStartY,
            stateManager,
          });
        })
        .onTouchesMove((event, stateManager) => {
          const touch = event.changedTouches[0];
          if (reservedOrigin.value || !touch || event.numberOfTouches !== 1) {
            stateManager.fail();
            return;
          }
          const deltaX = touch.absoluteX - touchStartX.value;
          const deltaY = touch.absoluteY - touchStartY.value;
          if (isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
            return;
          }

          const panIntent = resolveMobilePanelGestureIntent({
            enabled: gate.value,
            deltaX,
            deltaY,
            direction: 1,
            openGesturesBlocked: openGesturesBlocked.value,
            openEdge: openFromEdgeOnly ? { startX: touchStartX.value, windowWidth } : null,
          });
          if (
            !canBeginMobilePanelGesture({
              state: motionState.value,
              origin: "agent",
              destination: "agent-list",
              position: position.value,
            }) ||
            horizontalScroll?.isAnyScrolledRight.value ||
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
          startPosition.value = position.value;
          startedRevision.value = beginGesture({ origin: "agent", destination: "agent-list" });
        })
        .onUpdate((event) => {
          updateGesture(
            startedRevision.value,
            getMobilePanelGesturePosition({
              origin: "agent",
              destination: "agent-list",
              startPosition: startPosition.value,
              translationX: event.translationX,
              width,
            }),
          );
        })
        .onEnd((event, success) => {
          const target = resolveMobilePanelGestureTarget({
            origin: "agent",
            destination: "agent-list",
            position: position.value,
            translationX: event.translationX,
            velocityX: event.velocityX,
            width,
          });
          const result = finishGesture({
            startedRevision: startedRevision.value,
            target,
            success: success && !reservedOrigin.value,
          });
          if (result) {
            scheduleOnRN(commit, result);
          }
        })
        .onFinalize(() => {
          // On iOS, RNGH 2.32 resets _lastState before UIKit delivers touchesCancelled, so
          // onEnd is skipped when an active pan is cancelled by a system gesture.
          cancelGesture(startedRevision.value);
          startedRevision.value = -1;
          reservedOrigin.value = false;
        }),
    [
      chromeGestureHosts,
      reservedOrigin,
      beginGesture,
      bottomExclusionInset,
      cancelGesture,
      commit,
      finishGesture,
      gate,
      hasTouchScreen,
      horizontalScroll?.isAnyScrolledRight,
      leftOpenGestureRef,
      motionState,
      openFromEdgeOnly,
      openGesturesBlocked,
      position,
      startPosition,
      startedRevision,
      touchStartX,
      touchStartY,
      updateGesture,
      width,
      windowHeight,
      windowWidth,
    ],
  );
}

export function useCloseAgentListGesture(enabled = true) {
  const {
    beginGesture,
    cancelGesture,
    finishGesture,
    leftCloseGestureRef,
    motionState,
    position,
    updateGesture,
  } = useMobilePanelsRuntime();
  const { width } = useLeadingRegionLayout();
  const { touchScreen: hasTouchScreen } = usePointerCapabilities();
  const { startedRevision, startPosition, touchStartX, touchStartY } = useGestureState();
  const showMobileAgent = usePanelStore((state) => state.showMobileAgent);
  const commit = useRevisionCommit(showMobileAgent);
  const gate = useGestureGate(enabled);

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .withRef(leftCloseGestureRef)
        .enabled(hasTouchScreen)
        .manualActivation(true)
        .onTouchesDown((event, stateManager) => {
          if (isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
            return;
          }
          startedRevision.value = -1;
          if (!gate.value || event.pointerType !== PointerType.TOUCH) {
            stateManager.fail();
            return;
          }
          const touch = event.changedTouches[0];
          if (touch) {
            touchStartX.value = touch.absoluteX;
            touchStartY.value = touch.absoluteY;
          }
        })
        .onTouchesMove((event, stateManager) => {
          const touch = event.changedTouches[0];
          if (!touch || event.numberOfTouches !== 1) {
            stateManager.fail();
            return;
          }
          const deltaX = touch.absoluteX - touchStartX.value;
          const deltaY = touch.absoluteY - touchStartY.value;
          if (isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
            return;
          }

          const panIntent = resolveMobilePanelGestureIntent({
            enabled: gate.value,
            deltaX,
            deltaY,
            direction: -1,
            openGesturesBlocked: false,
            openEdge: null,
          });
          if (
            !canBeginMobilePanelGesture({
              state: motionState.value,
              origin: "agent-list",
              destination: "agent",
              position: position.value,
            }) ||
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
          startPosition.value = position.value;
          startedRevision.value = beginGesture({
            origin: "agent-list",
            destination: "agent",
          });
        })
        .onUpdate((event) => {
          updateGesture(
            startedRevision.value,
            getMobilePanelGesturePosition({
              origin: "agent-list",
              destination: "agent",
              startPosition: startPosition.value,
              translationX: event.translationX,
              width,
            }),
          );
        })
        .onEnd((event, success) => {
          const target = resolveMobilePanelGestureTarget({
            origin: "agent-list",
            destination: "agent",
            position: position.value,
            translationX: event.translationX,
            velocityX: event.velocityX,
            width,
          });
          const result = finishGesture({
            startedRevision: startedRevision.value,
            target,
            success,
          });
          if (result) {
            scheduleOnRN(commit, result);
          }
        })
        .onFinalize(() => {
          cancelGesture(startedRevision.value);
          startedRevision.value = -1;
        }),
    [
      beginGesture,
      cancelGesture,
      commit,
      gate,
      hasTouchScreen,
      finishGesture,
      leftCloseGestureRef,
      motionState,
      position,
      startPosition,
      startedRevision,
      touchStartX,
      touchStartY,
      updateGesture,
      width,
    ],
  );

  return { gesture, gestureRef: leftCloseGestureRef };
}

interface OpenFileExplorerGestureOptions {
  externalDestination?: boolean;
  enabled: boolean;
  onOpen: () => void;
}

export function useOpenFileExplorerGesture({
  enabled,
  onOpen,
  externalDestination = false,
}: OpenFileExplorerGestureOptions) {
  const {
    chromeGestureHosts,
    beginGesture,
    cancelGesture,
    finishGesture,
    leftOpenGestureRef,
    motionState,
    openGesturesBlocked,
    position,
    rightOpenGestureRef,
    updateGesture,
  } = useMobilePanelsRuntime();
  const { windowWidth, windowHeight, bottomExclusionInset } = useOpenTouchBounds();
  const { startedRevision, startPosition, touchStartX, touchStartY } = useGestureState();
  const commit = useRevisionCommit(onOpen);
  const reservedOrigin = useSharedValue(false);

  return useMemo(
    () =>
      Gesture.Pan()
        .withRef(rightOpenGestureRef)
        .simultaneousWithExternalGesture(leftOpenGestureRef)
        .enabled(enabled)
        .manualActivation(true)
        .onTouchesDown((event, stateManager) => {
          if (isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
            return;
          }
          startedRevision.value = -1;
          const touch = event.changedTouches[0];
          if (touch) {
            reservedOrigin.value =
              reservedOrigin.value ||
              (!isWeb &&
                isReservedChromeOrigin(chromeGestureHosts.value, touch.absoluteX, touch.absoluteY));
            if (reservedOrigin.value) {
              stateManager.fail();
              return;
            }
          }
          recordOpenTouchDown({
            touch: event.changedTouches[0],
            windowHeight,
            bottomExclusionInset,
            touchStartX,
            touchStartY,
            stateManager,
          });
        })
        .onTouchesMove((event, stateManager) => {
          const touch = event.changedTouches[0];
          if (reservedOrigin.value || !touch || event.numberOfTouches !== 1) {
            stateManager.fail();
            return;
          }
          const deltaX = touch.absoluteX - touchStartX.value;
          const deltaY = touch.absoluteY - touchStartY.value;
          if (isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
            return;
          }

          const panIntent = resolveMobilePanelGestureIntent({
            enabled: enabled,
            deltaX,
            deltaY,
            direction: -1,
            openGesturesBlocked: openGesturesBlocked.value,
            openEdge: isWeb ? { startX: touchStartX.value, windowWidth } : null,
          });
          if (
            !canBeginMobilePanelGesture({
              state: motionState.value,
              origin: "agent",
              destination: "file-explorer",
              position: position.value,
            }) ||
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
          startPosition.value = position.value;
          startedRevision.value = beginGesture({
            origin: "agent",
            destination: "file-explorer",
          });
        })
        .onUpdate((event) => {
          // An external destination is opened by the caller, so no local panel follows the finger.
          if (externalDestination) return;
          updateGesture(
            startedRevision.value,
            getMobilePanelGesturePosition({
              origin: "agent",
              destination: "file-explorer",
              startPosition: startPosition.value,
              translationX: event.translationX,
              width: windowWidth,
            }),
          );
        })
        .onEnd((event, success) => {
          const target = resolveMobilePanelGestureTarget({
            origin: "agent",
            destination: "file-explorer",
            position: position.value,
            translationX: event.translationX,
            velocityX: event.velocityX,
            width: windowWidth,
          });
          const ownsGesture = isMobilePanelGestureCurrent(motionState.value, startedRevision.value);
          const result = finishGesture({
            startedRevision: startedRevision.value,
            target: externalDestination ? "agent" : target,
            success: success && !reservedOrigin.value,
          });
          const opensExternal =
            externalDestination &&
            (event.translationX < -windowWidth / 3 || event.velocityX < -500);
          if (opensExternal && ownsGesture && success && !reservedOrigin.value) {
            scheduleOnRN(commit, {
              startedRevision: startedRevision.value,
              origin: "agent",
              target: "agent",
            });
          } else if (result) {
            scheduleOnRN(commit, result);
          }
        })
        .onFinalize(() => {
          cancelGesture(startedRevision.value);
          startedRevision.value = -1;
          reservedOrigin.value = false;
        }),
    [
      beginGesture,
      bottomExclusionInset,
      cancelGesture,
      chromeGestureHosts,
      reservedOrigin,
      commit,
      enabled,
      externalDestination,
      finishGesture,
      leftOpenGestureRef,
      motionState,
      openGesturesBlocked,
      position,
      rightOpenGestureRef,
      startPosition,
      startedRevision,
      touchStartX,
      touchStartY,
      updateGesture,
      windowHeight,
      windowWidth,
    ],
  );
}

export const FileExplorerCloseGestureContext = createContext<RefObject<
  GestureType | undefined
> | null>(null);

export function useCloseFileExplorerGesture(enabled = true) {
  const rightCloseGestureRef = useRef<GestureType | undefined>(undefined);
  const { beginGesture, cancelGesture, finishGesture, motionState, position, updateGesture } =
    useMobilePanelsRuntime();
  const { width: windowWidth } = useViewportSnapshot();
  const { startedRevision, startPosition, touchStartX, touchStartY } = useGestureState();
  const horizontalScroll = useHorizontalScrollOptional();
  const showMobileAgent = usePanelStore((state) => state.showMobileAgent);
  const commit = useRevisionCommit(showMobileAgent);

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .withRef(rightCloseGestureRef)
        .enabled(enabled)
        .manualActivation(true)
        .onTouchesDown((event) => {
          if (isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
            return;
          }
          startedRevision.value = -1;
          const touch = event.changedTouches[0];
          if (touch) {
            touchStartX.value = touch.absoluteX;
            touchStartY.value = touch.absoluteY;
          }
        })
        .onTouchesMove((event, stateManager) => {
          const touch = event.changedTouches[0];
          if (!touch || event.numberOfTouches !== 1) {
            stateManager.fail();
            return;
          }
          const deltaX = touch.absoluteX - touchStartX.value;
          const deltaY = touch.absoluteY - touchStartY.value;
          if (isMobilePanelGestureCurrent(motionState.value, startedRevision.value)) {
            return;
          }

          const panIntent = resolveMobilePanelGestureIntent({
            enabled: enabled,
            deltaX,
            deltaY,
            direction: 1,
            openGesturesBlocked: false,
            openEdge: null,
          });
          if (
            !canBeginMobilePanelGesture({
              state: motionState.value,
              origin: "file-explorer",
              destination: "agent",
              position: position.value,
            }) ||
            horizontalScroll?.activeGestureStartedScrolled.value ||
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
          startPosition.value = position.value;
          startedRevision.value = beginGesture({
            origin: "file-explorer",
            destination: "agent",
          });
        })
        .onUpdate((event) => {
          updateGesture(
            startedRevision.value,
            getMobilePanelGesturePosition({
              origin: "file-explorer",
              destination: "agent",
              startPosition: startPosition.value,
              translationX: event.translationX,
              width: windowWidth,
            }),
          );
        })
        .onEnd((event, success) => {
          const target = resolveMobilePanelGestureTarget({
            origin: "file-explorer",
            destination: "agent",
            position: position.value,
            translationX: event.translationX,
            velocityX: event.velocityX,
            width: windowWidth,
          });
          const result = finishGesture({
            startedRevision: startedRevision.value,
            target,
            success,
          });
          if (result) {
            scheduleOnRN(commit, result);
          }
        })
        .onFinalize(() => {
          cancelGesture(startedRevision.value);
          startedRevision.value = -1;
        }),
    [
      enabled,
      beginGesture,
      cancelGesture,
      commit,
      finishGesture,
      horizontalScroll?.activeGestureStartedScrolled,
      motionState,
      position,
      rightCloseGestureRef,
      startPosition,
      startedRevision,
      touchStartX,
      touchStartY,
      updateGesture,
      windowWidth,
    ],
  );

  return { gesture, gestureRef: rightCloseGestureRef };
}

export function useFileExplorerCloseGestureRef() {
  return useContext(FileExplorerCloseGestureContext);
}
