// `react-native` as shared Bots screens import it. Everything is React Native's own, except the
// views that take class names (`className` and `<part>ClassName`), which resolve through the class
// table, and the few pieces Amble draws its own way: presses (PressHighlight), spinners
// (LoadingSpinner) and alerts (the app's confirm dialog on web and desktop).
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useRef,
  type ReactElement,
  type Ref,
} from "react";
import {
  Alert as NativeAlert,
  Image as NativeImage,
  Text as NativeText,
  View as NativeView,
  type ActivityIndicatorProps,
  type AlertButton,
  type FlatList as NativeFlatList,
  type FlatListProps,
  type ImageProps,
  type PressableProps,
  type PressableStateCallbackType,
  type ScrollView as NativeScrollView,
  type ScrollViewProps,
  type TextInputProps,
  type TextProps,
  type ViewProps,
} from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { PressHighlight } from "@/components/ui/press-highlight";
import { EditingTextInput, type EditingTextInputHandle } from "@/components/ui/text-input";
import { FlatList as AppFlatList, ScrollView as AppScrollView } from "@/components/ui/scroll-view";
import { isNative } from "@/constants/platform";
import type { Theme } from "@/styles/theme";
import { confirmDialog } from "@/utils/confirm-dialog";
import { notePersonPress, pressedByPerson } from "../../seams/person";
import { botsColor } from "../tokens";
import { translateChildren, translateLabel, translateNow, useBotsLocale } from "../strings";
import { classStyleOf } from "./class-style";
import { useShownText } from "./heroui/input";

// What shared screens use from React Native as it is.
export {
  AccessibilityInfo,
  AppState,
  BackHandler,
  Dimensions,
  I18nManager,
  Keyboard,
  Linking,
  PixelRatio,
  Platform,
  RefreshControl,
  Share,
  StatusBar,
  StyleSheet,
  useColorScheme,
  useWindowDimensions,
} from "react-native";
export type {
  ColorValue,
  FlatListProps,
  GestureResponderEvent,
  HostInstance,
  ImageProps,
  ImageStyle,
  KeyboardTypeOptions,
  LayoutChangeEvent,
  ListRenderItem,
  ListRenderItemInfo,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PressableProps,
  RefreshControlProps,
  ScrollViewProps,
  StyleProp,
  TextInputProps,
  TextProps,
  TextStyle,
  ViewProps,
  ViewStyle,
} from "react-native";

type Classed<P> = P & { className?: string };

export const View = forwardRef<NativeView, Classed<ViewProps>>(function View(
  { className, style, accessibilityLabel, ...props },
  ref,
) {
  const locale = useBotsLocale();
  return (
    <NativeView
      ref={ref}
      {...props}
      accessibilityLabel={translateLabel(accessibilityLabel, locale)}
      style={[classStyleOf(className), style]}
    />
  );
});

export const Text = forwardRef<NativeText, Classed<TextProps>>(function Text(
  { className, style, children, accessibilityLabel, accessibilityHint, ...props },
  ref,
) {
  const locale = useBotsLocale();
  return (
    <NativeText
      ref={ref}
      {...props}
      accessibilityLabel={translateLabel(accessibilityLabel, locale)}
      accessibilityHint={translateLabel(accessibilityHint, locale)}
      style={[styles.text, classStyleOf(className), style]}
    >
      {translateChildren(children, locale)}
    </NativeText>
  );
});

export const Image = forwardRef<NativeImage, Classed<ImageProps>>(function Image(
  { className, style, ...props },
  ref,
) {
  return <NativeImage ref={ref} {...props} style={[classStyleOf(className), style]} />;
});

/**
 * A text control: the app's editing input, which owns IME safety and editing focus. A `value`
 * given from outside is shown when it changes; the person's typing flows out through
 * `onChangeText`.
 */
export const TextInput = forwardRef<
  EditingTextInputHandle,
  Classed<Omit<TextInputProps, "defaultValue">> & { defaultValue?: string }
>(function TextInput(
  { className, style, value, defaultValue, placeholder, accessibilityLabel, ...props },
  ref,
) {
  const locale = useBotsLocale();
  const editor = useRef<EditingTextInputHandle>(null);
  useImperativeHandle(ref, () => editor.current as EditingTextInputHandle, []);
  useShownText(editor, value);
  return (
    <EditingTextInput
      ref={editor}
      {...props}
      placeholder={translateLabel(placeholder, locale)}
      accessibilityLabel={translateLabel(accessibilityLabel, locale)}
      initialValue={value ?? defaultValue}
      style={[styles.text, classStyleOf(className), style]}
    />
  );
});

