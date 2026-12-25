import { forwardRef, type Ref } from "react";
import type { ViewProps } from "react-native";

export interface AmbleTerminalInputViewHandle {
  focusInput: () => Promise<void>;
  showKeyboard: () => Promise<void>;
  blurInput: () => Promise<void>;
}

export interface AmbleTerminalInputKeyEvent {
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

export interface AmbleTerminalInputViewProps extends ViewProps {
  onTerminalInput?: (data: string) => void;
  onTerminalKey?: (event: AmbleTerminalInputKeyEvent) => void;
  onFocusChange?: (focused: boolean) => void;
}

export const AmbleTerminalInputView = forwardRef<
  AmbleTerminalInputViewHandle,
  AmbleTerminalInputViewProps
>(function AmbleTerminalInputView(
  _props: AmbleTerminalInputViewProps,
  _ref: Ref<AmbleTerminalInputViewHandle>,
) {
  return null;
});
