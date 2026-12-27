import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
  type TextInputKeyPressEventData,
} from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
// The field is never seen; it only takes the keyboard.
// oxlint-disable-next-line paseo/no-raw-text-input
import { EditingTextInput, type EditingTextInputHandle } from "@/components/ui/text-input";
import type { LiveInputEvent } from "./live-browser";
import { pressKey, sendText, textChange } from "./live-input";
import { PhoneKeys } from "./live-keys";
import { pointToPage } from "./live-browser-model";

export interface LiveSurfaceProps {
  /** The size of the picture being shown, or null while there is none to point at. */
  frame: { width: number; height: number } | null;
  send(event: LiveInputEvent): void;
  children: ReactNode;
}

/** A finger that travels this far is scrolling, not tapping. */
const TAP_SLOP = 8;
/** Kept in the field so that rubbing out still changes it once nothing else is left. */
const SENTINEL = " ";

/** Phones: tap to click and to bring up the keyboard, drag to scroll. */
export function LiveSurface({ frame, send, children }: LiveSurfaceProps) {
  const { t } = useTranslation();
  const inputRef = useRef<EditingTextInputHandle>(null);
  const size = useRef({ width: 0, height: 0 });
  const finger = useRef<{ x: number; y: number; scrolled: boolean } | null>(null);
  const typed = useRef(SENTINEL);
  const [focused, setFocused] = useState(false);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    size.current = event.nativeEvent.layout;
  }, []);
  const locate = useCallback(
    (event: GestureResponderEvent) =>
      frame
        ? pointToPage({
            x: event.nativeEvent.locationX,
            y: event.nativeEvent.locationY,
            viewWidth: size.current.width,
            viewHeight: size.current.height,
            pageWidth: frame.width,
            pageHeight: frame.height,
          })
        : null,
    [frame],
  );
  const claim = useCallback(() => true, []);
  const refuse = useCallback(() => false, []);
  const onGrant = useCallback((event: GestureResponderEvent) => {
    const { pageX, pageY } = event.nativeEvent;
    finger.current = { x: pageX, y: pageY, scrolled: false };
  }, []);
  const onMove = useCallback(
    (event: GestureResponderEvent) => {
      const from = finger.current;
      if (!from || !frame) return;
      const { pageX, pageY } = event.nativeEvent;
      const deltaX = from.x - pageX;
      const deltaY = from.y - pageY;
      if (!from.scrolled && Math.hypot(deltaX, deltaY) < TAP_SLOP) return;
      finger.current = { x: pageX, y: pageY, scrolled: true };
      const point = locate(event);
      const scale = size.current.width ? frame.width / size.current.width : 1;
      if (point) send({ type: "wheel", ...point, deltaX: deltaX * scale, deltaY: deltaY * scale });
    },
    [frame, locate, send],
  );
  const onTap = useCallback(
    (event: GestureResponderEvent) => {
      const tapped = finger.current && !finger.current.scrolled;
      finger.current = null;
      if (!tapped) return;
      inputRef.current?.focus();
      const point = locate(event);
      if (!point) return;
      send({ type: "mouse", action: "down", button: "left", ...point });
      send({ type: "mouse", action: "up", button: "left", ...point });
    },
    [locate, send],
  );

  const reset = useCallback(() => {
    typed.current = SENTINEL;
    inputRef.current?.replaceText(SENTINEL);
  }, []);
  const onChangeText = useCallback(
    (next: string) => {
      const change = textChange(typed.current, next);
      typed.current = next;
      for (let index = 0; index < change.erased; index += 1) pressKey(send, "Backspace");
      sendText(send, change.typed);
      if (!next) reset();
    },
    [reset, send],
  );
  const onSubmit = useCallback(() => {
    pressKey(send, "Enter");
    reset();
  }, [reset, send]);
  // A hardware keyboard on a tablet reports Tab here; the phone keyboard never does.
  const onKeyPress = useCallback(
    (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
      if (event.nativeEvent.key === "Tab") pressKey(send, "Tab");
    },
    [send],
  );
  const onKey = useCallback((key: string) => pressKey(send, key), [send]);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);

  return (
    <>
      <View
        onLayout={onLayout}
        onStartShouldSetResponder={claim}
        onResponderTerminationRequest={refuse}
        onResponderGrant={onGrant}
        onResponderMove={onMove}
        onResponderRelease={onTap}
        testID="bot-live-surface"
      >
        <View pointerEvents="none">{children}</View>
      </View>
      <EditingTextInput
        ref={inputRef}
        accessibilityLabel={t("Browser page")}
        initialValue={SENTINEL}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        onKeyPress={onKeyPress}
        onFocus={onFocus}
        onBlur={onBlur}
        submitBehavior="submit"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        caretHidden
        style={styles.field}
      />
      {focused ? <PhoneKeys onKey={onKey} /> : null}
    </>
  );
}

// Present for the keyboard only.
const styles = StyleSheet.create({
  field: { position: "absolute", width: 1, height: 1, opacity: 0 },
});