export const ScrollView = forwardRef<
  NativeScrollView,
  Classed<ScrollViewProps> & { contentContainerClassName?: string }
>(function ScrollView(
  { className, contentContainerClassName, style, contentContainerStyle, ...props },
  ref,
) {
  return (
    <AppScrollView
      ref={ref}
      {...props}
      style={[classStyleOf(className), style]}
      contentContainerStyle={[classStyleOf(contentContainerClassName), contentContainerStyle]}
    />
  );
});

function ClassedFlatList<Item>(
  {
    className,
    contentContainerClassName,
    style,
    contentContainerStyle,
    ...props
  }: Classed<FlatListProps<Item>> & { contentContainerClassName?: string },
  ref: Ref<NativeFlatList<Item>>,
) {
  return (
    <AppFlatList
      ref={ref}
      {...props}
      style={[classStyleOf(className), style]}
      contentContainerStyle={[classStyleOf(contentContainerClassName), contentContainerStyle]}
    />
  );
}

export const FlatList = forwardRef(ClassedFlatList) as <Item>(
  props: Classed<FlatListProps<Item>> & {
    contentContainerClassName?: string;
    ref?: Ref<NativeFlatList<Item>>;
  },
) => ReactElement;

/**
 * A press target. Amble's PressHighlight owns the feedback; `active:` classes apply while it is
 * pressed and `disabled:` classes while it is disabled. A press is noted as the person's own.
 */
export const Pressable = forwardRef<NativeView, Classed<PressableProps>>(function Pressable(
  { className, style, disabled, onPress, accessibilityLabel, accessibilityHint, ...props },
  ref,
) {
  const locale = useBotsLocale();
  const stateStyle = useCallback(
    (state: PressableStateCallbackType) => [
      classStyleOf(className),
      state.pressed ? classStyleOf(className, "active") : null,
      disabled ? classStyleOf(className, "disabled") : null,
      typeof style === "function" ? style(state) : style,
    ],
    [className, disabled, style],
  );
  return (
    <PressHighlight
      ref={ref}
      {...props}
      accessibilityLabel={translateLabel(accessibilityLabel, locale)}
      accessibilityHint={translateLabel(accessibilityHint, locale)}
      onPress={pressedByPerson(onPress ?? undefined)}
      disabled={disabled}
      style={stateStyle}
    />
  );
});

const QuietSpinner = withUnistyles(LoadingSpinner, (theme: Theme) => ({
  color: botsColor(theme, "muted-foreground"),
}));

/** A spinner: the app's LoadingSpinner, in the quiet text color unless a color is given. */
export function ActivityIndicator({
  color,
  size,
  style,
  accessibilityLabel,
}: ActivityIndicatorProps) {
  if (typeof color === "string") {
    return (
      <LoadingSpinner
        color={color}
        size={size}
        style={style}
        accessibilityLabel={accessibilityLabel}
      />
    );
  }
  return <QuietSpinner size={size} style={style} accessibilityLabel={accessibilityLabel} />;
}

/**
 * Alerts. Phones use the system's own. On web and desktop, where React Native draws none, the
 * app's confirm dialog asks with the first action button and the cancel button; a lone button is
 * an acknowledgement. The person's answer is noted as their press.
 */
export const Alert = {
  alert(rawTitle: string, rawMessage?: string, rawButtons?: AlertButton[]) {
    const label = { label: true };
    const title = translateNow(rawTitle, label);
    const message = rawMessage === undefined ? undefined : translateNow(rawMessage, label);
    const buttons = rawButtons?.map((button) =>
      button.text === undefined ? button : { ...button, text: translateNow(button.text, label) },
    );
    if (isNative) {
      NativeAlert.alert(
        title,
        message,
        buttons?.map((button) => {
          const onPress = button.onPress;
          if (!onPress) return button;
          const pressed = (value?: never) => {
            notePersonPress();
            onPress(value);
          };
          return { ...button, onPress: pressed as typeof onPress };
        }),
      );
      return;
    }
    const cancel = buttons?.find((button) => button.style === "cancel");
    const action = buttons?.find((button) => button.style !== "cancel");
    void confirmDialog({
      title,
      message: message ?? "",
      confirmLabel: action?.text ?? translateNow("OK"),
      cancelLabel: cancel?.text,
      destructive: action?.style === "destructive",
    }).then((confirmed) => {
      const chosen = confirmed ? action : cancel;
      notePersonPress();
      return chosen?.onPress?.();
    });
  },
};

const styles = StyleSheet.create((theme) => ({
  text: {
    color: botsColor(theme, "foreground"),
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
  },
}));
