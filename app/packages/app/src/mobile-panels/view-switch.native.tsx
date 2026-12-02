import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { AppState, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useAnimatedRef, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useMobilePanelsRuntimeOptional } from "./provider";
import { viewSwitchDirection, type ViewSwitchDirection } from "./view-switch-model";

interface ChromePolicy {
  revision: number;
  enabled: boolean;
  left: boolean;
  right: boolean;
}
interface ChromeStream {
  revision: number;
  id: number;
  x: number;
  y: number;
  direction: ViewSwitchDirection | null;
  canceled: boolean;
}

let nextChromeHostOwner = 0;

/** Native arbitration is limited to the existing navigation chrome's hit area. */
export function ViewSwitchGesture({
  children,
  style,
  enabled = true,
  visible = true,
  scopeKey,
  onSwipeLeft,
  onSwipeRight,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  enabled?: boolean;
  visible?: boolean;
  scopeKey: string;
  onSwipeLeft?(): void;
  onSwipeRight?(): void;
}) {
  const runtime = useMobilePanelsRuntimeOptional();
  const leftOpenGestureRef = runtime?.leftOpenGestureRef;
  const rightOpenGestureRef = runtime?.rightOpenGestureRef;
  const registerChromeGestureHost = runtime?.registerChromeGestureHost;
  const hostRef = useAnimatedRef<View>();
  // Unistyles treats a forwarded ref's return as cleanup; animated refs return a Fabric object.
  const attachHostRef = useCallback(
    (host: View | null): void => {
      hostRef(host);
    },
    [hostRef],
  );
  const hostOwner = useRef<number | null>(null);
  if (hostOwner.current === null) hostOwner.current = ++nextChromeHostOwner;
  useLayoutEffect(() => {
    const owner = hostOwner.current!;
    registerChromeGestureHost?.(owner, visible ? hostRef : null);
    return () => registerChromeGestureHost?.(owner, null);
  }, [hostRef, registerChromeGestureHost, visible]);
  const { width } = useWindowDimensions();
  const hasLeft = !!onSwipeLeft;
  const hasRight = !!onSwipeRight;
  const latest = useRef({
    enabled,
    visible,
    scopeKey,
    width,
    left: !!onSwipeLeft,
    right: !!onSwipeRight,
    onSwipeLeft,
    onSwipeRight,
  });
  const revision = useRef(0);
  const previous = latest.current;
  if (
    previous.enabled !== enabled ||
    previous.visible !== visible ||
    previous.scopeKey !== scopeKey ||
    previous.width !== width ||
    previous.left !== !!onSwipeLeft ||
    previous.right !== !!onSwipeRight
  )
    revision.current++;
  latest.current = {
    enabled,
    visible,
    scopeKey,
    width,
    left: !!onSwipeLeft,
    right: !!onSwipeRight,
    onSwipeLeft,
    onSwipeRight,
  };
  const available = useRef(AppState.currentState === "active");
  const mounted = useRef(false);
  const committed = useRef(0);
  const policy = useSharedValue<ChromePolicy>({
    revision: 0,
    enabled: false,
    left: false,
    right: false,
  });
  const stream = useSharedValue<ChromeStream | null>(null);
  const nextId = useSharedValue(0);

  const publishPolicy = useCallback(() => {
    const current = latest.current;
    policy.value = {
      revision: revision.current,
      enabled: mounted.current && available.current && current.visible && current.enabled,
      left: current.left,
      right: current.right,
    };
  }, [policy]);
  // RN's revision fence changes immediately; shared policy is delivered to UI before future commits.
  useLayoutEffect(() => {
    publishPolicy();
  }, [enabled, visible, scopeKey, width, hasLeft, hasRight, publishPolicy]);
  useEffect(() => {
    mounted.current = true;
    publishPolicy();
    const invalidate = (active: boolean) => {
      available.current = active;
      revision.current++;
      publishPolicy();
    };
    const change = AppState.addEventListener("change", (state) => invalidate(state === "active"));
    const blur = AppState.addEventListener("blur", () => invalidate(false));
    const focus = AppState.addEventListener("focus", () =>
      invalidate(AppState.currentState === "active"),
    );
    return () => {
      mounted.current = false;
      invalidate(false);
      change.remove();
      blur.remove();
      focus.remove();
    };
  }, [publishPolicy]);

  const commit = useCallback(
    (startedRevision: number, id: number, direction: ViewSwitchDirection) => {
      if (
        !mounted.current ||
        !available.current ||
        !latest.current.enabled ||
        !latest.current.visible ||
        startedRevision !== revision.current ||
        id <= committed.current
      )
        return;
      committed.current = id;
      if (direction === "left") latest.current.onSwipeLeft?.();
      else latest.current.onSwipeRight?.();
    },
    [],
  );

  const pan = useMemo(() => {
    const gesture = Gesture.Pan()
      .enabled(enabled && visible)
      .manualActivation(true)
      .onTouchesDown((event) => {
        "worklet";
        if (stream.value) {
          stream.value = { ...stream.value, canceled: true };
          return;
        }
        const touch = event.allTouches[0];
        if (!touch) return;
        nextId.value++;
        stream.value = {
          revision: policy.value.revision,
          id: nextId.value,
          x: touch.absoluteX,
          y: touch.absoluteY,
          direction: null,
          canceled: !policy.value.enabled || event.numberOfTouches !== 1,
        };
      })
      .onTouchesMove((event, manager) => {
        "worklet";
        const started = stream.value;
        const touch = event.allTouches[0];
        if (!started || !touch) return;
        const dx = touch.absoluteX - started.x;
        const dy = touch.absoluteY - started.y;
        if (
          started.canceled ||
          started.revision !== policy.value.revision ||
          !policy.value.enabled ||
          event.numberOfTouches !== 1 ||
          ((started.direction || Math.abs(dy) >= 16) && Math.abs(dy) > Math.abs(dx))
        ) {
          stream.value = { ...started, canceled: true };
          return;
        }
        const direction = viewSwitchDirection({ dx, dy, touches: event.numberOfTouches });
        if (!started.direction && direction) {
          if (!(direction === "left" ? policy.value.left : policy.value.right)) {
            stream.value = { ...started, canceled: true };
            return;
          }
          stream.value = { ...started, direction };
          manager.activate();
        }
      })
      .onTouchesUp((_event, manager) => {
        "worklet";
        // Parent opening recognizers reject this reserved origin at DOWN, before awaiting ACTIVE.
        // Keep tap recognition unchanged: an unactivated chrome pan still fails on release.
        if (!stream.value?.direction) manager.fail();
      })
      .onTouchesCancelled(() => {
        "worklet";
        if (stream.value) stream.value = { ...stream.value, canceled: true };
      })
      .onEnd((event, success) => {
        "worklet";
        const started = stream.value;
        stream.value = null;
        if (!started) return;
        // Android resets translation at activation: absolute coordinates retain the full drag.
        const direction = viewSwitchDirection({
          dx: event.absoluteX - started.x,
          dy: event.absoluteY - started.y,
          touches: 0,
          completing: true,
        });
        if (
          !success ||
          started.canceled ||
          !policy.value.enabled ||
          started.revision !== policy.value.revision ||
          !direction ||
          direction !== started.direction
        )
          return;
        scheduleOnRN(commit, started.revision, started.id, direction);
      })
      .onFinalize(() => {
        "worklet";
        stream.value = null;
      });
    if (leftOpenGestureRef && rightOpenGestureRef)
      gesture.blocksExternalGesture(leftOpenGestureRef, rightOpenGestureRef);
    return gesture;
  }, [enabled, visible, leftOpenGestureRef, rightOpenGestureRef, policy, stream, nextId, commit]);
  return (
    <GestureDetector gesture={pan}>
      <View ref={attachHostRef} collapsable={false} style={style}>
        {children}
      </View>
    </GestureDetector>
  );
}
