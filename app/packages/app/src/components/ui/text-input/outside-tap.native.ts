import { useCallback, useRef } from "react";
import { TextInput, type GestureResponderEvent } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";

type FocusedInput = ReturnType<typeof TextInput.State.currentlyFocusedInput>;
// RN also exposes its registered-input lookup at runtime. This excludes a newly
// tapped field before its asynchronous focus event reaches the JS focus state.
const inputState = TextInput.State as typeof TextInput.State & {
  isTextInput?(target: unknown): boolean;
};

function touchPoint(event: GestureResponderEvent) {
  const point = event.nativeEvent.changedTouches[0] ?? event.nativeEvent;
  return { x: point.pageX, y: point.pageY, time: event.nativeEvent.timestamp ?? event.timeStamp };
}

/** Observe taps without taking the responder away from buttons or scrolling. */
export function useKeyboardDismissOnOutsideTap(enabled: boolean) {
  const tap = useRef<{ input: FocusedInput; x: number; y: number; time: number } | null>(null);
  const cancel = useCallback(() => {
    tap.current = null;
  }, []);
  const begin = useCallback(
    (event: GestureResponderEvent) => {
      const input =
        enabled && KeyboardController.isVisible() ? TextInput.State.currentlyFocusedInput() : null;
      const target: unknown = event.target;
      const point = touchPoint(event);
      tap.current =
        input &&
        target !== input &&
        !inputState.isTextInput?.(target) &&
        event.nativeEvent.touches.length === 1
          ? { input, ...point }
          : null;
      return false;
    },
    [enabled],
  );
  const move = useCallback(
    (event: GestureResponderEvent) => {
      const pending = tap.current;
      const point = touchPoint(event);
      if (
        pending &&
        (event.nativeEvent.touches.length !== 1 ||
          Math.hypot(point.x - pending.x, point.y - pending.y) > 10)
      )
        cancel();
    },
    [cancel],
  );
  const end = useCallback(
    (event: GestureResponderEvent) => {
      const pending = tap.current;
      const point = touchPoint(event);
      cancel();
      if (
        !enabled ||
        !pending ||
        event.nativeEvent.touches.length !== 0 ||
        point.time - pending.time > 350 ||
        Math.hypot(point.x - pending.x, point.y - pending.y) > 10 ||
        TextInput.State.currentlyFocusedInput() !== pending.input
      )
        return;
      // Native dismissal also closes the IME for the paste-capable text input.
      // The captured identity prevents a tap from closing a newly focused field.
      void KeyboardController.dismiss();
      TextInput.State.blurTextInput(pending.input);
    },
    [cancel, enabled],
  );
  return {
    onStartShouldSetResponderCapture: begin,
    onTouchMove: move,
    onTouchEnd: end,
    onTouchCancel: cancel,
  };
}
