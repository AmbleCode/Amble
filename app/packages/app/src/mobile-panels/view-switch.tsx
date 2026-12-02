import { useCallback, useMemo, useRef, type ReactNode } from "react";
import {
  PanResponder,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { viewSwitchDirection, type ViewSwitchDirection } from "./view-switch-model";

/** Wrap existing navigation chrome only; viewed content keeps all of its input. */
export function ViewSwitchGesture({
  children,
  style,
  enabled = true,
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
  const latest = useRef({ enabled, scopeKey, onSwipeLeft, onSwipeRight });
  latest.current = { enabled, scopeKey, onSwipeLeft, onSwipeRight };
  const gesture = useRef<{
    scope: string;
    direction: ViewSwitchDirection;
    canceled: boolean;
  } | null>(null);
  const touchStream = useRef<{ scope: string; canceled: boolean } | null>(null);
  if (gesture.current && (!enabled || gesture.current.scope !== scopeKey))
    gesture.current.canceled = true;
  if (touchStream.current && (!enabled || touchStream.current.scope !== scopeKey))
    touchStream.current.canceled = true;
  const endTouch = useCallback((event: GestureResponderEvent) => {
    if (event.nativeEvent.touches.length === 0) touchStream.current = null;
  }, []);
  const cancelTouch = useCallback(() => {
    touchStream.current = null;
    gesture.current = null;
  }, []);
  const responder = useMemo(() => {
    const observeIntent = (state: PanResponderGestureState) => {
      touchStream.current ??= { scope: latest.current.scopeKey, canceled: !latest.current.enabled };
      if (
        state.numberActiveTouches > 1 ||
        (Math.abs(state.dy) >= 16 && Math.abs(state.dy) > Math.abs(state.dx))
      )
        touchStream.current.canceled = true;
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (_event, state) => {
        touchStream.current ??= {
          scope: latest.current.scopeKey,
          canceled: !latest.current.enabled,
        };
        if (state.numberActiveTouches > 1) touchStream.current.canceled = true;
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_event, state) => {
        observeIntent(state);
        return false;
      },
      onMoveShouldSetPanResponder: (_event, state) => {
        observeIntent(state);
        const direction = viewSwitchDirection({
          dx: state.dx,
          dy: state.dy,
          touches: state.numberActiveTouches,
        });
        const eligible =
          latest.current.enabled &&
          !touchStream.current?.canceled &&
          !!direction &&
          !!(direction === "left" ? latest.current.onSwipeLeft : latest.current.onSwipeRight);
        if (eligible && direction)
          gesture.current = { scope: latest.current.scopeKey, direction, canceled: false };
        return eligible;
      },
      onPanResponderGrant: () => {
        // PanResponder resets dx/dy on grant; the begin decision owns direction.
        if (gesture.current?.scope !== latest.current.scopeKey) gesture.current = null;
      },
      onPanResponderMove: (_event, state) => {
        if (
          gesture.current &&
          (state.numberActiveTouches > 1 || Math.abs(state.dy) > Math.abs(state.dx))
        )
          gesture.current.canceled = true;
      },
      onPanResponderRelease: (_event, state) => {
        const started = gesture.current;
        gesture.current = null;
        touchStream.current = null;
        const current = latest.current;
        const direction = viewSwitchDirection({
          dx: state.dx,
          dy: state.dy,
          touches: state.numberActiveTouches,
          completing: true,
        });
        if (
          !started ||
          started.canceled ||
          !current.enabled ||
          started.scope !== current.scopeKey ||
          direction !== started.direction
        )
          return;
        if (direction === "left") current.onSwipeLeft?.();
        else current.onSwipeRight?.();
      },
      onPanResponderTerminate: () => {
        gesture.current = null;
        if (touchStream.current) touchStream.current.canceled = true;
      },
      onPanResponderTerminationRequest: () => true,
    });
  }, []);
  return (
    <View
      style={style}
      {...responder.panHandlers}
      onTouchEnd={endTouch}
      onTouchCancel={cancelTouch}
    >
      {children}
    </View>
  );
}
