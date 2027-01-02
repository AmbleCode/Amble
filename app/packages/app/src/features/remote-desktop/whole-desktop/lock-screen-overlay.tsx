import { encodeElevatedBase64 } from "@getpaseo/protocol/desktop-elevated-channel";
import type { ElevatedScreenPicture } from "@getpaseo/protocol/desktop-elevated-screen";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Keyboard,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { lockScreenKeyPress, lockScreenPoint, lockScreenTyping } from "./lock-screen-typing";

/**
 * The lock screen of a Windows computer on a phone. It covers the stream for as
 * long as the computer is locked; a tap clicks, and the keyboard types into the
 * computer. Every event goes to `send`, which seals it or drops it; nothing here
 * reaches the ordinary input path, because it may be part of a password.
 *
 * The field is a password field that asks the keyboard to keep nothing: no
 * suggestions, correction, learning or autofill, as far as each system allows.
 * It is emptied whenever the keyboard closes.
 */
export function LockScreenOverlay({
  picture,
  label,
  send,
  returnLabel,
  onReturn,
  keyboardLabel,
}: {
  picture: ElevatedScreenPicture | null;
  label: string;
  send(event: StreamInputEvent, madeOn: number | undefined): void;
  returnLabel: string;
  onReturn?: () => void;
  keyboardLabel?: string;
}) {
  const madeOn = picture?.lock;
  const field = useRef<EditingTextInputHandle>(null);
  const typed = useRef("");
  const size = useRef({ width: 0, height: 0 });
  const [typing, setTyping] = useState(false);
  const source = useMemo(
    () =>
      picture ? { uri: `data:image/jpeg;base64,${encodeElevatedBase64(picture.jpeg)}` } : null,
    [picture],
  );
  const sendAll = useCallback(
    (events: StreamInputEvent[]) => {
      for (const event of events) send(event, madeOn);
    },
    [send, madeOn],
  );
  const empty = useCallback(() => {
    typed.current = "";
    field.current?.replaceText("");
  }, []);
  // What was typed belongs to one lock screen; the next one starts with an empty box.
  useEffect(empty, [madeOn, empty]);
  const onChangeText = useCallback(
    (text: string) => {
      // With no picture nothing is taken, so it must not count as typed.
      if (madeOn === undefined) {
        empty();
        return;
      }
      sendAll(lockScreenTyping(typed.current, text));
      typed.current = text;
    },
    [sendAll, madeOn, empty],
  );
  const onKeyPress = useCallback(
    (event: { nativeEvent: { key: string } }) => {
      // With text in the field the change itself carries the Backspace.
      if (event.nativeEvent.key === "Backspace" && typed.current === "")
        sendAll(lockScreenKeyPress("Backspace"));
    },
    [sendAll],
  );
  const onSubmit = useCallback(() => {
    sendAll(lockScreenKeyPress("Enter"));
    empty();
  }, [sendAll, empty]);
  const onFocus = useCallback(() => setTyping(true), []);
  const onBlur = useCallback(() => {
    setTyping(false);
    empty();
  }, [empty]);
  const toggleKeyboard = useCallback(() => {
    if (typing) {
      field.current?.blur();
      Keyboard.dismiss();
    } else field.current?.focus();
  }, [typing]);
  const pressTab = useCallback(() => sendAll(lockScreenKeyPress("Tab")), [sendAll]);
  const pressEscape = useCallback(() => sendAll(lockScreenKeyPress("Escape")), [sendAll]);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    size.current = { width, height };
  }, []);
  const claim = useCallback(() => true, []);
  const onRelease = useCallback(
    (event: GestureResponderEvent) => {
      if (!picture) return;
      const at = lockScreenPoint(
        { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY },
        size.current,
        picture,
      );
      if (!at) return;
      const click = { kind: "pointer", ...at, button: "left", space: "normalized" } as const;
      sendAll([
        { ...click, down: true },
        { ...click, down: false },
      ]);
    },
    [picture, sendAll],
  );

  return (
    <View style={styles.surface} testID="desktop-lock-screen">
      <View
        style={styles.screen}
        onLayout={onLayout}
        onStartShouldSetResponder={claim}
        onResponderRelease={onRelease}
        accessible
        accessibilityLabel={label}
      >
        {source ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Image source={source} style={styles.image} resizeMode="contain" fadeDuration={0} />
          </View>
        ) : null}
      </View>
      <View style={styles.field}>
        <FormTextInput
          ref={field}
          testID="desktop-lock-screen-field"
          secureTextEntry
          autoCorrect={false}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          importantForAutofill="no"
          // A one-time code is the content type iOS neither saves nor suggests passwords for.
          textContentType="oneTimeCode"
          submitBehavior="submit"
          caretHidden
          onChangeText={onChangeText}
          onKeyPress={onKeyPress}
          onSubmitEditing={onSubmit}
          onFocus={onFocus}
          onBlur={onBlur}
        />
      </View>
      <View style={styles.bar}>
        <Button size="sm" onPress={toggleKeyboard}>
          {keyboardLabel}
        </Button>
        <Button size="sm" variant="secondary" onPress={pressTab}>
          Tab
        </Button>
        <Button size="sm" variant="secondary" onPress={pressEscape}>
          Esc
        </Button>
        {onReturn ? (
          <Button size="sm" variant="secondary" onPress={onReturn}>
            {returnLabel}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#000",
    zIndex: 2,
  },
  screen: { flex: 1 },
  image: { width: "100%", height: "100%" },
  field: { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" },
  bar: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 8, padding: 8 },
});
